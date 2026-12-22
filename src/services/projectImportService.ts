import JSZip from 'jszip';
import { inferLanguageFromPath } from '../data/starterWorkspace';
import { VirtualFile } from '../types/studio';

export interface ProjectImportResult {
  files: VirtualFile[];
  projectName: string;
  source: 'zip' | 'github';
  importedCount: number;
  imageCount: number;
  skippedCount: number;
  warnings: string[];
}

const MAX_IMPORT_FILES = 700;
const MAX_SINGLE_FILE_BYTES = 1536 * 1024; // 1.5 MB per text source/data file (supports large astronomy/catalog JSON/JS)
const MAX_SINGLE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per image asset
const MAX_TOTAL_IMPORT_BYTES = 40 * 1024 * 1024; // 40 MB total workspace cap (persisted in IndexedDB)

const IGNORED_DIRECTORY_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.vite',
  '.cache',
  '.parcel-cache',
  '.vercel',
  '.netlify',
  '.turbo',
  '.output',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'vendor',
  '__macosx',
  '.idea',
  '.vscode',
]);

const IGNORED_EXACT_FILENAMES = new Set([
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'bun.lock',
  'composer.lock',
  'cargo.lock',
]);

const IMAGE_ASSET_MIME_MAP: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
};

const SKIPPED_BINARY_EXTENSIONS = new Set([
  'icns',
  'tiff',
  'psd',
  'mp4',
  'mov',
  'webm',
  'avi',
  'mkv',
  'mp3',
  'wav',
  'ogg',
  'flac',
  'm4a',
  'aac',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'pdf',
  'zip',
  'tar',
  'gz',
  'tgz',
  'bz2',
  '7z',
  'rar',
  'exe',
  'dll',
  'so',
  'dylib',
  'bin',
  'wasm',
  'pyc',
  'class',
  'jar',
  'db',
  'sqlite',
  'sqlite3',
  'map',
]);

export function getImageMimeType(path: string): string | null {
  const clean = path.split('?')[0].split('#')[0].toLowerCase();
  const ext = clean.includes('.') ? clean.split('.').pop() || '' : '';
  return IMAGE_ASSET_MIME_MAP[ext] || null;
}

export function isDataUriImageFile(file: Pick<VirtualFile, 'path' | 'content' | 'language'>): boolean {
  return (
    file.language === 'image' ||
    file.content.startsWith('data:image/') ||
    Boolean(getImageMimeType(file.path))
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function normalizeImportedPath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

export function shouldIgnoreProjectPath(rawPath: string): { ignore: boolean; reason?: string } {
  const clean = normalizeImportedPath(rawPath);
  if (!clean) return { ignore: true, reason: 'empty' };

  const segments = clean.split('/');
  for (let i = 0; i < segments.length; i++) {
    const lower = segments[i].toLowerCase();
    if (IGNORED_DIRECTORY_SEGMENTS.has(lower)) {
      return { ignore: true, reason: 'ignored-dir' };
    }
    if (i === segments.length - 1 && IGNORED_EXACT_FILENAMES.has(lower)) {
      return { ignore: true, reason: 'ignored-file' };
    }
  }

  const filename = segments[segments.length - 1].toLowerCase();
  const ext = filename.includes('.') ? filename.split('.').pop() || '' : '';
  if (ext && SKIPPED_BINARY_EXTENSIONS.has(ext)) {
    return { ignore: true, reason: 'binary' };
  }

  return { ignore: false };
}

function isLikelyBinaryText(content: string): boolean {
  // Check first 2 KB for null bytes or high control-char ratio
  const sample = content.slice(0, 2048);
  if (sample.includes('\u0000')) return true;
  let bad = 0;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32)) bad += 1;
  }
  return sample.length > 0 && bad / sample.length > 0.1;
}

function stripCommonRootFolder(paths: string[]): { prefix: string; stripped: Map<string, string> } {
  const map = new Map<string, string>();
  if (paths.length === 0) return { prefix: '', stripped: map };

  const firstSegments = paths.map((p) => {
    const idx = p.indexOf('/');
    return idx > 0 ? p.slice(0, idx) : '';
  });

  const first = firstSegments[0];
  const REAL_PROJECT_ROOT_FOLDERS = new Set([
    'src',
    'components',
    'pages',
    'public',
    'app',
    'lib',
    'assets',
    'styles',
    'images',
    'img',
    'js',
    'css',
    'fonts',
    'data',
    'deities',
    'og-card',
    'seo-chunks',
    'api',
    'utils',
    'hooks',
    'services',
  ]);
  const allShareRoot =
    Boolean(first) &&
    firstSegments.every((seg) => seg === first) &&
    !REAL_PROJECT_ROOT_FOLDERS.has(first.toLowerCase());

  const prefix = allShareRoot ? `${first}/` : '';
  for (const p of paths) {
    const nextPath = allShareRoot ? p.slice(prefix.length) : p;
    if (nextPath) map.set(p, nextPath);
  }
  return { prefix, stripped: map };
}

export function sanitizeExportZipFilename(projectName?: string): string {
  const raw = (projectName || '').trim();
  if (!raw) return 'omniflow-project-export.zip';
  const slug = raw
    .replace(/^.*\//, '') // use repo name if "owner/repo"
    .replace(/\.zip$/i, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${slug}.zip` : 'omniflow-project-export.zip';
}

function filePriorityWeight(p: string): number {
  const lower = p.toLowerCase();
  if (lower === 'package.json') return 0;
  if (lower === 'index.html') return 1;
  if (lower === 'readme.md') return 2;
  if (getImageMimeType(lower)) return 10;
  if (!p.includes('/')) return 3;
  if (lower.startsWith('src/')) return 4;
  if (lower.startsWith('app/')) return 5;
  if (lower.startsWith('pages/')) return 6;
  if (lower.startsWith('components/')) return 7;
  if (lower.startsWith('public/')) return 8;
  return 9;
}

export function sortWorkspaceFiles(files: VirtualFile[]): VirtualFile[] {
  return [...files].sort((a, b) => {
    const wa = filePriorityWeight(a.path);
    const wb = filePriorityWeight(b.path);
    if (wa !== wb) return wa - wb;
    return a.path.localeCompare(b.path);
  });
}

export function pickBestEntryFile(files: VirtualFile[]): string {
  const preferred = [
    'src/App.tsx',
    'src/App.jsx',
    'src/app.tsx',
    'app/page.tsx',
    'pages/index.tsx',
    'pages/index.js',
    'index.html',
    'package.json',
    'README.md',
  ];
  for (const target of preferred) {
    const match = files.find((f) => f.path.toLowerCase() === target.toLowerCase());
    if (match) return match.path;
  }
  const firstCode = files.find((f) => !isDataUriImageFile(f));
  return firstCode?.path || files[0]?.path || 'index.html';
}

/**
 * Returns true if the virtual workspace holds a real multi-file / imported project
 * (e.g., package.json, src/, components/, pages/, public/, or > 4 files)
 * so AI tools never overwrite it with a dummy vanilla template.
 */
export function isImportedMultiFileProject(files: VirtualFile[]): boolean {
  if (files.length === 0) return false;
  const hasProjectManifest = files.some((f) => {
    const lower = f.path.toLowerCase();
    return (
      lower === 'package.json' ||
      lower === 'tsconfig.json' ||
      lower === 'vite.config.ts' ||
      lower === 'vite.config.js' ||
      lower === 'next.config.js' ||
      lower === 'next.config.mjs' ||
      lower === 'next.config.ts'
    );
  });
  if (hasProjectManifest) return true;

  const hasNestedDirs = files.some((f) =>
    /^(src|components|pages|app|public|lib|hooks|services|styles|utils)\//i.test(f.path),
  );
  if (hasNestedDirs) return true;

  return files.length > 4;
}

/**
 * Unpacks a user-uploaded `.zip` archive in the browser using JSZip, preserving both
 * source code and image assets (as data URIs) while auto-skipping heavy directories like
 * `node_modules/`, `.git/`, and `dist/`.
 */
export async function importProjectFromZip(
  file: File,
  onProgress?: (status: string) => void,
): Promise<ProjectImportResult> {
  onProgress?.(`Reading ${file.name}...`);
  const zip = await JSZip.loadAsync(file);
  const allEntries: Array<{ rawPath: string; entry: JSZip.JSZipObject }> = [];

  zip.forEach((relativePath, entry) => {
    if (!entry.dir) {
      const normalized = normalizeImportedPath(relativePath);
      if (normalized) {
        allEntries.push({ rawPath: normalized, entry });
      }
    }
  });

  if (allEntries.length === 0) {
    throw new Error('The selected ZIP archive does not contain any files.');
  }

  const { stripped } = stripCommonRootFolder(allEntries.map((e) => e.rawPath));

  // Prioritize source files first, then images so code files are never dropped by MAX_IMPORT_FILES
  const prioritizedEntries = allEntries
    .map((item) => ({
      ...item,
      cleanPath: stripped.get(item.rawPath) || item.rawPath,
    }))
    .sort((a, b) => {
      const wa = filePriorityWeight(a.cleanPath);
      const wb = filePriorityWeight(b.cleanPath);
      if (wa !== wb) return wa - wb;
      return a.cleanPath.localeCompare(b.cleanPath);
    });

  const imported: VirtualFile[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;
  let imageCount = 0;
  let totalBytes = 0;
  const now = Date.now();

  for (let i = 0; i < prioritizedEntries.length; i++) {
    const { cleanPath, entry } = prioritizedEntries[i];
    const check = shouldIgnoreProjectPath(cleanPath);
    if (check.ignore) {
      skippedCount += 1;
      continue;
    }

    if (imported.length >= MAX_IMPORT_FILES) {
      skippedCount += 1;
      continue;
    }

    if (i % 15 === 0) {
      onProgress?.(`Extracting ${imported.length} files (${imageCount} images)...`);
    }

    const imageMime = getImageMimeType(cleanPath);
    try {
      const bytes = await entry.async('uint8array');
      const maxSingle = imageMime ? MAX_SINGLE_IMAGE_BYTES : MAX_SINGLE_FILE_BYTES;
      if (bytes.byteLength > maxSingle) {
        skippedCount += 1;
        continue;
      }
      if (totalBytes + bytes.byteLength > MAX_TOTAL_IMPORT_BYTES) {
        skippedCount += 1;
        continue;
      }

      if (imageMime) {
        const b64 = bytesToBase64(bytes);
        totalBytes += bytes.byteLength;
        imageCount += 1;
        imported.push({
          path: cleanPath,
          content: `data:${imageMime};base64,${b64}`,
          language: 'image',
          updatedAt: now,
        });
      } else {
        const content = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        if (isLikelyBinaryText(content)) {
          skippedCount += 1;
          continue;
        }

        totalBytes += bytes.byteLength;
        imported.push({
          path: cleanPath,
          content,
          language: inferLanguageFromPath(cleanPath),
          updatedAt: now,
        });
      }
    } catch {
      skippedCount += 1;
    }
  }

  if (imported.length === 0) {
    throw new Error(
      'No readable source or image files found in this ZIP (only unsupported binaries or ignored directories like node_modules/.git were present).',
    );
  }

  if (prioritizedEntries.length - skippedCount > MAX_IMPORT_FILES) {
    warnings.push(`Loaded the first ${MAX_IMPORT_FILES} files to keep mobile memory fast.`);
  }

  const sorted = sortWorkspaceFiles(imported);
  const projectName = file.name.replace(/\.zip$/i, '') || 'Imported ZIP Project';

  return {
    files: sorted,
    projectName,
    source: 'zip',
    importedCount: sorted.length,
    imageCount,
    skippedCount,
    warnings,
  };
}

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  branch?: string;
  subPath?: string;
}

export function parseGitHubRepoUrl(rawInput: string): ParsedGitHubRepo | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Allow shorthand `owner/repo`
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    const [owner, repoRaw] = trimmed.split('/');
    return { owner, repo: repoRaw.replace(/\.git$/i, '') };
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (!/(^|\.)github\.com$/i.test(url.hostname)) {
    return null;
  }

  const parts = url.pathname
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  let branch: string | undefined;
  let subPath: string | undefined;

  if (parts[2] === 'tree' && parts[3]) {
    branch = decodeURIComponent(parts[3]);
    if (parts.length > 4) {
      subPath = parts.slice(4).map(decodeURIComponent).join('/');
    }
  }

  return { owner, repo, branch, subPath };
}

interface GitHubTreeItem {
  path: string;
  type: 'blob' | 'tree' | 'commit';
  size?: number;
}

/**
 * Fetches a public GitHub repository tree via GitHub REST API and downloads all source & image files
 * from raw.githubusercontent.com directly into OmniFlow's virtual workspace.
 */
export async function importProjectFromGitHub(
  rawUrl: string,
  onProgress?: (status: string) => void,
): Promise<ProjectImportResult> {
  const parsed = parseGitHubRepoUrl(rawUrl);
  if (!parsed) {
    throw new Error(
      'Enter a valid public GitHub repository URL (e.g. https://github.com/user/repo).',
    );
  }

  const { owner, repo, subPath } = parsed;
  let branch = parsed.branch;

  onProgress?.(`Connecting to github.com/${owner}/${repo}...`);
  if (!branch) {
    const metaResp = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { headers: { Accept: 'application/vnd.github+json' } },
    );
    if (!metaResp.ok) {
      if (metaResp.status === 404) {
        throw new Error(
          `Repository "${owner}/${repo}" not found or is private. Only public GitHub repos can be loaded directly.`,
        );
      }
      if (metaResp.status === 403) {
        throw new Error(
          'GitHub API rate limit reached (60 requests/hr for anonymous IPs). Wait a few minutes or download the repo as ZIP and use "Import Project (.zip)".',
        );
      }
      throw new Error(`GitHub API error (HTTP ${metaResp.status}).`);
    }
    const metaJson = (await metaResp.json()) as { default_branch?: string };
    branch = metaJson.default_branch || 'main';
  }

  onProgress?.(`Reading repository tree (${owner}/${repo}@${branch})...`);
  const treeResp = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers: { Accept: 'application/vnd.github+json' } },
  );

  if (!treeResp.ok) {
    if (treeResp.status === 403) {
      throw new Error(
        'GitHub API rate limit reached. Download the repo ZIP from GitHub and use "Import Project (.zip)" instead.',
      );
    }
    throw new Error(`Could not fetch repository tree for branch "${branch}" (HTTP ${treeResp.status}).`);
  }

  const treeData = (await treeResp.json()) as {
    tree?: GitHubTreeItem[];
    truncated?: boolean;
  };
  const treeItems = Array.isArray(treeData.tree) ? treeData.tree : [];
  const subPrefix = subPath ? `${normalizeImportedPath(subPath)}/` : '';

  const eligible: Array<{ rawPath: string; workspacePath: string; size: number; imageMime: string | null }> = [];
  let skippedCount = 0;

  for (const item of treeItems) {
    if (item.type !== 'blob' || !item.path) continue;
    const normalized = normalizeImportedPath(item.path);
    if (subPrefix && !normalized.startsWith(subPrefix)) continue;

    const workspacePath = subPrefix ? normalized.slice(subPrefix.length) : normalized;
    const check = shouldIgnoreProjectPath(workspacePath);
    if (check.ignore) {
      skippedCount += 1;
      continue;
    }

    const imageMime = getImageMimeType(workspacePath);
    const maxSingle = imageMime ? MAX_SINGLE_IMAGE_BYTES : MAX_SINGLE_FILE_BYTES;
    const size = typeof item.size === 'number' ? item.size : 0;
    if (size > maxSingle) {
      skippedCount += 1;
      continue;
    }

    eligible.push({ rawPath: normalized, workspacePath, size, imageMime });
  }

  if (eligible.length === 0) {
    throw new Error('No readable source or image files found in this GitHub repository.');
  }

  // Prioritize core source files first, then image assets
  eligible.sort((a, b) => {
    const wa = filePriorityWeight(a.workspacePath);
    const wb = filePriorityWeight(b.workspacePath);
    if (wa !== wb) return wa - wb;
    return a.workspacePath.localeCompare(b.workspacePath);
  });

  const toFetch = eligible.slice(0, MAX_IMPORT_FILES);
  const warnings: string[] = [];
  if (treeData.truncated || eligible.length > MAX_IMPORT_FILES) {
    warnings.push(
      `Large repository detected: loaded ${toFetch.length} files (skipped ${skippedCount + Math.max(0, eligible.length - MAX_IMPORT_FILES)} heavy/unsupported/extra files).`,
    );
  }

  const imported: VirtualFile[] = [];
  let totalBytes = 0;
  let imageCount = 0;
  let completed = 0;
  const now = Date.now();
  const CONCURRENCY = 6;

  let cursor = 0;
  const worker = async () => {
    while (cursor < toFetch.length) {
      const idx = cursor++;
      const item = toFetch[idx];
      const encodedPath = item.rawPath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const rawFileUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch!)}/${encodedPath}`;

      try {
        const resp = await fetch(rawFileUrl);
        if (!resp.ok) {
          skippedCount += 1;
        } else if (item.imageMime) {
          const buf = await resp.arrayBuffer();
          const bytes = new Uint8Array(buf);
          if (
            bytes.byteLength <= MAX_SINGLE_IMAGE_BYTES &&
            totalBytes + bytes.byteLength <= MAX_TOTAL_IMPORT_BYTES
          ) {
            totalBytes += bytes.byteLength;
            imageCount += 1;
            imported.push({
              path: item.workspacePath,
              content: `data:${item.imageMime};base64,${bytesToBase64(bytes)}`,
              language: 'image',
              updatedAt: now,
            });
          } else {
            skippedCount += 1;
          }
        } else {
          const text = await resp.text();
          const byteSize = new Blob([text]).size;
          if (
            byteSize <= MAX_SINGLE_FILE_BYTES &&
            totalBytes + byteSize <= MAX_TOTAL_IMPORT_BYTES &&
            !isLikelyBinaryText(text)
          ) {
            totalBytes += byteSize;
            imported.push({
              path: item.workspacePath,
              content: text,
              language: inferLanguageFromPath(item.workspacePath),
              updatedAt: now,
            });
          } else {
            skippedCount += 1;
          }
        }
      } catch {
        skippedCount += 1;
      } finally {
        completed += 1;
        if (completed % 4 === 0 || completed === toFetch.length) {
          onProgress?.(`Loading ${completed}/${toFetch.length} files from ${owner}/${repo}...`);
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, toFetch.length) }, () => worker()));

  if (imported.length === 0) {
    throw new Error(
      'Could not download source files from raw.githubusercontent.com. Check network access or upload the repo as a .zip file.',
    );
  }

  const sorted = sortWorkspaceFiles(imported);
  return {
    files: sorted,
    projectName: `${owner}/${repo}`,
    source: 'github',
    importedCount: sorted.length,
    imageCount,
    skippedCount,
    warnings,
  };
}
