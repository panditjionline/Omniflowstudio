import { inferLanguageFromPath } from '../data/starterWorkspace';
import {
  ConsoleEntry,
  SchemaEntityType,
  SeoFormState,
  SeoValidationResult,
  VirtualFile,
} from '../types/studio';
import { isDataUriImageFile, isImportedMultiFileProject } from './projectImportService';

export interface ToolSpec {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<
      string,
      {
        type: 'string' | 'boolean' | 'number';
        description: string;
        enum?: string[];
      }
    >;
    required?: string[];
  };
}

export const STUDIO_TOOLS: ToolSpec[] = [
  {
    name: 'list_files',
    description:
      'List all files currently in the user virtual workspace along with their language and byte size.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'read_file',
    description:
      'Read a workspace file thoroughly before making any edits. For very large files (>500 lines or >80 KB like index.html), pass startLine and endLine (1-indexed, e.g., 1 to 350, then 351 to 700) to read sequentially without skipping sections. Also use after edit_file to verify the modified section.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Exact filename/path to read (e.g. "index.html", "style.css", "app.js").',
        },
        startLine: {
          type: 'number',
          description: 'Optional 1-indexed start line number for reading large files in sequential ranges.',
        },
        endLine: {
          type: 'number',
          description: 'Optional 1-indexed inclusive end line number for reading large files in sequential ranges.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'edit_file',
    description:
      'REQUIRED for modifying existing files (and strictly mandatory for any existing file >100 lines): surgically replace an exact substring using unique surrounding context lines so existing code is never truncated or dropped. Always call read_file first, and call read_file again on the modified line range afterward to verify syntax and surrounding code.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Exact filename/path to patch (e.g. "index.html", "assets/app.js", "src/App.tsx").',
        },
        search: {
          type: 'string',
          description: 'Exact existing text snippet to find in the file (include 2-3 unique surrounding context lines).',
        },
        replace: {
          type: 'string',
          description: 'Exact replacement text snippet (NEVER use placeholder comments like "// ... rest of code").',
        },
        replaceAll: {
          type: 'boolean',
          description: 'Optional. Set true to replace all matching occurrences instead of requiring a unique match.',
        },
      },
      required: ['path', 'search', 'replace'],
    },
  },
  {
    name: 'write_file',
    description:
      'Create a brand-new file or update a small existing file (<= 100 lines ONLY). NEVER use write_file to overwrite an existing file larger than 100 lines — use edit_file instead. Always write complete working code with zero placeholders.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Filename/path to create or update (e.g. "index.html", "style.css", "app.js", "sitemap.xml", "robots.txt", "schema.json").',
        },
        content: {
          type: 'string',
          description: 'Complete file text content.',
        },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'delete_file',
    description: 'Delete a file from the virtual workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Exact filename/path to delete.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'get_preview_console',
    description:
      'Retrieve recent runtime console logs, warnings, and JavaScript errors captured from the Live Preview sandbox.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'generate_seo_bundle',
    description:
      'Generate and validate JSON-LD structured data, SEO meta tags, sitemap.xml, and robots.txt, and optionally save them to the virtual workspace.',
    parameters: {
      type: 'object',
      properties: {
        siteName: { type: 'string', description: 'Website or application name.' },
        pageTitle: { type: 'string', description: 'HTML title tag text (30-60 chars ideal).' },
        description: { type: 'string', description: 'Meta description (110-160 chars ideal).' },
        canonicalUrl: { type: 'string', description: 'Canonical HTTPS URL (e.g. "https://example.com/").' },
        schemaType: {
          type: 'string',
          description: 'Schema.org @type.',
          enum: ['WebApplication', 'SoftwareApplication', 'Article', 'Product', 'Organization', 'FAQPage'],
        },
        saveToWorkspace: {
          type: 'boolean',
          description: 'If true, saves schema.json, sitemap.xml, and robots.txt into the workspace.',
        },
      },
      required: ['siteName', 'pageTitle', 'description', 'canonicalUrl'],
    },
  },
];

export function sanitizeWorkspacePath(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^\/+/, '')
    .replace(/\\/g, '/')
    .replace(/\.\.+/g, '')
    .replace(/[^\w.\-/@[\]()+]/g, '');
  return cleaned || 'untitled.txt';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function generateAndValidateSeo(form: SeoFormState): SeoValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const title = form.pageTitle.trim();
  const description = form.description.trim();
  const siteName = form.siteName.trim();
  const canonicalRaw = form.canonicalUrl.trim();
  const ogImage = form.ogImageUrl.trim();

  if (!siteName) errors.push('Site or brand name is required.');
  if (!title) errors.push('Page title is required.');
  else if (title.length > 65) {
    warnings.push(`Page title is ${title.length} chars (recommended under 60 chars to avoid SERP truncation).`);
  }

  if (!description) errors.push('Meta description is required.');
  else if (description.length < 70) {
    warnings.push(`Meta description is ${description.length} chars (aim for 110–160 chars for richer search snippets).`);
  } else if (description.length > 165) {
    warnings.push(`Meta description is ${description.length} chars (recommended under 160 chars).`);
  }

  let baseOrigin = 'https://example.com';
  let validCanonical = canonicalRaw;
  try {
    const parsedUrl = new URL(canonicalRaw);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      errors.push('Canonical URL must start with https:// or http://.');
    } else {
      if (parsedUrl.protocol === 'http:') {
        warnings.push('Canonical URL uses HTTP instead of HTTPS.');
      }
      baseOrigin = parsedUrl.origin;
      validCanonical = parsedUrl.toString();
    }
  } catch {
    errors.push('Canonical URL must be a valid absolute URL (e.g. https://yourdomain.com/).');
  }

  if (ogImage) {
    try {
      new URL(ogImage);
    } catch {
      warnings.push('OpenGraph image URL is not a valid absolute URL.');
    }
  } else {
    warnings.push('Add an OpenGraph image URL (1200×630) for richer social share cards.');
  }

  // Build Schema.org JSON-LD object
  const schemaObj: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': form.schemaType,
    name: siteName || title,
    description,
    url: validCanonical,
  };

  if (form.schemaType === 'WebApplication' || form.schemaType === 'SoftwareApplication') {
    schemaObj.applicationCategory = form.applicationCategory.trim() || 'DeveloperApplication';
    schemaObj.operatingSystem = 'Any';
    schemaObj.offers = {
      '@type': 'Offer',
      price: form.price.trim() || '0',
      priceCurrency: form.currency.trim().toUpperCase() || 'USD',
    };
  } else if (form.schemaType === 'Article') {
    schemaObj.headline = title;
    schemaObj.author = {
      '@type': 'Person',
      name: form.authorName.trim() || siteName || 'Author',
    };
    schemaObj.datePublished = new Date().toISOString().split('T')[0];
    if (ogImage) schemaObj.image = ogImage;
  } else if (form.schemaType === 'Product') {
    schemaObj.offers = {
      '@type': 'Offer',
      price: form.price.trim() || '0',
      priceCurrency: form.currency.trim().toUpperCase() || 'USD',
      availability: 'https://schema.org/InStock',
    };
    if (ogImage) schemaObj.image = ogImage;
  } else if (form.schemaType === 'Organization') {
    if (ogImage) schemaObj.logo = ogImage;
  } else if (form.schemaType === 'FAQPage') {
    schemaObj.mainEntity = [
      {
        '@type': 'Question',
        name: `What is ${siteName || 'this application'}?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text: description || 'Client-side web application.',
        },
      },
    ];
  }

  const jsonLd = JSON.stringify(schemaObj, null, 2);

  // Validate serialized JSON-LD round-trip
  try {
    const reparsed = JSON.parse(jsonLd) as Record<string, unknown>;
    if (reparsed['@context'] !== 'https://schema.org' || !reparsed['@type']) {
      errors.push('JSON-LD is missing @context or @type.');
    }
  } catch {
    errors.push('Failed to serialize valid JSON-LD.');
  }

  const metaLines = [
    `<title>${escapeXml(title || siteName)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(validCanonical)}" />`,
    `<meta name="robots" content="${form.allowAllRobots ? 'index, follow' : 'noindex, nofollow'}" />`,
    `<meta property="og:type" content="${form.schemaType === 'Article' ? 'article' : 'website'}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title || siteName)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(validCanonical)}" />`,
    ...(ogImage ? [`<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`] : []),
    `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title || siteName)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    ...(ogImage ? [`<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`] : []),
    `<script type="application/ld+json">\n${jsonLd}\n</script>`,
  ];
  const metaTags = metaLines.join('\n');

  const rawPaths = form.sitemapPaths
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const paths = rawPaths.length > 0 ? rawPaths : ['/'];
  const today = new Date().toISOString().split('T')[0];

  const urlNodes = paths
    .map((p, index) => {
      const loc = p.startsWith('http://') || p.startsWith('https://')
        ? p
        : `${baseOrigin}${p.startsWith('/') ? p : `/${p}`}`;
      const priority = index === 0 ? '1.0' : '0.8';
      return [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${today}</lastmod>`,
        '    <changefreq>weekly</changefreq>',
        `    <priority>${priority}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  const sitemapXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlNodes,
    '</urlset>',
  ].join('\n');

  const disallows = form.disallowPaths
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const robotsLines = ['User-agent: *'];
  if (form.allowAllRobots) {
    robotsLines.push('Allow: /');
    for (const d of disallows) {
      robotsLines.push(`Disallow: ${d.startsWith('/') ? d : `/${d}`}`);
    }
  } else {
    robotsLines.push('Disallow: /');
  }
  robotsLines.push('', `Sitemap: ${baseOrigin}/sitemap.xml`);
  const robotsTxt = robotsLines.join('\n');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    jsonLd,
    metaTags,
    sitemapXml,
    robotsTxt,
  };
}

export interface ToolExecutionContext {
  getFiles: () => VirtualFile[];
  setFiles: (updater: (prev: VirtualFile[]) => VirtualFile[]) => void;
  getConsoleEntries: () => ConsoleEntry[];
  /** Tracks files already inspected via read_file during this turn to protect imported projects from blind overwrites */
  readPaths?: Set<string>;
}

export interface ToolExecutionOutput {
  ok: boolean;
  result: string;
  mutatedFiles?: boolean;
}

export function executeStudioTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): ToolExecutionOutput {
  try {
    switch (name) {
      case 'list_files': {
        const files = ctx.getFiles();
        const summary = files.map((f) => {
          const isImg = isDataUriImageFile(f) && f.content.startsWith('data:');
          return {
            path: f.path,
            language: f.language,
            isImageAsset: isImg || undefined,
            bytes: isImg ? Math.round((f.content.length * 3) / 4) : new Blob([f.content]).size,
            lines: isImg ? 0 : f.content.split('\n').length,
          };
        });
        return { ok: true, result: JSON.stringify({ files: summary }, null, 2) };
      }

      case 'read_file': {
        const target = sanitizeWorkspacePath(String(args.path || ''));
        const file = ctx.getFiles().find((f) => f.path === target);
        if (!file) {
          return {
            ok: false,
            result: JSON.stringify({ error: `Not found in workspace: "${target}".` }),
          };
        }
        ctx.readPaths?.add(file.path);
        if (isDataUriImageFile(file) && file.content.startsWith('data:')) {
          const approxBytes = Math.round((file.content.length * 3) / 4);
          return {
            ok: true,
            result: JSON.stringify({
              path: file.path,
              isImageAsset: true,
              bytes: approxBytes,
              note: `Binary image asset stored in workspace and served automatically in Live Preview at "/${file.path.replace(/^public\//i, '')}".`,
            }),
          };
        }

        const allLines = file.content.split('\n');
        const totalLines = allLines.length;
        const totalBytes = new Blob([file.content]).size;
        const rawStart = typeof args.startLine === 'number' && Number.isFinite(args.startLine)
          ? Math.max(1, Math.floor(args.startLine))
          : null;
        const rawEnd = typeof args.endLine === 'number' && Number.isFinite(args.endLine)
          ? Math.max(1, Math.floor(args.endLine))
          : null;

        if (rawStart !== null || rawEnd !== null) {
          const startLine = Math.min(rawStart ?? 1, totalLines);
          const endLine = Math.min(rawEnd ?? Math.min(startLine + 349, totalLines), totalLines);
          const sliced = allLines.slice(startLine - 1, endLine).join('\n');
          const hasMoreLines = endLine < totalLines;
          return {
            ok: true,
            result: JSON.stringify({
              path: file.path,
              totalLines,
              bytes: totalBytes,
              startLine,
              endLine,
              hasMoreLines,
              ...(hasMoreLines
                ? { nextSuggestedRange: { startLine: endLine + 1, endLine: Math.min(endLine + 350, totalLines) } }
                : {}),
              content: sliced,
            }),
          };
        }

        return {
          ok: true,
          result: JSON.stringify({
            path: file.path,
            totalLines,
            bytes: totalBytes,
            content: file.content,
          }),
        };
      }

      case 'search_and_replace':
      case 'edit_file': {
        const target = sanitizeWorkspacePath(String(args.path || ''));
        const search =
          typeof args.search === 'string'
            ? args.search
            : typeof args.old_text === 'string'
              ? args.old_text
              : '';
        const replace =
          typeof args.replace === 'string'
            ? args.replace
            : typeof args.new_text === 'string'
              ? args.new_text
              : '';
        const replaceAll = Boolean(args.replaceAll);

        if (!target || !search) {
          return {
            ok: false,
            result: JSON.stringify({ error: 'Both "path" and non-empty "search" text are required.' }),
          };
        }

        const placeholderPattern =
          /(\/\/\s*\.{3}\s*(rest of|remaining|existing)|\/\*\s*\.{3}\s*(rest of|remaining|existing)|<!--\s*\.{3}\s*(rest of|remaining|existing))/i;
        if (placeholderPattern.test(replace)) {
          return {
            ok: false,
            result: JSON.stringify({
              error:
                'Blocked placeholder truncation comment in edit_file ("// ... rest of code"). Provide exact complete replacement lines.',
            }),
          };
        }

        const currentFiles = ctx.getFiles();
        const existingFile = currentFiles.find((f) => f.path === target);
        if (!existingFile) {
          return {
            ok: false,
            result: JSON.stringify({ error: `Not found in workspace: "${target}".` }),
          };
        }

        if (isDataUriImageFile(existingFile) && existingFile.content.startsWith('data:')) {
          return {
            ok: false,
            result: JSON.stringify({ error: `Cannot run text edit_file on binary image "${target}".` }),
          };
        }

        if (ctx.readPaths && !ctx.readPaths.has(target)) {
          return {
            ok: false,
            result: JSON.stringify({
              error: `Read-before-edit required for "${target}": Call read_file("${target}") thoroughly first before applying edit_file.`,
            }),
          };
        }

        const sourceText = existingFile.content;
        const firstIdx = sourceText.indexOf(search);
        if (firstIdx === -1) {
          return {
            ok: false,
            result: JSON.stringify({
              error: `Search snippet not found in "${target}". Call read_file("${target}") and copy the exact lines including whitespace.`,
            }),
          };
        }

        const secondIdx = sourceText.indexOf(search, firstIdx + search.length);
        if (!replaceAll && secondIdx !== -1) {
          return {
            ok: false,
            result: JSON.stringify({
              error: `Multiple occurrences of search snippet found in "${target}". Include 2-3 surrounding context lines for a unique match, or set replaceAll: true.`,
            }),
          };
        }

        let updatedContent = sourceText;
        let replacements = 0;
        if (replaceAll) {
          const parts = sourceText.split(search);
          replacements = parts.length - 1;
          updatedContent = parts.join(replace);
        } else {
          replacements = 1;
          updatedContent =
            sourceText.slice(0, firstIdx) + replace + sourceText.slice(firstIdx + search.length);
        }

        const modifiedStartLine = sourceText.slice(0, firstIdx).split('\n').length;
        const modifiedLineCount = replace.split('\n').length;
        const totalLinesAfter = updatedContent.split('\n').length;
        const verifyStart = Math.max(1, modifiedStartLine - 5);
        const verifyEnd = Math.min(totalLinesAfter, modifiedStartLine + modifiedLineCount + 5);

        const now = Date.now();
        ctx.setFiles((prev) =>
          prev.map((f) => (f.path === target ? { ...f, content: updatedContent, updatedAt: now } : f)),
        );

        return {
          ok: true,
          mutatedFiles: true,
          result: JSON.stringify({
            patched: target,
            replacements,
            bytes: new Blob([updatedContent]).size,
            lines: totalLinesAfter,
            modifiedLineRange: { startLine: modifiedStartLine, endLine: modifiedStartLine + modifiedLineCount - 1 },
            nextStepRequired: `Verify this edit by calling read_file({ path: "${target}", startLine: ${verifyStart}, endLine: ${verifyEnd} }) to confirm valid syntax, intact tags, and preserved surrounding code.`,
          }),
        };
      }

      case 'write_file': {
        const target = sanitizeWorkspacePath(String(args.path || ''));
        const content = typeof args.content === 'string' ? args.content : '';
        if (!target) {
          return { ok: false, result: JSON.stringify({ error: 'Missing file path.' }) };
        }

        const placeholderPattern =
          /(\/\/\s*\.{3}\s*(rest of|remaining|existing)|\/\*\s*\.{3}\s*(rest of|remaining|existing)|<!--\s*\.{3}\s*(rest of|remaining|existing))/i;
        if (placeholderPattern.test(content)) {
          return {
            ok: false,
            result: JSON.stringify({
              error:
                'Blocked placeholder truncation comment in write_file ("// ... rest of code"). Never drop or summarize existing code.',
            }),
          };
        }

        const currentFiles = ctx.getFiles();
        const existingFile = currentFiles.find((f) => f.path === target);
        const importedProject = isImportedMultiFileProject(currentFiles);

        if (existingFile) {
          const existingLineCount = existingFile.content.split('\n').length;
          // STRICT RULE: NEVER use write_file to overwrite an existing file larger than 100 lines
          if (existingLineCount > 100) {
            return {
              ok: false,
              result: JSON.stringify({
                error: `Blocked write_file on "${target}" (${existingLineCount} lines > 100-line limit). NEVER overwrite existing files larger than 100 lines. Read the file with read_file and apply targeted changes using edit_file with exact unique surrounding context lines.`,
              }),
            };
          }

          // Enforce read_file before modifying ANY existing file
          if (ctx.readPaths && !ctx.readPaths.has(target)) {
            return {
              ok: false,
              result: JSON.stringify({
                error: `Read-before-edit required for "${target}": Call read_file("${target}") first so you preserve existing code instead of blindly overwriting it.`,
              }),
            };
          }
        }

        if (importedProject) {
          const hasFrameworkProject = currentFiles.some(
            (f) =>
              f.path.toLowerCase() === 'package.json' ||
              /^(src|components|pages|app)\//i.test(f.path),
          );

          // 1. Block creating dummy root app.js / style.css templates inside an imported framework project
          if (
            hasFrameworkProject &&
            !existingFile &&
            (target.toLowerCase() === 'app.js' || target.toLowerCase() === 'style.css')
          ) {
            return {
              ok: false,
              result: JSON.stringify({
                error: `Blocked creating dummy root "${target}" in an imported multi-file project. Inspect existing files with list_files and read_file, then edit the real project files (e.g. under src/, components/, pages/, or public/).`,
              }),
            };
          }

          // 2. Block replacing a framework index.html (e.g. Vite/React entry) with a generic vanilla app.js template
          if (
            hasFrameworkProject &&
            existingFile &&
            target.toLowerCase() === 'index.html' &&
            /src\/(main|index)\.(tsx|jsx|ts|js)/i.test(existingFile.content) &&
            !/src\/(main|index)\.(tsx|jsx|ts|js)/i.test(content) &&
            /app\.js/i.test(content)
          ) {
            return {
              ok: false,
              result: JSON.stringify({
                error:
                  'Blocked overwriting the imported project index.html entry with a generic vanilla app.js template. Preserve the existing module script entry and apply only the requested targeted edit.',
              }),
            };
          }
        }

        const now = Date.now();
        ctx.setFiles((prev) => {
          const exists = prev.some((f) => f.path === target);
          if (exists) {
            return prev.map((f) =>
              f.path === target
                ? { ...f, content, language: inferLanguageFromPath(target), updatedAt: now }
                : f,
            );
          }
          return [
            ...prev,
            { path: target, content, language: inferLanguageFromPath(target), updatedAt: now },
          ];
        });
        return {
          ok: true,
          mutatedFiles: true,
          result: JSON.stringify({
            saved: target,
            bytes: new Blob([content]).size,
            lines: content.split('\n').length,
          }),
        };
      }

      case 'delete_file': {
        const target = sanitizeWorkspacePath(String(args.path || ''));
        const exists = ctx.getFiles().some((f) => f.path === target);
        if (!exists) {
          return {
            ok: false,
            result: JSON.stringify({ error: `File "${target}" does not exist.` }),
          };
        }
        ctx.setFiles((prev) => prev.filter((f) => f.path !== target));
        return {
          ok: true,
          mutatedFiles: true,
          result: JSON.stringify({ deleted: target }),
        };
      }

      case 'get_preview_console': {
        const logs = ctx.getConsoleEntries().slice(-30);
        return {
          ok: true,
          result: JSON.stringify(
            {
              totalEntries: logs.length,
              errorCount: logs.filter((l) => l.level === 'error').length,
              entries: logs.map((l) => ({
                level: l.level,
                message: l.message,
                line: l.line,
              })),
            },
            null,
            2,
          ),
        };
      }

      case 'generate_seo_bundle': {
        const validSchemaTypes: SchemaEntityType[] = [
          'WebApplication',
          'SoftwareApplication',
          'Article',
          'Product',
          'Organization',
          'FAQPage',
        ];
        const rawSchemaType = String(args.schemaType || 'WebApplication') as SchemaEntityType;
        const schemaType = validSchemaTypes.includes(rawSchemaType)
          ? rawSchemaType
          : 'WebApplication';

        const seoResult = generateAndValidateSeo({
          siteName: String(args.siteName || 'Web App'),
          pageTitle: String(args.pageTitle || args.siteName || 'Web App'),
          description: String(args.description || ''),
          canonicalUrl: String(args.canonicalUrl || 'https://example.com/'),
          authorName: String(args.siteName || 'Creator'),
          ogImageUrl: '',
          schemaType,
          applicationCategory: 'WebApplication',
          price: '0',
          currency: 'USD',
          sitemapPaths: '/',
          allowAllRobots: true,
          disallowPaths: '',
        });

        let mutated = false;
        if (args.saveToWorkspace !== false) {
          const now = Date.now();
          const generatedFiles: VirtualFile[] = [
            { path: 'schema.json', content: seoResult.jsonLd, language: 'json', updatedAt: now },
            { path: 'sitemap.xml', content: seoResult.sitemapXml, language: 'xml', updatedAt: now },
            { path: 'robots.txt', content: seoResult.robotsTxt, language: 'text', updatedAt: now },
          ];
          ctx.setFiles((prev) => {
            const map = new Map(prev.map((f) => [f.path, f]));
            for (const gf of generatedFiles) {
              map.set(gf.path, gf);
            }
            return Array.from(map.values());
          });
          mutated = true;
        }

        return {
          ok: seoResult.valid,
          mutatedFiles: mutated,
          result: JSON.stringify(
            {
              valid: seoResult.valid,
              errors: seoResult.errors,
              warnings: seoResult.warnings,
              savedFiles: mutated ? ['schema.json', 'sitemap.xml', 'robots.txt'] : [],
              metaTagsSnippet: seoResult.metaTags,
            },
            null,
            2,
          ),
        };
      }

      default:
        return {
          ok: false,
          result: JSON.stringify({ error: `Unknown tool "${name}".` }),
        };
    }
  } catch (err) {
    return {
      ok: false,
      result: JSON.stringify({
        error: err instanceof Error ? err.message : 'Unexpected tool execution error.',
      }),
    };
  }
}

/**
 * Fallback parser for free models that emit tool calls inside fenced JSON blocks
 * like ```tool_call {"name":"write_file","arguments":{...}} ``` instead of native tool calls.
 */
export function extractFallbackToolCallsFromText(
  text: string,
): Array<{ name: string; args: Record<string, unknown> }> {
  const results: Array<{ name: string; args: Record<string, unknown> }> = [];
  const regex = /```(?:tool_call|tool|json)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as Record<string, unknown>;
      if (
        typeof parsed.name === 'string' &&
        STUDIO_TOOLS.some((t) => t.name === parsed.name)
      ) {
        const rawArgs =
          parsed.arguments && typeof parsed.arguments === 'object'
            ? (parsed.arguments as Record<string, unknown>)
            : parsed.args && typeof parsed.args === 'object'
              ? (parsed.args as Record<string, unknown>)
              : {};
        results.push({ name: parsed.name, args: rawArgs });
      }
    } catch {
      // Ignore normal code blocks
    }
  }
  return results;
}
