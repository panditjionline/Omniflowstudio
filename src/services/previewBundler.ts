import { transform } from 'sucrase';
import { VirtualFile } from '../types/studio';
import { getImageMimeType, isDataUriImageFile } from './projectImportService';

export type PreviewBundlerMode = 'static_native' | 'esm_ts';

const NOISY_CONSOLE_PATTERNS: RegExp[] = [
  /cdn\.tailwindcss\.com should not be used in production/i,
  /download the react devtools/i,
  /resizeobserver loop (completed with undelivered notifications|limit exceeded)/i,
  /in-browser babel transformer/i,
  /favicon\.ico/i,
  /the above error occurred in the <.*?> component/i,
  /serviceworker.*sandbox/i,
  /failed to register a serviceworker/i,
];

export function isNoisyThirdPartyConsoleMessage(message: string, level: string): boolean {
  const text = (message || '').trim();
  if (!text) return true;
  if (level === 'warn' || level === 'info' || level === 'log') {
    for (const rx of NOISY_CONSOLE_PATTERNS) {
      if (rx.test(text)) return true;
    }
  }
  if (level === 'error') {
    if (/cdn\.tailwindcss\.com should not be used in production/i.test(text)) return true;
    if (/resizeobserver loop (completed with undelivered notifications|limit exceeded)/i.test(text)) {
      return true;
    }
    if (/failed to register a serviceworker/i.test(text)) return true;
  }
  return false;
}

function escapeClosingScriptTag(js: string): string {
  return js.replace(/<\/script>/gi, '<\\/script>');
}

function safeJsonForScriptTag(value: unknown): string {
  return JSON.stringify(value).replace(/<\//g, '<\\/');
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function toJsDataUri(jsCode: string): string {
  return `data:text/javascript;base64,${utf8ToBase64(jsCode)}`;
}

function toAssetDataUri(file: VirtualFile): string | null {
  if (file.content.startsWith('data:')) {
    return file.content;
  }
  if (file.path.toLowerCase().endsWith('.svg')) {
    return `data:image/svg+xml;base64,${utf8ToBase64(file.content)}`;
  }
  return null;
}

function normalizePosixPath(path: string): string {
  const parts = path.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function inferMimeType(path: string): string {
  const imgMime = getImageMimeType(path);
  if (imgMime) return imgMime;
  const lower = path.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.jsonld') || lower.endsWith('.webmanifest')) {
    return 'application/json; charset=utf-8';
  }
  if (lower.endsWith('.xml')) return 'application/xml; charset=utf-8';
  if (lower.endsWith('.svg')) return 'image/svg+xml; charset=utf-8';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'text/javascript; charset=utf-8';
  if (lower.endsWith('.csv')) return 'text/csv; charset=utf-8';
  if (lower.endsWith('.md')) return 'text/markdown; charset=utf-8';
  return 'text/plain; charset=utf-8';
}

function isIdentChar(ch: string): boolean {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return (
    (c >= 65 && c <= 90) ||
    (c >= 97 && c <= 122) ||
    (c >= 48 && c <= 57) ||
    c === 95 ||
    c === 36
  );
}

function skipWhitespaceAndComments(code: string, start: number): number {
  let i = start;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    break;
  }
  return i;
}

function readQuotedString(code: string, start: number): { value: string; end: number; quote: string } | null {
  const quote = code[start];
  if (quote !== '"' && quote !== "'") return null;
  let i = start + 1;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === quote) {
      return { value: code.slice(start + 1, i), end: i + 1, quote };
    }
    if (ch === '\n' || ch === '\r') return null;
    i++;
  }
  return null;
}

type EsmSpecifierRewriteResult = {
  kind: 'keep' | 'strip' | 'rewrite';
  nextSpec: string;
};

/**
 * Minified-safe, comment/string-aware ES module specifier scanner & rewriter.
 * Handles 0-space Vite/Rollup production bundles cleanly:
 * - `import"./vendor.js"` & `import "./vendor.js"`
 * - `import{r as e}from"./vendor-react-DR07V_Ts.js"` & `import * as x from "../utils.js"`
 * - `export{a as b}from"./chunk.js"` & `export*from"./chunk.js"`
 * - `import("./seo-chunks/data.js")` (dynamic import)
 */
function rewriteEsmSpecifiersSafe(
  code: string,
  resolver: (spec: string, kind: 'side-effect' | 'static' | 'dynamic') => EsmSpecifierRewriteResult,
): { code: string; hasStaticEsm: boolean } {
  const n = code.length;
  let i = 0;
  let lastFlush = 0;
  const chunks: string[] = [];
  let hasStaticEsm = false;

  const replaceSpan = (from: number, to: number, replacement: string) => {
    chunks.push(code.slice(lastFlush, from), replacement);
    lastFlush = to;
  };

  let prevNonWsChar = '';

  const advanceString = (pos: number): number => {
    const q = code[pos];
    let p = pos + 1;
    while (p < n) {
      if (code[p] === '\\') {
        p += 2;
        continue;
      }
      if (code[p] === q) return p + 1;
      p++;
    }
    return n;
  };

  const advanceTemplate = (pos: number): number => {
    // Inside template literal we still want to skip literal text safely
    let p = pos + 1;
    while (p < n) {
      if (code[p] === '\\') {
        p += 2;
        continue;
      }
      if (code[p] === '`') return p + 1;
      if (code[p] === '$' && code[p + 1] === '{') {
        p += 2;
        let depth = 1;
        while (p < n && depth > 0) {
          const ch = code[p];
          if (ch === "'" || ch === '"') {
            p = advanceString(p);
          } else if (ch === '`') {
            p = advanceTemplate(p);
          } else if (ch === '/' && code[p + 1] === '/') {
            p += 2;
            while (p < n && code[p] !== '\n') p++;
          } else if (ch === '/' && code[p + 1] === '*') {
            p += 2;
            while (p < n && !(code[p] === '*' && code[p + 1] === '/')) p++;
            p += 2;
          } else {
            if (ch === '{') depth++;
            else if (ch === '}') depth--;
            p++;
          }
        }
        continue;
      }
      p++;
    }
    return n;
  };

  while (i < n) {
    const ch = code[i];

    // Skip comments
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Skip string & template literals
    if (ch === '"' || ch === "'") {
      i = advanceString(i);
      prevNonWsChar = ch;
      continue;
    }
    if (ch === '`') {
      i = advanceTemplate(i);
      prevNonWsChar = '`';
      continue;
    }

    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    // Check `import` keyword (not property access like `obj.import`)
    if (
      ch === 'i' &&
      prevNonWsChar !== '.' &&
      code.startsWith('import', i) &&
      (i === 0 || !isIdentChar(code[i - 1])) &&
      !isIdentChar(code[i + 6] || '')
    ) {
      const kwStart = i;
      const afterKw = skipWhitespaceAndComments(code, i + 6);
      const nextCh = code[afterKw] || '';

      // `import.meta` -> not an import specifier
      if (nextCh === '.') {
        i = afterKw + 1;
        prevNonWsChar = '.';
        continue;
      }

      // Dynamic `import("...")`
      if (nextCh === '(') {
        const argStart = skipWhitespaceAndComments(code, afterKw + 1);
        const lit = readQuotedString(code, argStart);
        if (lit) {
          const afterLit = skipWhitespaceAndComments(code, lit.end);
          if (code[afterLit] === ')' || code[afterLit] === ',') {
            const res = resolver(lit.value, 'dynamic');
            if (res.kind === 'strip') {
              replaceSpan(argStart, lit.end, `${lit.quote}data:text/javascript,export default {};${lit.quote}`);
            } else if (res.kind === 'rewrite') {
              replaceSpan(argStart, lit.end, `${lit.quote}${res.nextSpec}${lit.quote}`);
            }
            i = lit.end;
            prevNonWsChar = lit.quote;
            continue;
          }
        }
        i = afterKw + 1;
        prevNonWsChar = '(';
        continue;
      }

      // Side-effect static `import"..."` or `import '...'`
      if (nextCh === '"' || nextCh === "'") {
        const lit = readQuotedString(code, afterKw);
        if (lit) {
          hasStaticEsm = true;
          const res = resolver(lit.value, 'side-effect');
          if (res.kind === 'strip') {
            let stripEnd = lit.end;
            if (code[stripEnd] === ';') stripEnd++;
            replaceSpan(kwStart, stripEnd, `/* inlined: ${lit.value} */`);
            i = stripEnd;
          } else if (res.kind === 'rewrite') {
            replaceSpan(afterKw, lit.end, `${lit.quote}${res.nextSpec}${lit.quote}`);
            i = lit.end;
          } else {
            i = lit.end;
          }
          prevNonWsChar = lit.quote;
          continue;
        }
      }

      // Static `import <bindings> from "..."` (handles `import{r as e}from"./vendor-react.js"`)
      if (nextCh === '{' || nextCh === '*' || isIdentChar(nextCh)) {
        let p = afterKw;
        let braceDepth = 0;
        let foundFromSpec: { start: number; end: number; value: string; quote: string } | null = null;
        while (p < n) {
          p = skipWhitespaceAndComments(code, p);
          const c = code[p];
          if (!c || c === ';') break;
          if (c === '{') {
            braceDepth++;
            p++;
            continue;
          }
          if (c === '}') {
            braceDepth = Math.max(0, braceDepth - 1);
            p++;
            continue;
          }
          if (
            braceDepth === 0 &&
            c === 'f' &&
            code.startsWith('from', p) &&
            !isIdentChar(code[p - 1] || '') &&
            !isIdentChar(code[p + 4] || '')
          ) {
            const specPos = skipWhitespaceAndComments(code, p + 4);
            const lit = readQuotedString(code, specPos);
            if (lit) {
              foundFromSpec = { start: specPos, end: lit.end, value: lit.value, quote: lit.quote };
            }
            break;
          }
          if (c === '"' || c === "'") {
            p = advanceString(p);
            continue;
          }
          if (isIdentChar(c)) {
            while (p < n && isIdentChar(code[p])) p++;
            continue;
          }
          if (c === ',' || c === '*') {
            p++;
            continue;
          }
          // Unexpected token means this wasn't a valid static import clause
          break;
        }

        if (foundFromSpec) {
          hasStaticEsm = true;
          const res = resolver(foundFromSpec.value, 'static');
          if (res.kind === 'strip') {
            replaceSpan(
              foundFromSpec.start,
              foundFromSpec.end,
              `${foundFromSpec.quote}data:text/javascript,export default {};${foundFromSpec.quote}`,
            );
          } else if (res.kind === 'rewrite') {
            replaceSpan(
              foundFromSpec.start,
              foundFromSpec.end,
              `${foundFromSpec.quote}${res.nextSpec}${foundFromSpec.quote}`,
            );
          }
          i = foundFromSpec.end;
          prevNonWsChar = foundFromSpec.quote;
          continue;
        }
      }

      i = kwStart + 6;
      prevNonWsChar = 't';
      continue;
    }

    // Check `export` keyword (re-exports: `export{a}from"./..."`, `export*from"./..."`, `export*as x from"./..."`)
    if (
      ch === 'e' &&
      prevNonWsChar !== '.' &&
      code.startsWith('export', i) &&
      (i === 0 || !isIdentChar(code[i - 1])) &&
      !isIdentChar(code[i + 6] || '')
    ) {
      const kwStart = i;
      const afterKw = skipWhitespaceAndComments(code, i + 6);
      const nextCh = code[afterKw] || '';

      // Detect general ESM export declarations
      if (
        nextCh === '{' ||
        nextCh === '*' ||
        /^(?:default|const|let|var|function|async|class)\b/.test(code.slice(afterKw, afterKw + 16))
      ) {
        hasStaticEsm = true;
      }

      if (nextCh === '{' || nextCh === '*') {
        let p = afterKw;
        if (nextCh === '{') {
          let depth = 1;
          p++;
          while (p < n && depth > 0) {
            const c = code[p];
            if (c === '"' || c === "'") p = advanceString(p);
            else if (c === '/' && code[p + 1] === '/') {
              p += 2;
              while (p < n && code[p] !== '\n') p++;
            } else if (c === '/' && code[p + 1] === '*') {
              p += 2;
              while (p < n && !(code[p] === '*' && code[p + 1] === '/')) p++;
              p += 2;
            } else {
              if (c === '{') depth++;
              else if (c === '}') depth--;
              p++;
            }
          }
        } else {
          // `*` or `* as ns`
          p = skipWhitespaceAndComments(code, p + 1);
          if (code.startsWith('as', p) && !isIdentChar(code[p + 2] || '')) {
            p = skipWhitespaceAndComments(code, p + 2);
            while (p < n && isIdentChar(code[p])) p++;
          }
        }

        p = skipWhitespaceAndComments(code, p);
        if (code.startsWith('from', p) && !isIdentChar(code[p + 4] || '')) {
          const specPos = skipWhitespaceAndComments(code, p + 4);
          const lit = readQuotedString(code, specPos);
          if (lit) {
            const res = resolver(lit.value, 'static');
            if (res.kind === 'strip') {
              replaceSpan(specPos, lit.end, `${lit.quote}data:text/javascript,export default {};${lit.quote}`);
            } else if (res.kind === 'rewrite') {
              replaceSpan(specPos, lit.end, `${lit.quote}${res.nextSpec}${lit.quote}`);
            }
            i = lit.end;
            prevNonWsChar = lit.quote;
            continue;
          }
        }
      }

      i = kwStart + 6;
      prevNonWsChar = 't';
      continue;
    }

    prevNonWsChar = ch;
    i++;
  }

  if (chunks.length === 0) {
    return { code, hasStaticEsm };
  }
  chunks.push(code.slice(lastFlush));
  return { code: chunks.join(''), hasStaticEsm };
}

function detectStaticEsmSyntax(code: string): boolean {
  const { hasStaticEsm } = rewriteEsmSpecifiersSafe(code, () => ({ kind: 'keep', nextSpec: '' }));
  return hasStaticEsm;
}

interface VirtualFileRegistryEntry {
  content: string;
  mime: string;
  isDataUri?: boolean;
}

interface TokenizedJsModuleEntry {
  code: string;
  deps: string[];
}

interface VirtualAssetRegistries {
  /** Normalized lowercase path -> data:image/... URI (for static HTML/CSS inline rewrites) */
  assetUriMap: Record<string, string>;
  /** Normalized lowercase path -> full virtual file entry for same-origin Blob URL & fetch() resolution */
  vfsMap: Record<string, VirtualFileRegistryEntry>;
  /** Exact workspace path -> tokenized JS module with resolved relative deps (for recursive Blob URLs & importmap) */
  jsModulesMap: Record<string, TokenizedJsModuleEntry>;
}

const MOD_REF_PREFIX = '__OFMREF__';
const MOD_REF_SUFFIX = '__ENDREF__';

function buildVirtualAssetRegistries(
  files: VirtualFile[],
  fileMap: Map<string, VirtualFile>,
  includeStaticJsModules: boolean,
  collectedCssFromStaticJs?: Set<string>,
): VirtualAssetRegistries {
  const assetUriMap: Record<string, string> = {};
  const vfsMap: Record<string, VirtualFileRegistryEntry> = {};
  const jsModulesMap: Record<string, TokenizedJsModuleEntry> = {};

  let vfsBytes = 0;
  const MAX_SINGLE_VFS_BYTES = 2 * 1024 * 1024;
  const MAX_TOTAL_VFS_BYTES = 26 * 1024 * 1024;

  const registerAssetKey = (rawKey: string, dataUri: string) => {
    const clean = normalizePosixPath(rawKey).toLowerCase();
    if (!clean) return;
    if (!assetUriMap[clean]) assetUriMap[clean] = dataUri;
  };

  const registerVfsKey = (rawKey: string, entry: VirtualFileRegistryEntry) => {
    const clean = normalizePosixPath(rawKey).toLowerCase();
    if (!clean) return;
    if (!vfsMap[clean]) vfsMap[clean] = entry;
  };

  for (const file of files) {
    const norm = normalizePosixPath(file.path);
    const lower = norm.toLowerCase();
    if (!norm || lower === 'index.html') continue;

    // 1. Image assets (raster data URIs + SVG)
    if (isDataUriImageFile(file) || lower.endsWith('.svg')) {
      const uri = toAssetDataUri(file);
      if (uri) {
        registerAssetKey(norm, uri);
        if (lower.startsWith('public/')) {
          registerAssetKey(norm.slice('public/'.length), uri);
        }
        if (lower.startsWith('src/assets/')) {
          registerAssetKey(`assets/${norm.slice('src/assets/'.length)}`, uri);
        }

        if (uri.length <= MAX_SINGLE_VFS_BYTES && vfsBytes + uri.length <= MAX_TOTAL_VFS_BYTES) {
          vfsBytes += uri.length;
          const entry: VirtualFileRegistryEntry = {
            content: uri,
            mime: inferMimeType(norm),
            isDataUri: true,
          };
          registerVfsKey(norm, entry);
          if (lower.startsWith('public/')) {
            registerVfsKey(norm.slice('public/'.length), entry);
          }
        }
      }
      continue;
    }

    // 2. Static JS/MJS workspace modules: scan & tokenize relative imports so the iframe runtime
    //    recursively resolves dependencies into Blob URLs BEFORE creating each module's Blob URL!
    if (includeStaticJsModules && (lower.endsWith('.js') || lower.endsWith('.mjs'))) {
      const len = file.content.length;
      if (len <= MAX_SINGLE_VFS_BYTES && vfsBytes + len <= MAX_TOTAL_VFS_BYTES) {
        vfsBytes += len;
        const depsSet = new Set<string>();
        const { code: tokenized } = rewriteEsmSpecifiersSafe(file.content, (rawSpec) => {
          const spec = rawSpec.trim();
          if (!spec || isExternalUrlSpecifier(spec) || spec.startsWith('@workspace/')) {
            return { kind: 'keep', nextSpec: spec };
          }
          const cleanPathPart = spec.split('?')[0].split('#')[0];
          if (cleanPathPart.toLowerCase().endsWith('.css') && isRelativeOrAliasSpecifier(spec)) {
            const resolvedCss = resolveWorkspaceTarget(norm, cleanPathPart, fileMap);
            if (resolvedCss) collectedCssFromStaticJs?.add(resolvedCss);
            return { kind: 'strip', nextSpec: '' };
          }
          if (isRelativeOrAliasSpecifier(spec)) {
            const resolved = resolveWorkspaceTarget(norm, cleanPathPart, fileMap);
            if (resolved) {
              depsSet.add(resolved);
              return { kind: 'rewrite', nextSpec: `${MOD_REF_PREFIX}${resolved}${MOD_REF_SUFFIX}` };
            }
          }
          return { kind: 'keep', nextSpec: spec };
        });

        jsModulesMap[norm] = {
          code: tokenized,
          deps: Array.from(depsSet),
        };
      }
      continue;
    }

    // 3. Data / CSS / HTML files for same-origin Blob URL & fetch() resolution
    const isDataFile = /\.(json|jsonld|xml|txt|md|csv|html|htm|webmanifest|yaml|yml)$/i.test(lower);
    const isStyle = lower.endsWith('.css');
    const shouldInclude = isDataFile || lower.startsWith('public/') || (includeStaticJsModules && isStyle);

    if (shouldInclude) {
      const len = file.content.length;
      if (len <= MAX_SINGLE_VFS_BYTES && vfsBytes + len <= MAX_TOTAL_VFS_BYTES) {
        vfsBytes += len;
        const entry: VirtualFileRegistryEntry = {
          content: file.content,
          mime: inferMimeType(norm),
        };
        registerVfsKey(norm, entry);
        if (lower.startsWith('public/')) {
          registerVfsKey(norm.slice('public/'.length), entry);
        }
      }
    }
  }

  return { assetUriMap, vfsMap, jsModulesMap };
}

function lookupAssetUri(rawUrl: string, assetUriMap: Record<string, string>): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || /^(data:|blob:|mailto:|tel:|javascript:|#)/i.test(trimmed)) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      candidate = parsed.pathname;
    } catch {
      return null;
    }
  }

  const noQuery = candidate.split('?')[0].split('#')[0];
  let decoded = noQuery;
  try {
    decoded = decodeURIComponent(noQuery);
  } catch {
    decoded = noQuery;
  }

  const norm = normalizePosixPath(decoded).toLowerCase();
  if (!norm) return null;

  if (assetUriMap[norm]) return assetUriMap[norm];
  if (norm.startsWith('public/') && assetUriMap[norm.slice(7)]) {
    return assetUriMap[norm.slice(7)];
  }
  if (assetUriMap[`public/${norm}`]) return assetUriMap[`public/${norm}`];
  return null;
}

function rewriteCssAssetUrls(css: string, assetUriMap: Record<string, string>): string {
  if (Object.keys(assetUriMap).length === 0) return css;
  return css.replace(
    /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,
    (full, _quote: string, rawUrl: string) => {
      const resolved = lookupAssetUri(rawUrl, assetUriMap);
      if (!resolved) return full;
      return `url("${resolved}")`;
    },
  );
}

function rewriteHtmlStaticAssets(html: string, assetUriMap: Record<string, string>): string {
  if (Object.keys(assetUriMap).length === 0) return html;

  let out = html.replace(
    /(<(?:img|source|video|image)\b[^>]*?\b(?:src|poster)=)(['"])([^'"]+)\2/gi,
    (full, prefix: string, quote: string, val: string) => {
      const resolved = lookupAssetUri(val, assetUriMap);
      if (!resolved) return full;
      return `${prefix}${quote}${resolved}${quote}`;
    },
  );

  out = out.replace(
    /<link\b[^>]*\bhref=(['"])([^'"]+)\1[^>]*>/gi,
    (fullTag, quote: string, href: string) => {
      if (!/rel=["'][^"']*icon/i.test(fullTag)) return fullTag;
      const resolved = lookupAssetUri(href, assetUriMap);
      if (!resolved) return fullTag;
      return fullTag.replace(`href=${quote}${href}${quote}`, `href=${quote}${resolved}${quote}`);
    },
  );

  return out;
}

/**
 * Injected as the FIRST script inside <head> of the sandboxed preview iframe (no allow-same-origin).
 * Provides:
 * 1. Safe in-memory `localStorage` & `sessionStorage` polyfills (host OmniFlow API keys remain 100% isolated)
 * 2. Safe `history.pushState` / `replaceState` wrapper for `about:srcdoc`
 * 3. Recursive ES module Blob URL builder (rewriting every `./...` and `../...` import to its target `blob:...` URL)
 *    + synchronous `<script type="importmap">` injection mapping all workspace `.js` paths to their `blob:...` URLs
 * 4. Same-origin Blob URL interceptor for `<script>`, `<link>`, `<img>`, CSS `url(...)`, `fetch()`, and `XHR`
 * 5. Clean production-parity console & runtime error bridge
 */
function buildPreviewRuntimeScript(
  registries: VirtualAssetRegistries,
  options?: {
    includeConsoleBridge?: boolean;
    nonce?: string;
    mode?: PreviewBundlerMode;
    existingImportMap?: Record<string, string>;
    injectBlobImportMap?: boolean;
  },
): string {
  const vfsJson = safeJsonForScriptTag(registries.vfsMap);
  const jsModulesJson = safeJsonForScriptTag(registries.jsModulesMap);
  const existingImportsJson = safeJsonForScriptTag(options?.existingImportMap || {});
  const injectBlobImportMap = Boolean(options?.injectBlobImportMap);
  const enableBridge = Boolean(options?.includeConsoleBridge && options?.nonce);
  const nonceJson = JSON.stringify(options?.nonce || '');
  const modeJson = JSON.stringify(options?.mode || 'static_native');

  return `<script>
(function() {
  // 1. Production-parity Vite / Node env shims
  try {
    globalThis.__OMNIFLOW_PREVIEW_MODE__ = ${modeJson};
    globalThis.__OMNIFLOW_ENV__ = Object.assign({
      MODE: 'production',
      PROD: true,
      DEV: false,
      SSR: false,
      BASE_URL: '/'
    }, globalThis.__OMNIFLOW_ENV__ || {});
    if (typeof globalThis.process === 'undefined') {
      globalThis.process = { env: { NODE_ENV: 'production' } };
    } else if (!globalThis.process.env) {
      globalThis.process.env = { NODE_ENV: 'production' };
    }
  } catch (e) {}

  // 2. Safe In-Memory Storage Polyfill for opaque-origin sandboxed iframes (keeps host localStorage isolated)
  function installSafeStorage(propName) {
    try {
      var nativeStore = window[propName];
      var probeKey = '__omniflow_probe__';
      nativeStore.setItem(probeKey, '1');
      nativeStore.removeItem(probeKey);
      return;
    } catch (e) {}
    var mem = Object.create(null);
    var safeStore = {
      getItem: function(k) {
        var key = String(k);
        return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
      },
      setItem: function(k, v) {
        mem[String(k)] = String(v);
      },
      removeItem: function(k) {
        delete mem[String(k)];
      },
      clear: function() {
        mem = Object.create(null);
      },
      key: function(i) {
        var ks = Object.keys(mem);
        return i >= 0 && i < ks.length ? ks[i] : null;
      },
      get length() {
        return Object.keys(mem).length;
      }
    };
    try {
      Object.defineProperty(window, propName, {
        value: safeStore,
        configurable: true,
        writable: true
      });
    } catch (e) {}
  }
  installSafeStorage('localStorage');
  installSafeStorage('sessionStorage');

  // 3. Safe SPA History wrapper (prevents SecurityError when apps call history.pushState in srcdoc)
  try {
    if (window.history) {
      var origPush = window.history.pushState;
      var origReplace = window.history.replaceState;
      window.__OMNIFLOW_VIRTUAL_PATH__ = '/';
      window.history.pushState = function(state, title, url) {
        try {
          return origPush.apply(window.history, arguments);
        } catch (e) {
          if (typeof url === 'string') window.__OMNIFLOW_VIRTUAL_PATH__ = url;
        }
      };
      window.history.replaceState = function(state, title, url) {
        try {
          return origReplace.apply(window.history, arguments);
        } catch (e) {
          if (typeof url === 'string') window.__OMNIFLOW_VIRTUAL_PATH__ = url;
        }
      };
    }
  } catch (e) {}

  // 4. Same-Origin In-Memory Blob URL Virtual Filesystem & Recursive ES Module Graph Builder
  var VFS = ${vfsJson};
  var JS_MODULES = ${jsModulesJson};
  var EXISTING_IMPORTS = ${existingImportsJson};
  var INJECT_BLOB_IMPORTMAP = ${injectBlobImportMap ? 'true' : 'false'};
  var MOD_REF_PREFIX = ${JSON.stringify(MOD_REF_PREFIX)};
  var MOD_REF_SUFFIX = ${JSON.stringify(MOD_REF_SUFFIX)};

  var BLOB_CACHE = Object.create(null);
  var MOD_BLOB_URLS = Object.create(null);
  var LOWER_JS_PATH_MAP = Object.create(null);
  var CREATED_BLOBS = [];

  var jsKeys = Object.keys(JS_MODULES);
  for (var ki = 0; ki < jsKeys.length; ki++) {
    var kp = jsKeys[ki];
    LOWER_JS_PATH_MAP[kp.toLowerCase()] = kp;
    if (kp.toLowerCase().indexOf('public/') === 0) {
      LOWER_JS_PATH_MAP[kp.slice(7).toLowerCase()] = kp;
    }
  }

  function normalizeLookup(raw) {
    if (!raw || typeof raw !== 'string') return '';
    var trimmed = raw.trim();
    if (!trimmed || /^(data:|blob:|mailto:|tel:|javascript:|#)/i.test(trimmed)) return '';
    var candidate = trimmed;
    if (/^https?:\\/\\//i.test(trimmed)) {
      try {
        candidate = new URL(trimmed).pathname;
      } catch (e) {
        return '';
      }
    }
    var clean = candidate.split('?')[0].split('#')[0];
    try { clean = decodeURIComponent(clean); } catch (e) {}
    var parts = clean.replace(/\\\\/g, '/').replace(/^\\/+/, '').split('/');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') out.pop();
      else out.push(seg);
    }
    return out.join('/').toLowerCase();
  }

  function findVfsKey(raw) {
    var key = normalizeLookup(raw);
    if (!key) return null;
    if (VFS[key]) return key;
    if (key.indexOf('public/') === 0 && VFS[key.slice(7)]) return key.slice(7);
    if (VFS['public/' + key]) return 'public/' + key;
    return null;
  }

  function findJsModulePath(raw) {
    var key = normalizeLookup(raw);
    if (!key) return null;
    if (LOWER_JS_PATH_MAP[key]) return LOWER_JS_PATH_MAP[key];
    if (key.indexOf('public/') === 0 && LOWER_JS_PATH_MAP[key.slice(7)]) return LOWER_JS_PATH_MAP[key.slice(7)];
    if (LOWER_JS_PATH_MAP['public/' + key]) return LOWER_JS_PATH_MAP['public/' + key];
    return null;
  }

  function dataUriToBlob(dataUri, fallbackMime) {
    var commaIdx = dataUri.indexOf(',');
    if (commaIdx === -1) return new Blob([dataUri], { type: fallbackMime || 'application/octet-stream' });
    var header = dataUri.slice(0, commaIdx);
    var body = dataUri.slice(commaIdx + 1);
    var mimeMatch = header.match(/data:([^;]+)/i);
    var mime = (mimeMatch && mimeMatch[1]) || fallbackMime || 'application/octet-stream';
    if (/;base64/i.test(header)) {
      var bin = atob(body);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  }

  function createAssetWrapperModuleBlob(targetPath) {
    var lower = targetPath.toLowerCase();
    var entry = VFS[lower] || (lower.indexOf('public/') === 0 ? VFS[lower.slice(7)] : VFS['public/' + lower]);
    if (!entry) return null;
    var jsSource = '';
    if (lower.endsWith('.json')) {
      jsSource = 'export default ' + (entry.content.trim() || '{}') + ';';
    } else if (entry.isDataUri) {
      jsSource = 'export default ' + JSON.stringify(entry.content) + ';';
    } else {
      jsSource = 'export default ' + JSON.stringify(entry.content) + ';';
    }
    var url = URL.createObjectURL(new Blob([jsSource], { type: 'text/javascript; charset=utf-8' }));
    CREATED_BLOBS.push(url);
    return url;
  }

  // Recursively resolve every relative dependency into a Blob URL FIRST, replace all relative specifiers,
  // then create the importer's Blob URL (circular chunk edges safely fall back to @workspace/<path> in importmap).
  function buildModuleBlobUrl(modPath, visiting) {
    if (MOD_BLOB_URLS[modPath]) return MOD_BLOB_URLS[modPath];
    var mod = JS_MODULES[modPath];
    if (!mod) return null;
    if (visiting[modPath]) return null; // circular dependency safeguard -> resolved via importmap

    visiting[modPath] = true;
    var resolvedCode = mod.code;
    var deps = mod.deps || [];

    for (var d = 0; d < deps.length; d++) {
      var depPath = deps[d];
      var token = MOD_REF_PREFIX + depPath + MOD_REF_SUFFIX;
      var depTarget = null;
      if (JS_MODULES[depPath]) {
        depTarget = buildModuleBlobUrl(depPath, visiting) || ('@workspace/' + depPath);
      } else {
        depTarget = createAssetWrapperModuleBlob(depPath) || ('@workspace/' + depPath);
      }
      if (depTarget && resolvedCode.indexOf(token) !== -1) {
        resolvedCode = resolvedCode.split(token).join(depTarget);
      }
    }

    delete visiting[modPath];

    var blobUrl = URL.createObjectURL(new Blob([resolvedCode], { type: 'text/javascript; charset=utf-8' }));
    MOD_BLOB_URLS[modPath] = blobUrl;
    BLOB_CACHE[modPath.toLowerCase()] = blobUrl;
    if (modPath.toLowerCase().indexOf('public/') === 0) {
      BLOB_CACHE[modPath.slice(7).toLowerCase()] = blobUrl;
    }
    CREATED_BLOBS.push(blobUrl);
    return blobUrl;
  }

  // Materialize all workspace JS module Blob URLs & synchronously inject <script type="importmap">
  // BEFORE any <script type="module"> executes!
  if (INJECT_BLOB_IMPORTMAP) {
    var importMapEntries = Object.assign({}, EXISTING_IMPORTS);
    for (var mi = 0; mi < jsKeys.length; mi++) {
      var mPath = jsKeys[mi];
      var mUrl = buildModuleBlobUrl(mPath, Object.create(null));
      if (mUrl) {
        importMapEntries['@workspace/' + mPath] = mUrl;
        importMapEntries['/' + mPath] = mUrl;
        importMapEntries['./' + mPath] = mUrl;
        if (mPath.indexOf('/') !== -1) {
          importMapEntries[mPath] = mUrl;
        }
        if (mPath.toLowerCase().indexOf('public/') === 0) {
          var stripped = mPath.slice(7);
          importMapEntries['@workspace/' + stripped] = mUrl;
          importMapEntries['/' + stripped] = mUrl;
          importMapEntries['./' + stripped] = mUrl;
        }
      }
    }
    if (Object.keys(importMapEntries).length > 0) {
      var mapJson = JSON.stringify({ imports: importMapEntries }).replace(/<\\//g, '<\\\\/');
      if (document.readyState === 'loading') {
        document.write('<script type="importmap">' + mapJson + '<\\/script>');
      } else {
        var mapEl = document.createElement('script');
        mapEl.type = 'importmap';
        mapEl.textContent = mapJson;
        (document.head || document.documentElement).appendChild(mapEl);
      }
    }
  }

  function getBlobUrlForPath(raw, allowExternalPathnameMatch) {
    if (!raw || typeof raw !== 'string') return null;
    if (/^(data:|blob:)/i.test(raw.trim())) return null;
    var isExternal = /^https?:\\/\\//i.test(raw.trim());
    if (isExternal && !allowExternalPathnameMatch) return null;

    // 1. Check rewritten JS module Blob URLs first (so dynamic <script src="assets/..."> gets rewritten imports!)
    var jsPath = findJsModulePath(raw);
    if (jsPath) {
      return MOD_BLOB_URLS[jsPath] || buildModuleBlobUrl(jsPath, Object.create(null));
    }

    // 2. Check VFS (images, JSON, CSS, XML, HTML)
    var key = findVfsKey(raw);
    if (!key) return null;
    if (BLOB_CACHE[key]) return BLOB_CACHE[key];

    var entry = VFS[key];
    if (!entry) return null;
    try {
      var blob = entry.isDataUri
        ? dataUriToBlob(entry.content, entry.mime)
        : new Blob([entry.content], { type: entry.mime || 'text/plain; charset=utf-8' });
      var url = URL.createObjectURL(blob);
      BLOB_CACHE[key] = url;
      CREATED_BLOBS.push(url);
      return url;
    } catch (e) {
      return entry.isDataUri ? entry.content : null;
    }
  }

  globalThis.__OMNIFLOW_RESOLVE_BLOB__ = getBlobUrlForPath;

  window.addEventListener('pagehide', function() {
    for (var i = 0; i < CREATED_BLOBS.length; i++) {
      try { URL.revokeObjectURL(CREATED_BLOBS[i]); } catch (e) {}
    }
  });

  function patchPropertySetter(ctor, prop, allowExternal) {
    try {
      var proto = ctor && ctor.prototype;
      var desc = proto && Object.getOwnPropertyDescriptor(proto, prop);
      if (desc && desc.set) {
        Object.defineProperty(proto, prop, {
          configurable: true,
          enumerable: true,
          get: function() { return desc.get.call(this); },
          set: function(val) {
            var mapped = typeof val === 'string' ? getBlobUrlForPath(val, allowExternal) : null;
            desc.set.call(this, mapped || val);
          }
        });
      }
    } catch (e) {}
  }

  patchPropertySetter(window.HTMLImageElement, 'src', true);
  patchPropertySetter(window.HTMLScriptElement, 'src', false);
  patchPropertySetter(window.HTMLLinkElement, 'href', false);
  patchPropertySetter(window.HTMLSourceElement, 'src', true);

  try {
    var origSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, value) {
      var lowerName = String(name || '').toLowerCase();
      if (typeof value === 'string') {
        if (lowerName === 'src' || lowerName === 'poster') {
          var allowExt = this.tagName === 'IMG' || this.tagName === 'SOURCE' || this.tagName === 'VIDEO';
          var mapped = getBlobUrlForPath(value, allowExt);
          if (mapped) return origSetAttribute.call(this, name, mapped);
        } else if (lowerName === 'href' && this.tagName === 'LINK') {
          var mappedHref = getBlobUrlForPath(value, false);
          if (mappedHref) return origSetAttribute.call(this, name, mappedHref);
        }
      }
      return origSetAttribute.call(this, name, value);
    };
  } catch (e) {}

  function patchElementResources(el) {
    if (!el || el.nodeType !== 1) return;
    var tag = el.tagName;
    if (tag === 'IMG' || tag === 'SOURCE' || tag === 'VIDEO' || tag === 'IMAGE') {
      var rawSrc = el.getAttribute('src');
      if (rawSrc) {
        var mapped = getBlobUrlForPath(rawSrc, true);
        if (mapped && mapped !== rawSrc) el.setAttribute('src', mapped);
      }
      var rawPoster = el.getAttribute('poster');
      if (rawPoster) {
        var mappedPoster = getBlobUrlForPath(rawPoster, true);
        if (mappedPoster && mappedPoster !== rawPoster) el.setAttribute('poster', mappedPoster);
      }
    } else if (tag === 'SCRIPT') {
      var sSrc = el.getAttribute('src');
      if (sSrc) {
        var mappedScript = getBlobUrlForPath(sSrc, false);
        if (mappedScript && mappedScript !== sSrc) el.setAttribute('src', mappedScript);
      }
    } else if (tag === 'LINK') {
      var lHref = el.getAttribute('href');
      if (lHref) {
        var mappedLink = getBlobUrlForPath(lHref, false);
        if (mappedLink && mappedLink !== lHref) el.setAttribute('href', mappedLink);
      }
    }
    var styleAttr = el.getAttribute('style');
    if (styleAttr && styleAttr.indexOf('url(') !== -1) {
      var nextStyle = styleAttr.replace(/url\\(\\s*(['"]?)([^)'"]+)\\1\\s*\\)/gi, function(full, _q, u) {
        var m = getBlobUrlForPath(u, true);
        return m ? 'url("' + m + '")' : full;
      });
      if (nextStyle !== styleAttr) el.setAttribute('style', nextStyle);
    }
  }

  function scanSubtree(root) {
    if (!root || root.nodeType !== 1) return;
    patchElementResources(root);
    var nodes = root.querySelectorAll ? root.querySelectorAll('img, source, video, [style*="url("]') : [];
    for (var i = 0; i < nodes.length; i++) patchElementResources(nodes[i]);
  }

  try {
    if (typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function(mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          if (m.type === 'attributes') {
            patchElementResources(m.target);
          } else if (m.addedNodes) {
            for (var j = 0; j < m.addedNodes.length; j++) {
              scanSubtree(m.addedNodes[j]);
            }
          }
        }
      });
      obs.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'href', 'poster', 'style']
      });
    }
    document.addEventListener('DOMContentLoaded', function() { scanSubtree(document.documentElement); });
  } catch (e) {}

  // Intercept relative/local window.fetch() calls using same-origin Blob URLs / direct Response
  try {
    if (typeof window.fetch === 'function') {
      var origFetch = window.fetch.bind(window);
      window.fetch = function(input, init) {
        var urlStr = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : '');
        if (urlStr && !/^(data:|blob:)/i.test(urlStr)) {
          var isExternal = /^https?:\\/\\//i.test(urlStr);
          if (!isExternal) {
            var jsMatch = findJsModulePath(urlStr);
            if (jsMatch) {
              var jsBlobUrl = MOD_BLOB_URLS[jsMatch] || buildModuleBlobUrl(jsMatch, Object.create(null));
              if (jsBlobUrl) return origFetch(jsBlobUrl, init);
            }
            var key = findVfsKey(urlStr);
            if (key && VFS[key]) {
              var entry = VFS[key];
              if (entry.isDataUri) {
                var blobUrl = getBlobUrlForPath(urlStr, false);
                if (blobUrl) return origFetch(blobUrl, init);
                return origFetch(entry.content, init);
              }
              return Promise.resolve(new Response(entry.content, {
                status: 200,
                headers: { 'Content-Type': entry.mime || 'text/plain; charset=utf-8' }
              }));
            }
          }
        }
        return origFetch(input, init);
      };
    }
  } catch (e) {}

  // Intercept relative XMLHttpRequest.open() calls via same-origin Blob URLs
  try {
    if (window.XMLHttpRequest && XMLHttpRequest.prototype.open) {
      var origXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method, url) {
        if (typeof url === 'string' && !/^(https?:|data:|blob:)/i.test(url.trim())) {
          var mappedUrl = getBlobUrlForPath(url, false);
          if (mappedUrl) {
            var nextArgs = Array.prototype.slice.call(arguments);
            nextArgs[1] = mappedUrl;
            return origXhrOpen.apply(this, nextArgs);
          }
        }
        return origXhrOpen.apply(this, arguments);
      };
    }
  } catch (e) {}

  // 5. Production-Parity Console & Runtime Error Bridge
  var ENABLE_BRIDGE = ${enableBridge ? 'true' : 'false'};
  var NONCE = ${nonceJson};
  var NOISE_RX = [
    /cdn\\.tailwindcss\\.com should not be used in production/i,
    /download the react devtools/i,
    /resizeobserver loop (completed with undelivered notifications|limit exceeded)/i,
    /in-browser babel transformer/i,
    /favicon\\.ico/i,
    /failed to register a serviceworker/i
  ];

  function isNoisy(level, text) {
    if (!text) return true;
    for (var i = 0; i < NOISE_RX.length; i++) {
      if (NOISE_RX[i].test(text)) return true;
    }
    return false;
  }

  function serialize(val) {
    if (val === undefined) return 'undefined';
    if (val === null) return 'null';
    if (typeof val === 'string') return val;
    if (val instanceof Error) return val.name + ': ' + val.message;
    try { return JSON.stringify(val); } catch (e) { return String(val); }
  }

  if (ENABLE_BRIDGE) {
    function send(level, args, line) {
      try {
        var parts = [];
        for (var i = 0; i < args.length; i++) parts.push(serialize(args[i]));
        var joined = parts.join(' ').trim();
        if (isNoisy(level, joined)) return;
        window.parent.postMessage({
          __omniflowPreview: true,
          nonce: NONCE,
          level: level,
          message: joined,
          line: typeof line === 'number' && line > 0 ? line : undefined,
          timestamp: Date.now()
        }, '*');
      } catch (e) {}
    }

    ['log', 'info', 'warn', 'error'].forEach(function(lvl) {
      var orig = console[lvl];
      console[lvl] = function() {
        var parts = [];
        for (var i = 0; i < arguments.length; i++) parts.push(serialize(arguments[i]));
        var joined = parts.join(' ').trim();
        if (isNoisy(lvl, joined)) return;
        send(lvl, arguments);
        if (orig) return orig.apply(console, arguments);
      };
    });

    window.addEventListener('error', function(ev) {
      var msg = ev.message || '';
      var src = ev.filename || '';
      if (msg === 'Script error.' && (!src || /^https?:\\/\\/(cdn\\.tailwindcss\\.com|cdn\\.jsdelivr\\.net|esm\\.sh|unpkg\\.com)/i.test(src))) {
        return;
      }
      if (!msg && ev.error) msg = serialize(ev.error);
      if (!msg) return;
      if (isNoisy('error', msg)) return;
      if (ev.error && ev.error.stack) {
        var firstLine = String(ev.error.stack).split('\\n')[0];
        if (firstLine && firstLine.indexOf(msg) === -1) msg = firstLine + ' — ' + msg;
      }
      send('error', [msg], ev.lineno || undefined);
    });

    window.addEventListener('unhandledrejection', function(ev) {
      var reason = ev.reason;
      var msg = reason instanceof Error ? (reason.name + ': ' + reason.message) : serialize(reason);
      if (isNoisy('error', msg)) return;
      send('error', ['Unhandled Promise Rejection: ' + msg]);
    });
  }
})();
</script>`;
}

function resolveRelativePath(fromFile: string, specifier: string): string {
  if (specifier.startsWith('@/')) {
    return normalizePosixPath(`src/${specifier.slice(2)}`);
  }
  if (specifier.startsWith('/')) {
    return normalizePosixPath(specifier.slice(1));
  }
  const dirParts = normalizePosixPath(fromFile).split('/');
  dirParts.pop();
  return normalizePosixPath([...dirParts, specifier].join('/'));
}

const RESOLVE_EXTENSIONS = [
  '',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.json',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.avif',
  '/index.tsx',
  '/index.ts',
  '/index.jsx',
  '/index.js',
];

function resolveWorkspaceTarget(
  fromFile: string,
  specifier: string,
  fileMap: Map<string, VirtualFile>,
): string | null {
  const cleanSpec = specifier.split('?')[0].split('#')[0];
  const base = resolveRelativePath(fromFile, cleanSpec);

  const tryPaths = [base];
  if (!base.startsWith('public/')) {
    tryPaths.push(`public/${base}`);
  }

  for (const prefix of tryPaths) {
    for (const ext of RESOLVE_EXTENSIONS) {
      const candidate = `${prefix}${ext}`;
      if (fileMap.has(candidate)) return candidate;
    }
  }

  const lowerCandidates = new Set<string>();
  for (const prefix of tryPaths) {
    for (const ext of RESOLVE_EXTENSIONS) {
      lowerCandidates.add(`${prefix}${ext}`.toLowerCase());
    }
  }
  for (const existingPath of fileMap.keys()) {
    if (lowerCandidates.has(existingPath.toLowerCase())) {
      return existingPath;
    }
  }
  return null;
}

function isRelativeOrAliasSpecifier(spec: string): boolean {
  return spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/') || spec.startsWith('@/');
}

function isExternalUrlSpecifier(spec: string): boolean {
  return /^(https?:|data:|blob:)/i.test(spec);
}

function cleanSemver(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (/^(workspace:|file:|link:|git|https?:|\*|latest)/i.test(trimmed)) return '';
  const match = trimmed.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  if (match) return match[1];
  const majorMinor = trimmed.match(/(\d+\.\d+)/);
  if (majorMinor) return majorMinor[1];
  const major = trimmed.match(/(\d+)/);
  return major ? major[1] : '';
}

function parsePackageJsonDeps(fileMap: Map<string, VirtualFile>): Record<string, string> {
  const pkgFile = fileMap.get('package.json');
  if (!pkgFile) return {};
  try {
    const parsed = JSON.parse(pkgFile.content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return {
      ...(parsed.devDependencies || {}),
      ...(parsed.dependencies || {}),
    };
  } catch {
    return {};
  }
}

function splitPackageName(specifier: string): { pkgName: string; subpath: string } {
  const clean = specifier.split('?')[0].split('#')[0];
  if (clean.startsWith('@')) {
    const parts = clean.split('/');
    const pkgName = parts.slice(0, 2).join('/');
    const subpath = parts.length > 2 ? `/${parts.slice(2).join('/')}` : '';
    return { pkgName, subpath };
  }
  const slashIdx = clean.indexOf('/');
  if (slashIdx === -1) return { pkgName: clean, subpath: '' };
  return { pkgName: clean.slice(0, slashIdx), subpath: clean.slice(slashIdx) };
}

function buildEsmShUrl(
  specifier: string,
  pkgDeps: Record<string, string>,
  reactVer: string,
): string {
  const { pkgName, subpath } = splitPackageName(specifier);

  if (pkgName === 'react') {
    return `https://esm.sh/react@${reactVer}${subpath}`;
  }
  if (pkgName === 'react-dom') {
    return `https://esm.sh/react-dom@${reactVer}${subpath}?deps=react@${reactVer}`;
  }

  const ver = cleanSemver(pkgDeps[pkgName]);
  const versionSuffix = ver ? `@${ver}` : '';
  return `https://esm.sh/${pkgName}${versionSuffix}${subpath}?deps=react@${reactVer},react-dom@${reactVer}`;
}

/**
 * Distinguishes true React/TypeScript/Vite build projects (`esm_ts`) from
 * native static HTML/CSS/JS websites (`static_native`, e.g. `index.html` + `assets/` + `seo-chunks/`).
 */
export function detectPreviewMode(files: VirtualFile[]): PreviewBundlerMode {
  for (const f of files) {
    const lower = f.path.toLowerCase();
    if (
      lower.endsWith('.ts') ||
      lower.endsWith('.tsx') ||
      lower.endsWith('.jsx') ||
      lower.endsWith('.mts')
    ) {
      return 'esm_ts';
    }
    if (lower === 'package.json') {
      if (
        /"(react|react-dom|vite|@vitejs\/plugin-react|next|preact|vue|svelte|typescript|solid-js|astro)"/i.test(
          f.content,
        )
      ) {
        return 'esm_ts';
      }
    }
  }
  return 'static_native';
}

export function isEsmOrTypeScriptProject(files: VirtualFile[]): boolean {
  return detectPreviewMode(files) === 'esm_ts';
}

function hasJsxSyntax(code: string): boolean {
  return /return\s*\(?\s*<[A-Za-z>]|=>\s*\(?\s*<[A-Za-z>]|React\.createElement|<\/[A-Za-z][\w.-]*>/.test(
    code,
  );
}

function transpileModuleSource(path: string, code: string): string {
  const lower = path.toLowerCase();
  const isTsx = lower.endsWith('.tsx');
  const isTs = lower.endsWith('.ts') || lower.endsWith('.mts');
  const isJsx = lower.endsWith('.jsx') || (lower.endsWith('.js') && hasJsxSyntax(code));

  let transformed = code;
  if (isTsx) {
    transformed = transform(code, {
      transforms: ['typescript', 'jsx'],
      jsxRuntime: 'automatic',
      production: true,
      filePath: path,
    }).code;
  } else if (isTs) {
    transformed = transform(code, {
      transforms: ['typescript'],
      production: true,
      filePath: path,
    }).code;
  } else if (isJsx) {
    transformed = transform(code, {
      transforms: ['jsx'],
      jsxRuntime: 'automatic',
      production: true,
      filePath: path,
    }).code;
  }

  transformed = transformed.replace(/\bimport\.meta\.env\b/g, '(globalThis.__OMNIFLOW_ENV__ || {})');
  return transformed;
}

function rewriteModuleImports(
  filePath: string,
  jsCode: string,
  fileMap: Map<string, VirtualFile>,
  collectedCssPaths: Set<string>,
  externalCssUrls: Set<string>,
  barePackages: Set<string>,
  compiledModules: Map<string, string>,
  enqueueWorkspaceModule: (resolvedPath: string) => void,
): string {
  const { code } = rewriteEsmSpecifiersSafe(jsCode, (rawSpec) => {
    const spec = rawSpec.trim();
    if (!spec || isExternalUrlSpecifier(spec) || spec.startsWith('@workspace/')) {
      return { kind: 'keep', nextSpec: spec };
    }

    const queryPart = spec.includes('?') ? spec.slice(spec.indexOf('?') + 1).toLowerCase() : '';
    const cleanPathPart = spec.split('?')[0].split('#')[0];

    if (queryPart === 'raw' && isRelativeOrAliasSpecifier(spec)) {
      const resolved = resolveWorkspaceTarget(filePath, cleanPathPart, fileMap);
      if (resolved) {
        const targetFile = fileMap.get(resolved);
        const rawSpecKey = `@workspace/${resolved}?raw`;
        if (targetFile && !compiledModules.has(rawSpecKey)) {
          compiledModules.set(rawSpecKey, toJsDataUri(`export default ${JSON.stringify(targetFile.content)};`));
        }
        return { kind: 'rewrite', nextSpec: rawSpecKey };
      }
    }

    if (cleanPathPart.toLowerCase().endsWith('.css')) {
      if (isRelativeOrAliasSpecifier(spec)) {
        const resolved = resolveWorkspaceTarget(filePath, cleanPathPart, fileMap);
        if (resolved) collectedCssPaths.add(resolved);
      } else {
        externalCssUrls.add(`https://esm.sh/${cleanPathPart}`);
      }
      return { kind: 'strip', nextSpec: '' };
    }

    if (isRelativeOrAliasSpecifier(spec)) {
      const resolved = resolveWorkspaceTarget(filePath, cleanPathPart, fileMap);
      if (resolved) {
        enqueueWorkspaceModule(resolved);
        return { kind: 'rewrite', nextSpec: `@workspace/${resolved}` };
      }
      return { kind: 'keep', nextSpec: spec };
    }

    barePackages.add(spec);
    return { kind: 'keep', nextSpec: spec };
  });

  return code;
}

function inspectCssTailwindUsage(rawCss: string): {
  usesTailwindV4: boolean;
  usesTailwindV3: boolean;
  hasTailwindDirectives: boolean;
} {
  const usesTailwindV4 =
    /@import\s+["']tailwindcss(?:\/[^"']*)?["']\s*;?/i.test(rawCss) ||
    /@theme\s*\{/i.test(rawCss) ||
    /@custom-variant\b/i.test(rawCss) ||
    /@utility\b/i.test(rawCss);
  const usesTailwindV3 = /@tailwind\s+(base|components|utilities)\s*;?/i.test(rawCss);
  const hasApply = /@apply\b/i.test(rawCss);
  return {
    usesTailwindV4,
    usesTailwindV3,
    hasTailwindDirectives: usesTailwindV4 || usesTailwindV3 || hasApply,
  };
}

function detectEntryPath(html: string, fileMap: Map<string, VirtualFile>): string | null {
  const moduleScriptMatch =
    html.match(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/i) ||
    html.match(/<script\b[^>]*src=["']([^"']+)["'][^>]*type=["']module["'][^>]*>\s*<\/script>/i);
  if (moduleScriptMatch?.[1]) {
    const resolved = resolveWorkspaceTarget('index.html', moduleScriptMatch[1], fileMap);
    if (resolved) return resolved;
  }

  const candidates = [
    'src/main.tsx',
    'src/main.ts',
    'src/main.jsx',
    'src/main.js',
    'src/index.tsx',
    'src/index.ts',
    'src/index.jsx',
    'src/index.js',
    'main.tsx',
    'main.jsx',
    'index.tsx',
    'index.jsx',
  ];
  for (const c of candidates) {
    if (fileMap.has(c)) return c;
  }

  return null;
}

function detectStandaloneAppComponent(fileMap: Map<string, VirtualFile>): string | null {
  const candidates = ['src/App.tsx', 'src/App.jsx', 'App.tsx', 'App.jsx', 'app/page.tsx', 'pages/index.tsx'];
  for (const c of candidates) {
    if (fileMap.has(c)) return c;
  }
  return null;
}

function extractExistingImportMap(html: string): {
  cleanedHtml: string;
  existingImports: Record<string, string>;
} {
  const existingImports: Record<string, string> = {};
  const cleanedHtml = html.replace(
    /<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi,
    (_full, jsonBody: string) => {
      try {
        const parsed = JSON.parse(jsonBody.trim()) as { imports?: Record<string, string> };
        if (parsed && parsed.imports && typeof parsed.imports === 'object') {
          for (const [k, v] of Object.entries(parsed.imports)) {
            if (typeof v === 'string' && v.trim()) {
              existingImports[k] = v.trim();
            }
          }
        }
      } catch {
        // Ignore malformed inline importmaps
      }
      return '<!-- merged existing importmap -->';
    },
  );
  return { cleanedHtml, existingImports };
}

/**
 * Native Static HTML/JS Preview Mode:
 * Serves `index.html` directly WITHOUT React/JSX transpilation or concatenating standalone `.js` chunks.
 * All workspace `.js`/`.mjs` files have their relative imports (`./...`, `../...`) rewritten recursively
 * to same-origin `blob:` URLs inside `<head>`, backed by a synchronous `<script type="importmap">`
 * mapping every workspace `.js` path to its `blob:` URL so `Failed to resolve module specifier` never occurs.
 */
function bundleStaticNativeProjectToHtml(
  fileMap: Map<string, VirtualFile>,
  baseHtml: string,
  registries: VirtualAssetRegistries,
  collectedCssFromStaticJs: Set<string>,
  options?: { includeConsoleBridge?: boolean; nonce?: string },
): string {
  const { cleanedHtml, existingImports } = extractExistingImportMap(baseHtml);
  let html = rewriteHtmlStaticAssets(cleanedHtml, registries.assetUriMap);

  // 1. Replace local <link rel="stylesheet" href="..."> with rewritten <style>
  //    and strip local <link rel="modulepreload" href="..."> so browser never preloads raw unrewritten chunks
  html = html.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,
    (fullTag, href: string) => {
      if (isExternalUrlSpecifier(href)) return fullTag;

      if (/rel=["']modulepreload["']/i.test(fullTag)) {
        const resolvedMod = resolveWorkspaceTarget('index.html', href, fileMap);
        if (resolvedMod) {
          return `<!-- modulepreload handled via Blob importmap: ${resolvedMod} -->`;
        }
        return fullTag;
      }

      if (!/rel=["']stylesheet["']/i.test(fullTag) && !href.toLowerCase().endsWith('.css')) {
        return fullTag;
      }
      const resolved = resolveWorkspaceTarget('index.html', href, fileMap);
      const matched = resolved ? fileMap.get(resolved) : undefined;
      if (!matched || !resolved) return fullTag;
      const css = rewriteCssAssetUrls(matched.content, registries.assetUriMap);
      return `<style data-source="${resolved}">\n${css}\n</style>`;
    },
  );

  // 2. Resolve ONLY the <script src="..."> tags referenced by index.html
  //    - ES module scripts -> load via `@workspace/<path>` (mapped to recursive Blob URL in <script type="importmap">)
  //    - Classic scripts -> inline in exact place (never concatenate unreferenced chunks!)
  html = html.replace(
    /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (fullTag, beforeAttrs: string, src: string, afterAttrs: string) => {
      if (isExternalUrlSpecifier(src)) return fullTag;
      const resolved = resolveWorkspaceTarget('index.html', src, fileMap);
      const matched = resolved ? fileMap.get(resolved) : undefined;
      if (!matched || !resolved) return fullTag;

      const attrs = `${beforeAttrs} ${afterAttrs}`;
      const isExplicitModule = /\btype=["']module["']/i.test(attrs);
      const usesNativeEsm =
        isExplicitModule ||
        resolved.toLowerCase().endsWith('.mjs') ||
        detectStaticEsmSyntax(matched.content);

      if (usesNativeEsm) {
        return `<script type="module" data-source="${resolved}">\nimport ${JSON.stringify(`@workspace/${resolved}`)};\n</script>`;
      }

      return `<script data-source="${resolved}">\n${escapeClosingScriptTag(matched.content)}\n</script>`;
    },
  );

  // 3. Rewrite relative imports inside any inline <script type="module">...</script> blocks in index.html
  html = html.replace(
    /(<script\b[^>]*type=["']module["'][^>]*>)([\s\S]*?)(<\/script>)/gi,
    (full, openTag: string, body: string, closeTag: string) => {
      if (/\bsrc=/i.test(openTag) || !body.trim()) return full;
      const { code: rewritten } = rewriteEsmSpecifiersSafe(body, (rawSpec) => {
        const spec = rawSpec.trim();
        if (!spec || isExternalUrlSpecifier(spec) || spec.startsWith('@workspace/')) {
          return { kind: 'keep', nextSpec: spec };
        }
        const cleanPathPart = spec.split('?')[0].split('#')[0];
        if (cleanPathPart.toLowerCase().endsWith('.css') && isRelativeOrAliasSpecifier(spec)) {
          const resolvedCss = resolveWorkspaceTarget('index.html', cleanPathPart, fileMap);
          if (resolvedCss) collectedCssFromStaticJs.add(resolvedCss);
          return { kind: 'strip', nextSpec: '' };
        }
        if (isRelativeOrAliasSpecifier(spec)) {
          const resolved = resolveWorkspaceTarget('index.html', cleanPathPart, fileMap);
          if (resolved) {
            return { kind: 'rewrite', nextSpec: `@workspace/${resolved}` };
          }
        }
        return { kind: 'keep', nextSpec: spec };
      });
      return `${openTag}${rewritten}${closeTag}`;
    },
  );

  const extraCssBlocks = Array.from(collectedCssFromStaticJs)
    .map((p) => {
      const f = fileMap.get(p);
      if (!f) return '';
      return `<style data-source="${p}">\n${rewriteCssAssetUrls(f.content, registries.assetUriMap)}\n</style>`;
    })
    .filter(Boolean)
    .join('\n');

  const runtimeScript = buildPreviewRuntimeScript(registries, {
    ...options,
    mode: 'static_native',
    existingImportMap: existingImports,
    injectBlobImportMap: true,
  });

  const headInjection = [runtimeScript, extraCssBlocks].filter(Boolean).join('\n');

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${headInjection}`);
  } else {
    html = `${headInjection}\n${html}`;
  }

  return html;
}

function bundleEsmProjectToHtml(
  files: VirtualFile[],
  fileMap: Map<string, VirtualFile>,
  baseHtml: string,
  registries: VirtualAssetRegistries,
  options?: { includeConsoleBridge?: boolean; nonce?: string },
): string {
  const pkgDeps = parsePackageJsonDeps(fileMap);
  const reactVer = cleanSemver(pkgDeps.react) || '19.0.1';

  const compiledModules = new Map<string, string>();
  const visitedPaths = new Set<string>();
  const collectedCssPaths = new Set<string>();
  const externalCssUrls = new Set<string>();
  const barePackages = new Set<string>([
    'react',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/client',
  ]);
  const compileErrors: string[] = [];

  const queue: string[] = [];
  const enqueueWorkspaceModule = (resolvedPath: string) => {
    if (!visitedPaths.has(resolvedPath)) {
      visitedPaths.add(resolvedPath);
      queue.push(resolvedPath);
    }
  };

  const { cleanedHtml, existingImports } = extractExistingImportMap(baseHtml);
  let html = rewriteHtmlStaticAssets(cleanedHtml, registries.assetUriMap);

  html = html.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,
    (fullTag, href: string) => {
      if (isExternalUrlSpecifier(href)) return fullTag;
      if (/rel=["']modulepreload["']/i.test(fullTag)) {
        return `<!-- stripped local modulepreload: ${href} -->`;
      }
      if (!/rel=["']stylesheet["']/i.test(fullTag) && !href.toLowerCase().endsWith('.css')) {
        return fullTag;
      }
      const resolved = resolveWorkspaceTarget('index.html', href, fileMap);
      if (!resolved) return fullTag;
      collectedCssPaths.add(resolved);
      return `<!-- inlined stylesheet: ${resolved} -->`;
    },
  );

  const entrySpecifiers = new Set<string>();
  const detectedEntry = detectEntryPath(html, fileMap);

  html = html.replace(
    /<script\b([^>]*)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (fullTag, beforeAttrs: string, src: string, afterAttrs: string) => {
      if (isExternalUrlSpecifier(src)) return fullTag;
      const resolved = resolveWorkspaceTarget('index.html', src, fileMap);
      if (!resolved) return fullTag;

      const attrs = `${beforeAttrs} ${afterAttrs}`;
      const isModuleTag = /\btype=["']module["']/i.test(attrs);
      const lowerResolved = resolved.toLowerCase();
      const targetFile = fileMap.get(resolved);
      const looksLikeEsm =
        isModuleTag ||
        lowerResolved.endsWith('.ts') ||
        lowerResolved.endsWith('.tsx') ||
        lowerResolved.endsWith('.jsx') ||
        lowerResolved.endsWith('.mjs') ||
        resolved === detectedEntry ||
        Boolean(targetFile && detectStaticEsmSyntax(targetFile.content));

      if (looksLikeEsm) {
        enqueueWorkspaceModule(resolved);
        entrySpecifiers.add(`@workspace/${resolved}`);
        return `<!-- bundled module: ${resolved} -->`;
      }

      if (targetFile) {
        return `<script data-source="${resolved}">\n${escapeClosingScriptTag(targetFile.content)}\n</script>`;
      }
      return fullTag;
    },
  );

  if (detectedEntry && entrySpecifiers.size === 0) {
    enqueueWorkspaceModule(detectedEntry);
    entrySpecifiers.add(`@workspace/${detectedEntry}`);
  } else if (entrySpecifiers.size === 0) {
    const appComp = detectStandaloneAppComponent(fileMap);
    if (appComp) {
      enqueueWorkspaceModule(appComp);
      const bootstrapCode = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import * as AppMod from '@workspace/${appComp}';
const RootComponent = AppMod.default || AppMod.App || Object.values(AppMod).find((v) => typeof v === 'function');
let rootEl = document.getElementById('root') || document.getElementById('app');
if (!rootEl) {
  rootEl = document.createElement('div');
  rootEl.id = 'root';
  document.body.appendChild(rootEl);
}
if (RootComponent) {
  createRoot(rootEl).render(React.createElement(RootComponent));
}
`;
      compiledModules.set('@workspace/__omniflow_bootstrap__.js', toJsDataUri(bootstrapCode));
      entrySpecifiers.add('@workspace/__omniflow_bootstrap__.js');
    }
  }

  while (queue.length > 0) {
    const modPath = queue.shift()!;
    const file = fileMap.get(modPath);
    if (!file) continue;

    const lower = modPath.toLowerCase();
    const specKey = `@workspace/${modPath}`;

    if (lower.endsWith('.json')) {
      const jsonModule = `export default ${file.content.trim() || '{}'};`;
      compiledModules.set(specKey, toJsDataUri(jsonModule));
      continue;
    }

    if (isDataUriImageFile(file) || lower.endsWith('.svg') || Boolean(getImageMimeType(modPath))) {
      const assetUri = toAssetDataUri(file) || '';
      compiledModules.set(specKey, toJsDataUri(`export default ${JSON.stringify(assetUri)};`));
      continue;
    }

    if (lower.endsWith('.css')) {
      collectedCssPaths.add(modPath);
      compiledModules.set(specKey, toJsDataUri('export default {};'));
      continue;
    }

    try {
      const transpiled = transpileModuleSource(modPath, file.content);
      const rewritten = rewriteModuleImports(
        modPath,
        transpiled,
        fileMap,
        collectedCssPaths,
        externalCssUrls,
        barePackages,
        compiledModules,
        enqueueWorkspaceModule,
      );
      compiledModules.set(specKey, toJsDataUri(rewritten));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      compileErrors.push(`Compile error in ${modPath}: ${msg}`);
      compiledModules.set(
        specKey,
        toJsDataUri(
          `console.error(${JSON.stringify(`Compile error in ${modPath}: ${msg}`)}); export default function BrokenModule() { return null; }`,
        ),
      );
    }
  }

  for (const f of files) {
    if (f.path.toLowerCase().endsWith('.css')) {
      collectedCssPaths.add(f.path.replace(/^\.?\//, ''));
    }
  }

  const twPkgVersion = cleanSemver(pkgDeps.tailwindcss);
  let usesTailwindV4 =
    Boolean(pkgDeps['@tailwindcss/vite']) || (twPkgVersion ? twPkgVersion.startsWith('4') : false);
  let usesTailwindV3 = Boolean(pkgDeps.tailwindcss) && !usesTailwindV4;

  const cssEntries: Array<{ path: string; css: string; hasTailwindDirectives: boolean }> = [];
  for (const cssPath of collectedCssPaths) {
    const cssFile = fileMap.get(cssPath);
    if (!cssFile) continue;
    const info = inspectCssTailwindUsage(cssFile.content);
    if (info.usesTailwindV4) usesTailwindV4 = true;
    if (info.usesTailwindV3 && !usesTailwindV4) usesTailwindV3 = true;

    const rewrittenCss = rewriteCssAssetUrls(cssFile.content, registries.assetUriMap);
    cssEntries.push({
      path: cssPath,
      css: rewrittenCss,
      hasTailwindDirectives: info.hasTailwindDirectives,
    });
  }

  const hasTailwindAlready =
    /cdn\.tailwindcss\.com/i.test(html) || /@tailwindcss\/browser/i.test(html);
  const tailwindTag = hasTailwindAlready
    ? ''
    : usesTailwindV4
      ? `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>`
      : usesTailwindV3
        ? `<script src="https://cdn.tailwindcss.com"></script>`
        : '';

  const styleBlocks: string[] = [];
  for (const entry of cssEntries) {
    if (entry.hasTailwindDirectives && (usesTailwindV4 || usesTailwindV3 || hasTailwindAlready)) {
      const cssBody = usesTailwindV4
        ? entry.css
        : entry.css
            .replace(/@import\s+["']tailwindcss(?:\/[^"']*)?["']\s*;?/gi, '')
            .replace(/@tailwind\s+(?:base|components|utilities|variants)\s*;?/gi, '');
      styleBlocks.push(`<style type="text/tailwindcss" data-source="${entry.path}">\n${cssBody}\n</style>`);
    } else {
      styleBlocks.push(`<style data-source="${entry.path}">\n${entry.css}\n</style>`);
    }
  }

  const importsMap: Record<string, string> = { ...existingImports };
  for (const [spec, dataUri] of compiledModules.entries()) {
    importsMap[spec] = dataUri;
  }
  for (const bare of barePackages) {
    if (!importsMap[bare]) {
      importsMap[bare] = buildEsmShUrl(bare, pkgDeps, reactVer);
    }
  }

  const importMapScript = `<script type="importmap">\n${safeJsonForScriptTag({ imports: importsMap })}\n</script>`;

  const externalCssLinks = Array.from(externalCssUrls)
    .map((u) => `<link rel="stylesheet" href="${u}" />`)
    .join('\n');

  const runtimeScript = buildPreviewRuntimeScript(registries, {
    ...options,
    mode: 'esm_ts',
    injectBlobImportMap: false,
  });

  const headInjection = [
    runtimeScript,
    importMapScript,
    tailwindTag,
    externalCssLinks,
    ...styleBlocks,
  ]
    .filter(Boolean)
    .join('\n');

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${headInjection}`);
  } else {
    html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />\n${headInjection}\n</head><body>${html}</body></html>`;
  }

  if (entrySpecifiers.size > 0 && !/id=["'](root|app)["']/i.test(html)) {
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `<div id="root"></div>\n</body>`);
    } else {
      html += `\n<div id="root"></div>`;
    }
  }

  const compileErrorScript =
    compileErrors.length > 0
      ? `<script type="module">\n${compileErrors.map((e) => `console.error(${JSON.stringify(e)});`).join('\n')}\n</script>`
      : '';

  const entryBootScript =
    entrySpecifiers.size > 0
      ? `<script type="module">\n${Array.from(entrySpecifiers)
          .map((spec) => `import ${JSON.stringify(spec)};`)
          .join('\n')}\n</script>`
      : '';

  const bodyInjection = [compileErrorScript, entryBootScript].filter(Boolean).join('\n');
  if (bodyInjection) {
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${bodyInjection}\n</body>`);
    } else {
      html = `${html}\n${bodyInjection}`;
    }
  }

  return html;
}

export function bundleWorkspaceToHtml(
  files: VirtualFile[],
  options?: { includeConsoleBridge?: boolean; nonce?: string },
): string {
  const fileMap = new Map<string, VirtualFile>();
  for (const file of files) {
    fileMap.set(file.path.replace(/^\.?\//, ''), file);
  }

  const mode = detectPreviewMode(files);
  const collectedCssFromStaticJs = new Set<string>();
  const registries = buildVirtualAssetRegistries(
    files,
    fileMap,
    mode === 'static_native',
    collectedCssFromStaticJs,
  );

  const indexFile =
    fileMap.get('index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  const html = indexFile
    ? indexFile.content
    : `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Workspace Preview</title>
</head>
<body>
  <div id="root"></div>
</body>
</html>`;

  if (mode === 'esm_ts') {
    return bundleEsmProjectToHtml(files, fileMap, html, registries, options);
  }

  return bundleStaticNativeProjectToHtml(
    fileMap,
    html,
    registries,
    collectedCssFromStaticJs,
    options,
  );
}
