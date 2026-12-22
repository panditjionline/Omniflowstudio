import JSZip from 'jszip';
import { AttachmentKind, ChatAttachment } from '../types/studio';

export const MAX_ATTACHMENTS_PER_MESSAGE = 24;
export const MAX_IMAGE_EDGE_PX = 1600;
export const IMAGE_JPEG_QUALITY = 0.82;
export const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024;
/** 12 MB raw binary expands to ~16 MB Base64, safely inside Gemini's 20 MB inlineData JSON cap */
export const INLINE_BINARY_LIMIT_BYTES = 12 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_TEXT_FILE_BYTES = 500 * 1024;
export const MAX_TEXT_CHARS = 120_000;
export const MAX_ZIP_BYTES = 100 * 1024 * 1024;
export const MAX_ZIP_ENTRIES_PER_ARCHIVE = 30;

export const ACCEPTED_FILE_INPUT =
  '.zip,application/zip,application/x-zip-compressed,image/jpeg,image/png,image/webp,image/svg+xml,audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,.mp3,.wav,.m4a,video/mp4,video/webm,application/pdf,.txt,.js,.jsx,.ts,.tsx,.html,.htm,.css,.json,.md,.markdown,.xml,.csv,.svg,.yml,.yaml';

const TEXT_EXTENSIONS = new Set([
  'txt',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'html',
  'htm',
  'css',
  'scss',
  'json',
  'md',
  'markdown',
  'xml',
  'csv',
  'yml',
  'yaml',
  'env',
  'sql',
  'py',
]);

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function isZipFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(file.name);
  return (
    ext === 'zip' ||
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'application/x-zip' ||
    mime === 'multipart/x-zip'
  );
}

function inferMimeTypeFromExtension(fileName: string): string {
  const ext = getFileExtension(fileName);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'm4a':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'ogg':
      return 'audio/ogg';
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'pdf':
      return 'application/pdf';
    case 'json':
      return 'application/json';
    case 'md':
    case 'markdown':
      return 'text/markdown';
    case 'csv':
      return 'text/csv';
    case 'xml':
      return 'application/xml';
    case 'html':
    case 'htm':
      return 'text/html';
    case 'css':
    case 'scss':
      return 'text/css';
    default:
      return 'text/plain';
  }
}

function detectAttachmentKindByNameAndMime(name: string, rawMime = ''): AttachmentKind | null {
  const mime = rawMime.toLowerCase();
  const ext = getFileExtension(name);

  if (
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    mime === 'image/svg+xml' ||
    ['jpg', 'jpeg', 'png', 'webp', 'svg'].includes(ext)
  ) {
    return 'image';
  }
  if (
    mime.startsWith('audio/') ||
    ['mp3', 'wav', 'm4a', 'aac', 'ogg'].includes(ext)
  ) {
    return 'audio';
  }
  if (mime === 'video/mp4' || mime === 'video/webm' || ['mp4', 'webm'].includes(ext)) {
    return 'video';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }
  return null;
}

function detectAttachmentKind(file: File): AttachmentKind | null {
  return detectAttachmentKindByNameAndMime(file.name, file.type || '');
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file from device.'));
    reader.readAsDataURL(file);
  });
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx === -1 ? dataUrl : dataUrl.slice(idx + 1);
}

/**
 * Downscales and compresses phone photos/screenshots via offscreen HTML5 Canvas
 * so payloads stay tiny (~200-450 KB) and sharp without spiking mobile memory.
 */
async function compressImageForMobile(file: File): Promise<{
  mimeType: string;
  base64Data: string;
  previewUrl: string;
  sizeBytes: number;
  compressedFromBytes?: number;
}> {
  const originalDataUrl = await readFileAsDataUrl(file);
  const originalMime = file.type || 'image/jpeg';

  // Skip canvas re-encode if already compact (< 250 KB)
  if (file.size <= 250 * 1024) {
    return {
      mimeType: originalMime,
      base64Data: stripDataUrlPrefix(originalDataUrl),
      previewUrl: originalDataUrl,
      sizeBytes: file.size,
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let targetW = img.naturalWidth;
        let targetH = img.naturalHeight;
        const maxSide = Math.max(targetW, targetH);

        if (maxSide > MAX_IMAGE_EDGE_PX) {
          const ratio = MAX_IMAGE_EDGE_PX / maxSide;
          targetW = Math.max(1, Math.round(targetW * ratio));
          targetH = Math.max(1, Math.round(targetH * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            mimeType: originalMime,
            base64Data: stripDataUrlPrefix(originalDataUrl),
            previewUrl: originalDataUrl,
            sizeBytes: file.size,
          });
          return;
        }

        // Fill dark neutral background before JPEG export in case PNG had alpha
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const compressedUrl = canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY);
        const compressedBase64 = stripDataUrlPrefix(compressedUrl);
        const estimatedBytes = Math.round((compressedBase64.length * 3) / 4);

        if (estimatedBytes < file.size) {
          resolve({
            mimeType: 'image/jpeg',
            base64Data: compressedBase64,
            previewUrl: compressedUrl,
            sizeBytes: estimatedBytes,
            compressedFromBytes: file.size,
          });
        } else {
          resolve({
            mimeType: originalMime,
            base64Data: stripDataUrlPrefix(originalDataUrl),
            previewUrl: originalDataUrl,
            sizeBytes: file.size,
          });
        }
      } catch {
        resolve({
          mimeType: originalMime,
          base64Data: stripDataUrlPrefix(originalDataUrl),
          previewUrl: originalDataUrl,
          sizeBytes: file.size,
        });
      }
    };
    img.onerror = () => {
      resolve({
        mimeType: originalMime,
        base64Data: stripDataUrlPrefix(originalDataUrl),
        previewUrl: originalDataUrl,
        sizeBytes: file.size,
      });
    };
    img.src = originalDataUrl;
  });
}

export interface ProcessFilesResult {
  attachments: ChatAttachment[];
  warnings: string[];
}

async function processSingleSupportedFile(
  file: File,
  kind: AttachmentKind,
  warnings: string[],
  fromZipName?: string,
): Promise<ChatAttachment | null> {
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (kind === 'image') {
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      warnings.push(`"${file.name}" is larger than 25 MB. Please choose a smaller image.`);
      return null;
    }
    const isSvg = file.type === 'image/svg+xml' || getFileExtension(file.name) === 'svg';
    if (isSvg) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        id,
        name: file.name,
        mimeType: 'image/svg+xml',
        sizeBytes: file.size,
        kind: 'image',
        previewUrl: dataUrl,
        base64Data: stripDataUrlPrefix(dataUrl),
        rawFile: file,
        fromZipName,
      };
    }
    const processed = await compressImageForMobile(file);
    return {
      id,
      name: file.name,
      mimeType: processed.mimeType,
      sizeBytes: processed.sizeBytes,
      kind: 'image',
      previewUrl: processed.previewUrl,
      base64Data: processed.base64Data,
      compressedFromBytes: processed.compressedFromBytes,
      rawFile: file,
      fromZipName,
    };
  }

  if (kind === 'audio') {
    if (file.size > MAX_AUDIO_BYTES) {
      warnings.push(
        `"${file.name}" (${formatAttachmentSize(file.size)}) exceeds the 25 MB audio limit.`,
      );
      return null;
    }
    const ext = getFileExtension(file.name);
    const mimeType =
      file.type ||
      (ext === 'wav'
        ? 'audio/wav'
        : ext === 'm4a'
          ? 'audio/mp4'
          : ext === 'ogg'
            ? 'audio/ogg'
            : ext === 'aac'
              ? 'audio/aac'
              : 'audio/mpeg');
    const objectUrl = URL.createObjectURL(file);
    return {
      id,
      name: file.name,
      mimeType,
      sizeBytes: file.size,
      kind: 'audio',
      objectUrl,
      rawFile: file,
      fromZipName,
    };
  }

  if (kind === 'video') {
    if (file.size > MAX_VIDEO_BYTES) {
      warnings.push(
        `"${file.name}" (${formatAttachmentSize(file.size)}) exceeds the 50 MB mobile browser safety limit. Trim or compress the clip first.`,
      );
      return null;
    }
    const mimeType =
      file.type || (getFileExtension(file.name) === 'webm' ? 'video/webm' : 'video/mp4');
    const objectUrl = URL.createObjectURL(file);
    if (file.size <= INLINE_BINARY_LIMIT_BYTES) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        id,
        name: file.name,
        mimeType,
        sizeBytes: file.size,
        kind: 'video',
        objectUrl,
        base64Data: stripDataUrlPrefix(dataUrl),
        rawFile: file,
        fromZipName,
      };
    }
    return {
      id,
      name: file.name,
      mimeType,
      sizeBytes: file.size,
      kind: 'video',
      objectUrl,
      rawFile: file,
      fromZipName,
    };
  }

  if (kind === 'pdf') {
    if (file.size > MAX_PDF_BYTES) {
      warnings.push(
        `"${file.name}" (${formatAttachmentSize(file.size)}) exceeds the 25 MB PDF limit.`,
      );
      return null;
    }
    if (file.size <= INLINE_BINARY_LIMIT_BYTES) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        id,
        name: file.name,
        mimeType: 'application/pdf',
        sizeBytes: file.size,
        kind: 'pdf',
        base64Data: stripDataUrlPrefix(dataUrl),
        fromZipName,
      };
    }
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      kind: 'pdf',
      rawFile: file,
      fromZipName,
    };
  }

  // Text / Code file
  if (file.size > MAX_TEXT_FILE_BYTES) {
    warnings.push(
      `"${file.name}" (${formatAttachmentSize(file.size)}) exceeds 500 KB for text/code files.`,
    );
    return null;
  }
  const rawText = await file.text();
  const truncated = rawText.length > MAX_TEXT_CHARS;
  const textContent = truncated ? rawText.slice(0, MAX_TEXT_CHARS) : rawText;
  if (truncated) {
    warnings.push(`"${file.name}" was truncated to 120,000 characters to fit model token limits.`);
  }
  return {
    id,
    name: file.name,
    mimeType: file.type || 'text/plain',
    sizeBytes: file.size,
    kind: 'text',
    textContent,
    truncated,
    fromZipName,
  };
}

function shouldIgnoreZipEntryPath(path: string): boolean {
  const normalized = path.replace(/\\/g, '/').trim();
  if (!normalized || normalized.endsWith('/')) return true;
  if (
    normalized.startsWith('__MACOSX/') ||
    normalized.includes('/__MACOSX/') ||
    normalized.includes('node_modules/') ||
    normalized.includes('.git/')
  ) {
    return true;
  }
  const baseName = normalized.split('/').pop() || '';
  if (!baseName || baseName === '.DS_Store' || baseName.startsWith('._')) {
    return true;
  }
  return false;
}

const DISALLOWED_CLI_SCRIPT_EXTENSIONS = /\.(sh|bash|zsh|py|pyc|mjs|cjs|bat|cmd|ps1|exe|dmg|app|bin)$/i;

const CLI_FENCE_LANGUAGES = new Set([
  'bash',
  'sh',
  'shell',
  'zsh',
  'fish',
  'cmd',
  'batch',
  'bat',
  'powershell',
  'ps1',
  'console',
  'terminal',
  'python',
  'py',
  'python3',
  'node',
  'nodejs',
  'javascript',
  'js',
  'mjs',
  'cjs',
  'ts',
  'typescript',
  'dockerfile',
  'makefile',
]);

const CLI_COMMAND_LINE_REGEX =
  /(?:^\s*[$>#]\s*(?:bash|sh|zsh|python\d*|node|npm|npx|pnpm|yarn|bun|pip\d*|uv|conda|ffmpeg|ffprobe|edge-tts|git|curl|wget|chmod|mkdir|cd|export|set|env|sudo|brew|apt(?:-get)?|\.?\/[\w./-]+)\b|^\s*(?:bash|sh|zsh|python3?|node|npm|npx|pnpm|yarn|bun|pip3?|uv|conda|ffmpeg|ffprobe|edge-tts|chmod|curl|wget|sudo|brew|apt-get)\s+\S|^\s*#!\/|^\s*(?:run|execute|install)\s+(?:this\s+|the\s+)?(?:command|script|terminal|cli|python|node|bash|shell)\b)/i;

const CLI_PATH_OR_SCRIPT_REF_REGEX =
  /(?:\b[\w./-]+\.(?:sh|py|mjs|cjs|bat|ps1)\b|(?:^|[\s(`"'])(?:\/(?:Users|home|usr|opt|var|tmp|etc|bin|mnt|Volumes)\/[^\s`)"']+|~\/[^\s`)"']+|\.\.?\/(?:scripts?|bin|tools?|cli|src|out|output|assets)\/[^\s`)"']+|[A-Za-z]:\\[^\s`)"']+)|\b(?:ffmpeg|ffprobe|edge-tts|moviepy|pydub|playwright|puppeteer|subprocess|os\.system|child_process|remotion\s+render|pip3?\s+install|npm\s+(?:install|run)|npx\s+\S+|python3?\s+[\w./-]+|node\s+[\w./-]+|bash\s+[\w./-]+)\b)/i;

const CLI_HEADING_REGEX =
  /^#{1,6}\s+.*(?:cli\b|terminal\b|command[\s-]?line|installation\b|local\s+setup|quick\s*start\s*\(cli\)|prerequisites\b|dependencies\b|running\s+the\s+script|how\s+to\s+run|local\s+render|ffmpeg\b|(?:bash|shell|python|node|cli|helper|build|render|automation)\s+scripts?\b|file\s+structure|directory\s+structure|folder\s+structure|environment\s+variables|troubleshooting\s+cli|usage\s*\(cli\))/i;

const CLI_JSON_KEY_REGEX =
  /^(?:cmd|command|commands|cli|cli_?scripts?|shell_?scripts?|render_?scripts?|shell|exec|executable|entrypoint|bin|binary|cwd|workdir|file_?path|output_?path|script_?path|install|setup|ffmpeg|python|node|bash|terminal|dependencies|devDependencies|requirements)$/i;

function sanitizeJsonValueForSkillRulebook(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    const cleaned = sanitizeSkillRulebookText(value);
    return cleaned ? cleaned : undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    const next = value
      .map((item) => sanitizeJsonValueForSkillRulebook(item, depth + 1))
      .filter((item) => item !== undefined);
    return next.length > 0 ? next : undefined;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (CLI_JSON_KEY_REGEX.test(k.trim())) continue;
      const sanitizedVal = sanitizeJsonValueForSkillRulebook(v, depth + 1);
      if (sanitizedVal !== undefined) {
        out[k] = sanitizedVal;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return undefined;
}

/**
 * Strips desktop CLI/terminal commands, shell/python/node code blocks, script filenames
 * (.sh, .py, .mjs), and local OS file paths from uploaded .zip Skill Rulebooks (.md/.txt/.json),
 * keeping ONLY creative storytelling, pacing, hook, visual, and caption style guidelines.
 */
export function sanitizeSkillRulebookText(rawContent: string, fileName = ''): string {
  const input = String(rawContent || '').replace(/\r\n/g, '\n').trim();
  if (!input) return '';

  // 1. Structured JSON rulebook sanitization
  const isJson = /\.json$/i.test(fileName) || (input.startsWith('{') && input.endsWith('}'));
  if (isJson) {
    try {
      const parsed = JSON.parse(input) as unknown;
      const cleanedObj = sanitizeJsonValueForSkillRulebook(parsed);
      if (cleanedObj !== undefined) {
        return JSON.stringify(cleanedObj, null, 2);
      }
      return '';
    } catch {
      // Fall through to markdown/text sanitizer
    }
  }

  // 2. Strip fenced code blocks containing desktop CLI/shell/python/node commands or script paths
  const withoutCliFences = input.replace(
    /```([a-zA-Z0-9_.-]*)\n([\s\S]*?)```/g,
    (fullMatch, rawLang: string, body: string) => {
      const lang = (rawLang || '').trim().toLowerCase();
      if (CLI_FENCE_LANGUAGES.has(lang)) {
        return '';
      }
      if (CLI_COMMAND_LINE_REGEX.test(body) || CLI_PATH_OR_SCRIPT_REF_REGEX.test(body)) {
        return '';
      }
      return fullMatch;
    },
  );

  // 3. Remove CLI/setup markdown sections and filter desktop terminal/path lines
  const lines = withoutCliFences.split('\n');
  const keptLines: string[] = [];
  let skipUntilHeadingLevel: number | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const headingMatch = trimmed.match(/^(#{1,6})\s+/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      if (skipUntilHeadingLevel !== null && level <= skipUntilHeadingLevel) {
        skipUntilHeadingLevel = null;
      }
      if (CLI_HEADING_REGEX.test(trimmed)) {
        skipUntilHeadingLevel = level;
        continue;
      }
    }

    if (skipUntilHeadingLevel !== null) {
      continue;
    }

    if (!trimmed) {
      keptLines.push('');
      continue;
    }

    // Drop pure CLI command lines or refusal disclaimers
    if (
      CLI_COMMAND_LINE_REGEX.test(trimmed) ||
      /(?:cannot|can't|unable\s+to)\s+(?:generate|create|render|export)\s+(?:an?\s+)?mp4/i.test(
        trimmed,
      )
    ) {
      continue;
    }

    // Scrub inline backtick CLI commands / script paths from creative prose lines
    let cleanedLine = rawLine.replace(/`([^`]+)`/g, (m, codeText: string) => {
      if (
        CLI_COMMAND_LINE_REGEX.test(codeText) ||
        CLI_PATH_OR_SCRIPT_REF_REGEX.test(codeText) ||
        /\b(?:bash|python3?|node|npm|npx|pip3?|ffmpeg|ffprobe|edge-tts)\b/i.test(codeText)
      ) {
        return '';
      }
      return m;
    });

    // If the remaining line still primarily instructs running desktop scripts/paths, drop it
    if (CLI_PATH_OR_SCRIPT_REF_REGEX.test(cleanedLine)) {
      continue;
    }

    cleanedLine = cleanedLine
      .replace(/\s{2,}/g, ' ')
      .replace(/\(\s*\)/g, '')
      .trimEnd();

    if (cleanedLine.replace(/^[-*•\d.)\s]+/, '').trim().length > 0) {
      keptLines.push(cleanedLine);
    }
  }

  return keptLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Inspects and extracts supported files (.md, .txt, .json, code, .mp3, .wav, .mp4, images, PDF)
 * directly in the browser using JSZip so the AI assistant and MP4 Studio can read or import them.
 */
async function extractZipArchiveToAttachments(
  zipFile: File,
  remainingSlots: number,
  warnings: string[],
): Promise<ChatAttachment[]> {
  if (remainingSlots <= 0) return [];
  if (zipFile.size > MAX_ZIP_BYTES) {
    warnings.push(
      `"${zipFile.name}" (${formatAttachmentSize(zipFile.size)}) exceeds the 100 MB ZIP limit.`,
    );
    return [];
  }

  let archive: JSZip;
  try {
    archive = await JSZip.loadAsync(zipFile);
  } catch {
    warnings.push(
      `Could not read ZIP archive "${zipFile.name}". Make sure it is a valid, non-encrypted .zip file.`,
    );
    return [];
  }

  const allEntries = Object.values(archive.files).filter(
    (entry) => !entry.dir && !shouldIgnoreZipEntryPath(entry.name),
  );

  const ruleTextEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];
  const otherTextEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];
  const mediaEntries: Array<{
    path: string;
    baseName: string;
    kind: Exclude<AttachmentKind, 'text' | 'image'>;
    entry: JSZip.JSZipObject;
  }> = [];
  const skippedImageNames: string[] = [];
  let skippedCliScriptCount = 0;
  let unsupportedCount = 0;

  const isAnyImageFileName = (name: string): boolean =>
    /\.(png|jpe?g|webp|svg|gif|bmp|ico|avif|tiff?)$/i.test(name);
  const isRulebookDocFileName = (name: string): boolean =>
    /\.(md|markdown|txt|json)$/i.test(name);

  for (const entry of allEntries) {
    const cleanPath = entry.name.replace(/\\/g, '/');
    const baseName = cleanPath.split('/').pop() || cleanPath;

    // Strictly IGNORE all image files (.png, .jpg, .jpeg, .webp, .svg, etc.) inside uploaded .zip archives
    // so style-sheet.png or reference diagrams NEVER get extracted or attached to Shot 1.
    if (isAnyImageFileName(baseName)) {
      skippedImageNames.push(baseName);
      continue;
    }

    // Strictly IGNORE desktop CLI/terminal script files (.sh, .py, .mjs, .cjs, .bat, .ps1)
    if (DISALLOWED_CLI_SCRIPT_EXTENSIONS.test(baseName)) {
      skippedCliScriptCount += 1;
      continue;
    }

    const kind = detectAttachmentKindByNameAndMime(baseName);
    if (!kind) {
      unsupportedCount += 1;
      continue;
    }
    if (kind === 'image') {
      skippedImageNames.push(baseName);
      continue;
    }
    if (kind === 'text') {
      if (isRulebookDocFileName(baseName)) {
        ruleTextEntries.push({ path: cleanPath, entry });
      } else {
        otherTextEntries.push({ path: cleanPath, entry });
      }
    } else {
      mediaEntries.push({ path: cleanPath, baseName, kind, entry });
    }
  }

  // Prefer .md, .txt, and .json rulebook files strictly when present in the ZIP archive
  const textEntries = ruleTextEntries.length > 0 ? ruleTextEntries : otherTextEntries;

  if (textEntries.length === 0 && mediaEntries.length === 0) {
    warnings.push(
      skippedImageNames.length > 0
        ? `"${zipFile.name}" contained only image files (${skippedImageNames.length} skipped). Upload a ZIP with .md, .txt, or .json skill rule files.`
        : `"${zipFile.name}" had no supported .md, .txt, or .json files inside.`,
    );
    return [];
  }

  const extracted: ChatAttachment[] = [];
  let slotsLeft = remainingSlots;

  // 1. Bundle sanitized creative guidelines from .md / .txt / .json instruction files into one Active Skill Rulebook
  if (textEntries.length > 0 && slotsLeft > 0) {
    const limitedTextEntries = textEntries.slice(0, MAX_ZIP_ENTRIES_PER_ARCHIVE);
    const manifestLines = [
      `Active Skill Rulebook ZIP: ${zipFile.name} (${formatAttachmentSize(zipFile.size)})`,
      `Creative Guidelines Only (Storytelling, Pacing, Hook & Caption Style — desktop CLI/terminal commands stripped for OmniFlow Browser-Native 60fps MP4 Studio):`,
      `Loaded Rule Files (${limitedTextEntries.length}${textEntries.length > limitedTextEntries.length ? ` of ${textEntries.length}` : ''}):`,
      ...limitedTextEntries.map((t) => `- ${t.path}`),
    ];
    if (skippedCliScriptCount > 0) {
      manifestLines.push(
        `Ignored ${skippedCliScriptCount} desktop CLI/script file(s) (.sh/.py/.mjs) — OmniFlow renders MP4 natively in-browser.`,
      );
    }
    if (skippedImageNames.length > 0) {
      manifestLines.push(
        `Ignored ${skippedImageNames.length} archive image file(s) (${skippedImageNames.slice(0, 5).join(', ')}) — never attached to video shots.`,
      );
    }

    const sections: string[] = [manifestLines.join('\n')];
    let totalChars = sections[0].length;
    let truncated = textEntries.length > limitedTextEntries.length;

    for (const item of limitedTextEntries) {
      if (totalChars >= MAX_TEXT_CHARS) {
        truncated = true;
        break;
      }
      try {
        const rawContent = await item.entry.async('string');
        const sanitizedContent = sanitizeSkillRulebookText(rawContent, item.path);
        if (!sanitizedContent) continue;
        const header = `\n\n=== Creative Rulebook Guidelines (${item.path}) ===\n`;
        const budget = MAX_TEXT_CHARS - totalChars - header.length;
        if (budget <= 64) {
          truncated = true;
          break;
        }
        const slice =
          sanitizedContent.length > budget ? sanitizedContent.slice(0, budget) : sanitizedContent;
        if (sanitizedContent.length > budget) truncated = true;
        sections.push(`${header}${slice}`);
        totalChars += header.length + slice.length;
      } catch {
        // Skip unreadable text entry
      }
    }

    const combinedText = sections.join('');
    extracted.push({
      id: `att_zip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${zipFile.name} (${limitedTextEntries.length} ${limitedTextEntries.length === 1 ? 'rule file' : 'rule files'})`,
      mimeType: 'text/plain',
      sizeBytes: new Blob([combinedText]).size,
      kind: 'text',
      textContent: combinedText,
      truncated,
      fromZipName: zipFile.name,
      zipRuleFiles: limitedTextEntries.map((t) => t.path),
      zipSkippedImages: skippedImageNames,
    });
    slotsLeft -= 1;
  }

  // 2. Only extract non-image audio/video/PDF entries if this ZIP is not a pure rulebook archive
  const isPureSkillRulebook = ruleTextEntries.length > 0;
  const mediaCap = isPureSkillRulebook
    ? 0
    : Math.min(mediaEntries.length, MAX_ZIP_ENTRIES_PER_ARCHIVE, slotsLeft);

  for (let i = 0; i < mediaCap; i++) {
    const item = mediaEntries[i];
    try {
      const blob = await item.entry.async('blob');
      const inferredMime = inferMimeTypeFromExtension(item.baseName);
      const extractedFile = new File([blob], item.baseName, { type: inferredMime });
      const att = await processSingleSupportedFile(extractedFile, item.kind, warnings, zipFile.name);
      if (att) {
        extracted.push(att);
        slotsLeft -= 1;
      }
    } catch {
      warnings.push(`Could not extract "${item.path}" from "${zipFile.name}".`);
    }
  }

  if (unsupportedCount > 0 && extracted.length > 0) {
    warnings.push(
      `Loaded ${extracted.length} rulebook bundle from "${zipFile.name}" (${unsupportedCount} unsupported file(s) skipped).`,
    );
  }

  return extracted;
}

export async function processSelectedFiles(
  fileList: FileList | File[],
  existingCount: number,
): Promise<ProcessFilesResult> {
  const incoming = Array.from(fileList);
  const warnings: string[] = [];
  const attachments: ChatAttachment[] = [];

  for (const file of incoming) {
    const remainingSlots = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - (existingCount + attachments.length));
    if (remainingSlots <= 0) {
      warnings.push(`Maximum ${MAX_ATTACHMENTS_PER_MESSAGE} attachments per message reached.`);
      break;
    }

    if (isZipFile(file)) {
      const extracted = await extractZipArchiveToAttachments(file, remainingSlots, warnings);
      attachments.push(...extracted);
      continue;
    }

    const kind = detectAttachmentKind(file);
    if (!kind) {
      warnings.push(
        `Unsupported file "${file.name}". Use ZIP archives (.zip), JPG/PNG/WebP/SVG images, MP3/WAV/M4A audio, MP4/WebM videos, PDF, or code/text files.`,
      );
      continue;
    }

    const att = await processSingleSupportedFile(file, kind, warnings);
    if (att) {
      attachments.push(att);
    }
  }

  return { attachments, warnings };
}

/**
 * Streams a large (>12 MB) video or PDF directly to Gemini's Resumable Files API
 * and polls until ACTIVE so mobile browsers avoid loading huge Base64 strings into JSON.
 */
export async function uploadFileToGeminiFilesApi(
  apiKey: string,
  file: File,
  mimeType: string,
  signal?: AbortSignal,
  onStatus?: (text: string) => void,
): Promise<{ fileUri: string; mimeType: string }> {
  onStatus?.(`Uploading ${file.name} (${formatAttachmentSize(file.size)}) to Gemini Files API...`);

  const startResp = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey.trim())}`,
    {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(file.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ file: { display_name: file.name } }),
      signal,
    },
  );

  if (!startResp.ok) {
    throw new Error(
      `Gemini Files API start failed (HTTP ${startResp.status}). Try a clip under 12 MB for instant inline upload.`,
    );
  }

  const uploadUrl = startResp.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error(
      'Browser CORS blocked reading the resumable upload header for files over 12 MB. Please trim the file under 12 MB to send inline.',
    );
  }

  const uploadResp = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(file.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: file,
    signal,
  });

  if (!uploadResp.ok) {
    throw new Error(`Gemini file upload failed (HTTP ${uploadResp.status}).`);
  }

  const uploaded = (await uploadResp.json()) as {
    file?: { name?: string; uri?: string; mimeType?: string; state?: string };
  };
  let fileInfo = uploaded.file;
  if (!fileInfo?.uri || !fileInfo?.name) {
    throw new Error('Gemini Files API did not return a valid file URI.');
  }

  // Poll processing state (videos usually take a few seconds to become ACTIVE)
  let attempts = 0;
  while (fileInfo.state === 'PROCESSING' && attempts < 20) {
    onStatus?.(`Processing ${file.name} on Gemini (${attempts + 1}/20)...`);
    await new Promise((r) => window.setTimeout(r, 1500));
    const pollResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileInfo.name}?key=${encodeURIComponent(apiKey.trim())}`,
      { signal },
    );
    if (!pollResp.ok) break;
    fileInfo = (await pollResp.json()) as typeof fileInfo;
    attempts += 1;
  }

  if (fileInfo?.state === 'FAILED') {
    throw new Error(`Gemini failed to process "${file.name}".`);
  }

  return {
    fileUri: fileInfo.uri!,
    mimeType: fileInfo.mimeType || mimeType,
  };
}
