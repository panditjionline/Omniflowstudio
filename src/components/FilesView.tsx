import JSZip from 'jszip';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FilePlus2,
  Folder,
  FolderArchive,
  FolderGit2,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, ReactNode, useMemo, useRef, useState } from 'react';
import { inferLanguageFromPath } from '../data/starterWorkspace';
import { bundleWorkspaceToHtml } from '../services/previewBundler';
import {
  importProjectFromGitHub,
  importProjectFromZip,
  isDataUriImageFile,
  isImportedMultiFileProject,
  sanitizeExportZipFilename,
} from '../services/projectImportService';
import { triggerFileDownload } from '../services/storage';
import { sanitizeWorkspacePath } from '../services/toolEngine';
import { VirtualFile } from '../types/studio';
import { QuickHelpButton } from './QuickHelpButton';

interface FilesViewProps {
  files: VirtualFile[];
  projectName?: string;
  activePath: string;
  onSelectPath: (path: string) => void;
  onUpdateFileContent: (path: string, content: string) => void;
  onCreateFile: (path: string, content?: string) => void;
  onRenameFile: (oldPath: string, newPath: string) => void;
  onDeleteFile: (path: string) => void;
  onImportWorkspaceFiles: (importedFiles: VirtualFile[], importedProjectName?: string) => void;
  onResetWorkspace: () => void;
}

interface FolderTreeNode {
  name: string;
  path: string;
  folders: FolderTreeNode[];
  files: VirtualFile[];
  totalFiles: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function estimateFileBytes(file: VirtualFile): number {
  if (file.content.startsWith('data:')) {
    return Math.round((file.content.length * 3) / 4);
  }
  return new Blob([file.content]).size;
}

function compareTreeFiles(a: VirtualFile, b: VirtualFile): number {
  const rank = (name: string): number => {
    const lower = name.toLowerCase();
    if (lower === 'index.html') return 0;
    if (lower === 'package.json') return 1;
    if (lower === '404.html') return 2;
    if (lower === 'readme.md') return 3;
    return 10;
  };
  const na = a.path.split('/').pop() || a.path;
  const nb = b.path.split('/').pop() || b.path;
  const ra = rank(na);
  const rb = rank(nb);
  if (ra !== rb) return ra - rb;
  return na.localeCompare(nb, undefined, { numeric: true, sensitivity: 'base' });
}

function buildFolderTree(files: VirtualFile[]): { root: FolderTreeNode; allFolderPaths: string[] } {
  interface MutableNode {
    name: string;
    path: string;
    folderMap: Map<string, MutableNode>;
    files: VirtualFile[];
  }

  const rootMut: MutableNode = {
    name: '',
    path: '',
    folderMap: new Map(),
    files: [],
  };
  const allFolderPaths: string[] = [];

  for (const file of files) {
    const clean = file.path.replace(/^\/+/, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length <= 1) {
      rootMut.files.push(file);
      continue;
    }

    let cursor = rootMut;
    let accum = '';
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      accum = accum ? `${accum}/${seg}` : seg;
      let child = cursor.folderMap.get(seg);
      if (!child) {
        child = {
          name: seg,
          path: accum,
          folderMap: new Map(),
          files: [],
        };
        cursor.folderMap.set(seg, child);
        allFolderPaths.push(accum);
      }
      cursor = child;
    }
    cursor.files.push(file);
  }

  const finalize = (node: MutableNode): FolderTreeNode => {
    const folders = Array.from(node.folderMap.values())
      .map(finalize)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    const sortedFiles = [...node.files].sort(compareTreeFiles);
    const totalFiles =
      sortedFiles.length + folders.reduce((sum, child) => sum + child.totalFiles, 0);
    return {
      name: node.name,
      path: node.path,
      folders,
      files: sortedFiles,
      totalFiles,
    };
  };

  return { root: finalize(rootMut), allFolderPaths };
}

export function FilesView({
  files,
  projectName,
  activePath,
  onSelectPath,
  onUpdateFileContent,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onImportWorkspaceFiles,
  onResetWorkspace,
}: FilesViewProps) {
  const [creating, setCreating] = useState(false);
  const [newFilename, setNewFilename] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [mobileTreeOpen, setMobileTreeOpen] = useState(true);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [exportingZip, setExportingZip] = useState(false);

  // Full-Project ZIP & Public GitHub Repo Importer state
  const [githubPanelOpen, setGithubPanelOpen] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [importNotice, setImportNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const isMultiFileProtected = useMemo(() => isImportedMultiFileProject(files), [files]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, fileSearch]);

  const { root: folderTree, allFolderPaths } = useMemo(
    () => buildFolderTree(filteredFiles),
    [filteredFiles],
  );

  const isSearching = fileSearch.trim().length > 0;

  const activeFile = useMemo(
    () => files.find((f) => f.path === activePath) || files[0] || null,
    [files, activePath],
  );

  const activeIsImage = Boolean(
    activeFile && isDataUriImageFile(activeFile) && activeFile.content.startsWith('data:'),
  );
  const lineCount = activeFile && !activeIsImage ? activeFile.content.split('\n').length : 0;
  const activeBytes = activeFile ? estimateFileBytes(activeFile) : 0;

  const toggleFolder = (folderPath: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  const expandAncestorsForPath = (filePath: string) => {
    const parts = filePath.split('/');
    if (parts.length <= 1) return;
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      let accum = '';
      for (let i = 0; i < parts.length - 1; i++) {
        accum = accum ? `${accum}/${parts[i]}` : parts[i];
        next.add(accum);
      }
      return next;
    });
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeWorkspacePath(newFilename);
    if (!cleaned) return;
    if (!files.some((f) => f.path === cleaned)) {
      onCreateFile(cleaned, '');
    }
    expandAncestorsForPath(cleaned);
    onSelectPath(cleaned);
    setNewFilename('');
    setCreating(false);
  };

  const handleRenameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeFile) return;
    const cleaned = sanitizeWorkspacePath(renameDraft);
    if (!cleaned || cleaned === activeFile.path) {
      setRenaming(false);
      return;
    }
    onRenameFile(activeFile.path, cleaned);
    expandAncestorsForPath(cleaned);
    setRenaming(false);
  };

  const handleCopyActive = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = activeFile.content;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadActive = () => {
    if (!activeFile) return;
    if (activeFile.content.startsWith('data:')) {
      const anchor = document.createElement('a');
      anchor.href = activeFile.content;
      anchor.download = activeFile.path.split('/').pop() || 'asset';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return;
    }
    triggerFileDownload(activeFile.path.split('/').pop() || activeFile.path, activeFile.content);
  };

  const handleExportStandaloneHtml = () => {
    const bundled = bundleWorkspaceToHtml(files, { includeConsoleBridge: false });
    triggerFileDownload('omniflow-bundle.html', bundled, 'text/html;charset=utf-8');
  };

  const handleExportWorkspaceJson = () => {
    const payload = JSON.stringify(
      {
        projectName: projectName || 'omniflow-project',
        exportedAt: new Date().toISOString(),
        files: files.map((f) => ({ path: f.path, content: f.content })),
      },
      null,
      2,
    );
    triggerFileDownload('omniflow-workspace.json', payload, 'application/json;charset=utf-8');
  };

  const handleDownloadZip = async () => {
    if (exportingZip || files.length === 0) return;
    setExportingZip(true);
    try {
      const zip = new JSZip();
      for (const file of files) {
        const cleanPath = file.path.replace(/^\/+/, '');
        if (!cleanPath) continue;
        if (file.content.startsWith('data:') && file.content.includes(';base64,')) {
          const b64 = file.content.split(';base64,')[1] || '';
          zip.file(cleanPath, b64, { base64: true });
        } else {
          zip.file(cleanPath, file.content);
        }
      }
      const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = sanitizeExportZipFilename(projectName);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } finally {
      setExportingZip(false);
    }
  };

  const handleImportZipChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || importing) return;
    setImporting(true);
    setImportNotice(null);
    setImportProgress(`Reading ${file.name}...`);
    try {
      const result = await importProjectFromZip(file, setImportProgress);
      onImportWorkspaceFiles(result.files, result.projectName);
      setFileSearch('');
      setExpandedFolders(new Set());
      setMobileTreeOpen(true);
      const imgPart = result.imageCount > 0 ? ` (incl. ${result.imageCount} images)` : '';
      const skippedPart =
        result.skippedCount > 0 ? ` · skipped ${result.skippedCount} ignored/unsupported entries` : '';
      const warnPart = result.warnings.length > 0 ? ` (${result.warnings[0]})` : '';
      setImportNotice({
        ok: true,
        text: `Imported ${result.importedCount} files${imgPart} from "${result.projectName}"${skippedPart}${warnPart}. Exact folder structure preserved.`,
      });
    } catch (err) {
      setImportNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not import the selected ZIP archive.',
      });
    } finally {
      setImporting(false);
      setImportProgress('');
      e.target.value = '';
    }
  };

  const handleImportGitHubSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!githubUrl.trim() || importing) return;
    setImporting(true);
    setImportNotice(null);
    setImportProgress('Fetching GitHub repository tree...');
    try {
      const result = await importProjectFromGitHub(githubUrl, setImportProgress);
      onImportWorkspaceFiles(result.files, result.projectName);
      setFileSearch('');
      setExpandedFolders(new Set());
      setMobileTreeOpen(true);
      setGithubPanelOpen(false);
      const imgPart = result.imageCount > 0 ? ` (incl. ${result.imageCount} images)` : '';
      const skippedPart =
        result.skippedCount > 0 ? ` · skipped ${result.skippedCount} ignored/unsupported entries` : '';
      const warnPart = result.warnings.length > 0 ? ` (${result.warnings[0]})` : '';
      setImportNotice({
        ok: true,
        text: `Loaded ${result.importedCount} files${imgPart} from github.com/${result.projectName}${skippedPart}${warnPart}. Exact folder structure preserved.`,
      });
    } catch (err) {
      setImportNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not load public GitHub repository.',
      });
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const renderTreeNodes = (node: FolderTreeNode, depth: number): ReactNode => {
    const indentPx = depth * 14;
    return (
      <>
        {node.folders.map((folder) => {
          const isOpen = isSearching || expandedFolders.has(folder.path);
          return (
            <div key={`dir:${folder.path}`}>
              <button
                type="button"
                onClick={() => toggleFolder(folder.path)}
                style={{ paddingLeft: `${8 + indentPx}px` }}
                className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded-md pr-2 text-left text-xs text-zinc-300 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  )}
                  {isOpen ? (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400/90" />
                  ) : (
                    <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
                  )}
                  <span className="truncate font-mono font-medium">{folder.name}/</span>
                </span>
                <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zinc-500">
                  {folder.totalFiles}
                </span>
              </button>
              {isOpen && (
                <div className="border-l border-zinc-800/70 ml-3.5">
                  {renderTreeNodes(folder, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {node.files.map((file) => {
          const isSelected = activeFile?.path === file.path;
          const displayName = file.path.split('/').pop() || file.path;
          const isImg = isDataUriImageFile(file);
          return (
            <button
              key={`file:${file.path}`}
              type="button"
              onClick={() => {
                onSelectPath(file.path);
                setRenaming(false);
              }}
              style={{ paddingLeft: `${(depth === 0 ? 10 : 12) + indentPx}px` }}
              className={`flex min-h-[36px] w-full items-center justify-between gap-2 rounded-md pr-2 text-left text-xs transition-colors ${
                isSelected
                  ? 'bg-emerald-500/15 font-medium text-emerald-300'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
              title={file.path}
            >
              <span className="flex min-w-0 items-center gap-2">
                {isImg ? (
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                ) : (
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                )}
                <span className="truncate font-mono">{displayName}</span>
              </span>
              <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zinc-500">
                {formatBytes(estimateFileBytes(file))}
              </span>
            </button>
          );
        })}
      </>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* GitHub-Style Collapsible Folder Tree Explorer Sidebar */}
      <aside className="flex shrink-0 flex-col border-b border-zinc-800/90 bg-zinc-950 lg:w-80 lg:border-r lg:border-b-0">
        {/* Explorer Header */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setMobileTreeOpen((v) => !v)}
            className="flex min-w-0 items-center gap-1.5 text-left text-xs text-zinc-400 lg:pointer-events-none"
          >
            <span className="lg:hidden">
              {mobileTreeOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </span>
            <span className="truncate font-semibold text-zinc-200">
              {projectName ? projectName.replace(/^.*\//, '') : 'Workspace'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0 font-mono tabular-nums">{files.length} files</span>
            {folderTree.folders.length > 0 && (
              <span className="hidden shrink-0 font-mono tabular-nums text-zinc-500 sm:inline">
                · {allFolderPaths.length} folders
              </span>
            )}
          </button>

          <div className="flex items-center gap-1">
            {allFolderPaths.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (expandedFolders.size > 0) {
                    setExpandedFolders(new Set());
                  } else {
                    setExpandedFolders(new Set(allFolderPaths));
                  }
                }}
                className="inline-flex h-8 items-center rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 whitespace-nowrap"
                title={expandedFolders.size > 0 ? 'Collapse all folders' : 'Expand all folders'}
              >
                {expandedFolders.size > 0 ? 'Collapse' : 'Expand'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCreating((v) => !v);
                setNewFilename('');
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-emerald-400 transition-colors hover:border-emerald-500/40 hover:bg-zinc-800 whitespace-nowrap"
              title="New file (supports nested paths like assets/app.js)"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
            <QuickHelpButton topic="files" size="sm" />
          </div>
        </div>

        {/* Top Project Action Bar: Import ZIP + GitHub Repo URL + Download Project (.zip) */}
        <div className="space-y-2 border-b border-zinc-800/80 bg-zinc-900/35 px-3 py-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={importing}
              onClick={() => zipInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2 text-[11.5px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
              title="Unpack a .zip project in browser preserving exact folder hierarchy"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>Import Project (.zip)</span>
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => setGithubPanelOpen((v) => !v)}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${
                githubPanelOpen
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
              title="Load files from a public GitHub repository URL preserving folder paths"
            >
              <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>GitHub Repo URL</span>
            </button>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              onChange={(e) => void handleImportZipChange(e)}
              className="hidden"
            />
          </div>

          {/* Prominent One-Click Full Project Export (.zip) */}
          <button
            type="button"
            disabled={exportingZip || files.length === 0}
            onClick={() => void handleDownloadZip()}
            className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
            title={`Export all ${files.length} workspace files with exact folder paths as ${sanitizeExportZipFilename(projectName)}`}
          >
            {exportingZip ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileArchive className="h-3.5 w-3.5" />
            )}
            <span>{exportingZip ? 'Packaging ZIP...' : 'Download Project (.zip)'}</span>
          </button>

          {githubPanelOpen && (
            <form onSubmit={(e) => void handleImportGitHubSubmit(e)} className="space-y-1.5">
              <label
                htmlFor="github-repo-url-input"
                className="block text-[11px] font-medium text-zinc-400"
              >
                Load from Public GitHub Repo URL
              </label>
              <div className="flex gap-1.5">
                <input
                  id="github-repo-url-input"
                  type="text"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/user/repo"
                  disabled={importing}
                  className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 font-mono text-[11.5px] text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={importing || !githubUrl.trim()}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
                >
                  {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>Load</span>}
                </button>
              </div>
              <p className="text-[10.5px] leading-snug text-zinc-500">
                Preserves exact folder hierarchy (<span className="font-mono">assets/</span>,{' '}
                <span className="font-mono">src/</span>, <span className="font-mono">public/</span>,{' '}
                <span className="font-mono">index.html</span>). Auto-skips{' '}
                <span className="font-mono">node_modules/</span> &amp;{' '}
                <span className="font-mono">.git/</span>.
              </p>
            </form>
          )}

          {importing && importProgress && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-200">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
              <span className="truncate">{importProgress}</span>
            </div>
          )}

          {importNotice && !importing && (
            <div
              className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${
                importNotice.ok
                  ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
              }`}
            >
              <span>{importNotice.text}</span>
              <button
                type="button"
                onClick={() => setImportNotice(null)}
                aria-label="Dismiss import notice"
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isMultiFileProtected && (
            <div className="flex items-center gap-1.5 text-[10.5px] text-emerald-400/90">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Multi-file project protected from template overwrites</span>
            </div>
          )}
        </div>

        {/* Inline New File Creator */}
        {creating && (
          <form
            onSubmit={handleCreateSubmit}
            className="flex items-center gap-1.5 border-b border-zinc-800/80 bg-zinc-900/50 p-2.5"
          >
            <input
              type="text"
              autoFocus
              value={newFilename}
              onChange={(e) => setNewFilename(e.target.value)}
              placeholder="e.g. assets/banner.js or src/App.tsx"
              className="min-h-[38px] min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-md bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Add
            </button>
          </form>
        )}

        {/* Quick File Filter */}
        {files.length > 6 && (
          <div className="border-b border-zinc-800/70 px-2.5 py-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={fileSearch}
                onChange={(e) => setFileSearch(e.target.value)}
                placeholder={`Filter ${files.length} files & folders...`}
                className="min-h-[34px] w-full rounded-lg border border-zinc-800 bg-zinc-900/70 pr-7 pl-8 font-mono text-[11.5px] text-zinc-200 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
              {fileSearch && (
                <button
                  type="button"
                  onClick={() => setFileSearch('')}
                  aria-label="Clear file filter"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* GitHub-Style Collapsible Folder Tree (Vertical scrollable panel on mobile & full sidebar on desktop) */}
        <div
          className={`${
            mobileTreeOpen ? 'block' : 'hidden lg:block'
          } max-h-60 overflow-y-auto p-1.5 lg:max-h-none lg:flex-1`}
          role="tree"
          aria-label="Project folder tree"
        >
          {filteredFiles.length > 0 ? (
            <div className="space-y-0.5">{renderTreeNodes(folderTree, 0)}</div>
          ) : (
            <p className="px-2 py-3 text-xs text-zinc-500">
              No files match &ldquo;{fileSearch}&rdquo;.
            </p>
          )}
        </div>

        {/* Extra Export & Reset Actions (Desktop bottom) */}
        <div className="hidden space-y-1.5 border-t border-zinc-800/80 p-3 lg:block">
          <button
            type="button"
            onClick={handleExportStandaloneHtml}
            className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            <span>Download Bundled HTML</span>
          </button>
          <button
            type="button"
            onClick={handleExportWorkspaceJson}
            className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <FolderArchive className="h-3.5 w-3.5" />
            <span>Export Project JSON</span>
          </button>
          {confirmReset ? (
            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onResetWorkspace();
                  setConfirmReset(false);
                }}
                className="min-h-[36px] flex-1 rounded-lg bg-rose-500 px-2 text-xs font-semibold text-zinc-950 hover:bg-rose-400"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[36px] rounded-lg border border-zinc-800 px-2.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg text-xs text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Starter Project</span>
            </button>
          )}
        </div>
      </aside>

      {/* Code Editor / Image Preview Surface */}
      <div className="flex min-h-0 flex-1 flex-col bg-zinc-950">
        {activeFile ? (
          <>
            {/* Active File Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-900/40 px-3.5 py-2">
              {renaming ? (
                <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    className="min-h-[36px] rounded-md border border-zinc-700 bg-zinc-950 px-2.5 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[36px] rounded-md bg-emerald-500 px-3 text-xs font-semibold text-zinc-950"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(false)}
                    className="min-h-[36px] px-2 text-xs text-zinc-400"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
                  <span className="truncate font-mono font-semibold text-zinc-100">
                    {activeFile.path}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-zinc-500">
                    {inferLanguageFromPath(activeFile.path)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0 font-mono tabular-nums text-zinc-500">
                    {activeIsImage
                      ? `image asset · ${formatBytes(activeBytes)}`
                      : `${lineCount} lines · ${formatBytes(activeBytes)}`}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setRenameDraft(activeFile.path);
                    setRenaming(true);
                  }}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
                  title="Rename or move file path"
                  aria-label="Rename file"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                {!activeIsImage && (
                  <button
                    type="button"
                    onClick={handleCopyActive}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 whitespace-nowrap"
                    title="Copy file contents"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadActive}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 whitespace-nowrap"
                  title={`Download ${activeFile.path}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </button>
                {files.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteFile(activeFile.path)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-rose-950/50 hover:text-rose-400"
                    title="Delete file"
                    aria-label="Delete file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Image Asset Preview or Monospace Code Textarea */}
            {activeIsImage ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-auto bg-zinc-950 p-6">
                <div className="flex max-h-[70vh] max-w-full items-center justify-center overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                  <img
                    src={activeFile.content}
                    alt={activeFile.path}
                    className="max-h-[60vh] max-w-full rounded object-contain"
                  />
                </div>
                <p className="text-center font-mono text-xs text-zinc-400">
                  {activeFile.path} · {formatBytes(activeBytes)} · served automatically in Live Preview
                </p>
              </div>
            ) : (
              <div className="relative flex min-h-0 flex-1">
                <textarea
                  value={activeFile.content}
                  onChange={(e) => onUpdateFileContent(activeFile.path, e.target.value)}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  aria-label={`Code editor for ${activeFile.path}`}
                  className="h-full w-full resize-none overflow-auto whitespace-pre bg-zinc-950 p-4 font-mono text-[13px] leading-6 text-zinc-100 focus:outline-none"
                />
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-zinc-400">Your virtual workspace is empty.</p>
            <button
              type="button"
              onClick={onResetWorkspace}
              className="min-h-[44px] rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Restore Starter Project
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
