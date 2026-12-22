import JSZip from 'jszip';
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Check,
  Clipboard,
  Clock,
  Copy,
  Cpu,
  Download,
  Edit3,
  Eraser,
  ExternalLink,
  FileCode2,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDrive,
  Home,
  Info,
  Lock,
  Minus,
  MoreVertical,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  ChangeEvent,
  FormEvent,
  forwardRef,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { triggerFileDownload } from '../../services/storage';
import {
  BrowserStorageHealth,
  getIsolatedProfileKey,
  loadFileBlobFromIdb,
  migrateLegacyBookmarks,
  saveFileBlobToIdb,
  WIN_ACCENT_COLORS,
  WIN_WALLPAPERS,
  WinAppId,
  WindowsProfileData,
  WinFsNode,
  WinWallpaperId,
} from '../../services/windowsProfileStore';
import { VirtualFile } from '../../types/studio';
import { isMediaOrPdfFile } from './MediaPdfViewerApp';

/* -------------------------------------------------------------------------- */
/* 1. THIS PC (MY COMPUTER / FILE EXPLORER)                                   */
/* -------------------------------------------------------------------------- */
interface ThisPcAppProps {
  profile: WindowsProfileData;
  onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
  workspaceFiles: VirtualFile[];
  onCreateWorkspaceFile: (path: string, content?: string) => void;
  onRenameWorkspaceFile: (oldPath: string, newPath: string) => void;
  onDeleteWorkspaceFile: (path: string) => void;
  onOpenInNotepad: (file: {
    source: 'profile' | 'workspace';
    idOrPath: string;
    name: string;
    content: string;
  }) => void;
  onOpenInMediaViewer?: (node: WinFsNode) => void;
  touchMode?: boolean;
  navigateRequest?: { path: string; nonce: number } | null;
}

type DriveLocation = 'C:' | 'C:/Desktop' | 'C:/Downloads' | 'C:/Documents' | 'D:' | 'RECYCLE';

export function ThisPcApp({
  profile,
  onUpdateProfile,
  workspaceFiles,
  onCreateWorkspaceFile,
  onRenameWorkspaceFile,
  onDeleteWorkspaceFile,
  onOpenInNotepad,
  onOpenInMediaViewer,
  touchMode = true,
  navigateRequest,
}: ThisPcAppProps) {
  const [location, setLocation] = useState<DriveLocation | string>(
    navigateRequest?.path || 'C:/Desktop',
  );

  useEffect(() => {
    if (navigateRequest?.path) {
      setLocation(navigateRequest.path);
    }
  }, [navigateRequest?.path, navigateRequest?.nonce]);
  const [searchTerm, setSearchTerm] = useState('');
  const [newItemMode, setNewItemMode] = useState<'file' | 'folder' | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [fileClipboard, setFileClipboard] = useState<
    | { kind: 'profile'; node: WinFsNode }
    | { kind: 'workspace'; file: VirtualFile }
    | null
  >(null);
  const [itemMenu, setItemMenu] = useState<{
    x: number;
    y: number;
    targetKind: 'profile' | 'workspace' | 'background';
    node?: WinFsNode;
    workspaceFile?: VirtualFile;
  } | null>(null);
  const [ripple, setRipple] = useState<{ x: number; y: number; id: number } | null>(null);
  const [propsDialog, setPropsDialog] = useState<{
    name: string;
    type: string;
    location: string;
    sizeBytes: number;
    updatedAt?: number;
  } | null>(null);

  const fileUploadRef = useRef<HTMLInputElement>(null);
  const explorerPaneRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const lastTapRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });

  const isWorkspaceDrive = location === 'D:';
  const isRecycle = location === 'RECYCLE';

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const openContextAtPoint = (
    clientX: number,
    clientY: number,
    payload: Omit<NonNullable<typeof itemMenu>, 'x' | 'y'>,
  ) => {
    const rect = explorerPaneRef.current?.getBoundingClientRect();
    const relX = rect ? clientX - rect.left : 40;
    const relY = rect ? clientY - rect.top : 40;
    const clampedX = Math.max(8, Math.min(relX, Math.max(8, (rect?.width || 320) - 188)));
    const clampedY = Math.max(8, Math.min(relY, Math.max(8, (rect?.height || 320) - 240)));
    setRipple({ x: relX, y: relY, id: Date.now() });
    window.setTimeout(() => setRipple(null), 550);
    setItemMenu({ x: clampedX, y: clampedY, ...payload });
    try {
      navigator.vibrate?.(15);
    } catch {
      // ignore
    }
  };

  const startLongPress = (
    e: ReactPointerEvent<HTMLElement>,
    payload: Omit<NonNullable<typeof itemMenu>, 'x' | 'y'>,
  ) => {
    clearLongPress();
    longPressFiredRef.current = false;
    const cx = e.clientX;
    const cy = e.clientY;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      openContextAtPoint(cx, cy, payload);
    }, 500);
  };

  const handlePasteFromClipboard = () => {
    if (!fileClipboard || isRecycle) return;
    if (isWorkspaceDrive) {
      const baseName =
        fileClipboard.kind === 'workspace'
          ? fileClipboard.file.path.replace(/(\.[^.]+)?$/, '-copy$1')
          : fileClipboard.node.name;
      const content =
        fileClipboard.kind === 'workspace'
          ? fileClipboard.file.content
          : fileClipboard.node.content || '';
      onCreateWorkspaceFile(baseName, content);
      setStatusMsg(`Pasted "${baseName}" into D:`);
    } else {
      const srcName =
        fileClipboard.kind === 'profile'
          ? fileClipboard.node.name
          : fileClipboard.file.path.split('/').pop() || 'pasted.txt';
      const srcKind = fileClipboard.kind === 'profile' ? fileClipboard.node.kind : 'file';
      const srcContent =
        fileClipboard.kind === 'profile'
          ? fileClipboard.node.content
          : fileClipboard.file.content;
      const exists = profile.files.some(
        (f) => f.parentPath === location && f.name.toLowerCase() === srcName.toLowerCase(),
      );
      const finalName = exists ? srcName.replace(/(\.[^.]+)?$/, ' - Copy$1') : srcName;
      const copyNode: WinFsNode = {
        id: `copy_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: finalName,
        parentPath: location,
        kind: srcKind,
        content: srcContent,
        sizeBytes: srcContent?.length ?? 0,
        updatedAt: Date.now(),
      };
      onUpdateProfile((prev) => ({ ...prev, files: [...prev.files, copyNode] }));
      setStatusMsg(`Pasted "${finalName}"`);
    }
    setItemMenu(null);
  };

  const visibleProfileNodes = useMemo(() => {
    if (isWorkspaceDrive || isRecycle) return [];
    return profile.files
      .filter((n) => n.parentPath === location)
      .filter((n) =>
        searchTerm.trim() ? n.name.toLowerCase().includes(searchTerm.trim().toLowerCase()) : true,
      )
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [profile.files, location, searchTerm, isWorkspaceDrive, isRecycle]);

  const visibleWorkspaceFiles = useMemo(() => {
    if (!isWorkspaceDrive) return [];
    return workspaceFiles
      .filter((f) =>
        searchTerm.trim() ? f.path.toLowerCase().includes(searchTerm.trim().toLowerCase()) : true,
      )
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [workspaceFiles, searchTerm, isWorkspaceDrive]);

  const handleCreateItem = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim().replace(/^\/+|\/+$/g, '');
    if (!trimmed || !newItemMode) return;

    if (isWorkspaceDrive) {
      if (newItemMode === 'folder') {
        onCreateWorkspaceFile(`${trimmed}/index.txt`, '// Created from OmniFlow This PC\n');
      } else {
        onCreateWorkspaceFile(trimmed, '');
      }
      setStatusMsg(`Created ${trimmed} in OmniFlow Workspace (D:)`);
    } else if (!isRecycle) {
      const node: WinFsNode = {
        id: `fs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        parentPath: location,
        kind: newItemMode,
        content: newItemMode === 'file' ? '' : undefined,
        sizeBytes: 0,
        updatedAt: Date.now(),
      };
      onUpdateProfile((prev) => ({
        ...prev,
        files: [...prev.files, node],
      }));
      setStatusMsg(`Created ${newItemMode} "${trimmed}"`);
    }

    setNewItemName('');
    setNewItemMode(null);
  };

  const handleDeleteNode = (node: WinFsNode) => {
    onUpdateProfile((prev) => ({
      ...prev,
      files: prev.files.filter((f) => f.id !== node.id),
      recycleBin: [
        { ...node, deletedFrom: node.parentPath, updatedAt: Date.now() },
        ...prev.recycleBin,
      ],
    }));
    setStatusMsg(`Moved "${node.name}" to Recycle Bin`);
  };

  const handleConfirmRename = (e: FormEvent) => {
    e.preventDefault();
    const nextName = renameValue.trim();
    if (!renamingKey || !nextName) return;

    if (isWorkspaceDrive) {
      onRenameWorkspaceFile(renamingKey, nextName);
      setStatusMsg(`Renamed to ${nextName}`);
    } else {
      onUpdateProfile((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === renamingKey ? { ...f, name: nextName, updatedAt: Date.now() } : f,
        ),
      }));
      setStatusMsg(`Renamed to ${nextName}`);
    }
    setRenamingKey(null);
    setRenameValue('');
  };

  const handleUploadFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const uploaded: WinFsNode[] = [];
    for (const file of Array.from(fileList)) {
      const isText =
        file.type.startsWith('text/') ||
        file.type === 'image/svg+xml' ||
        /\.(json|js|ts|tsx|jsx|html|css|md|txt|xml|csv|py|sh|bat|svg)$/i.test(file.name);

      if (isWorkspaceDrive) {
        const content = isText
          ? await file.text()
          : `[Binary file: ${file.name} · ${(file.size / 1024).toFixed(1)} KB]`;
        onCreateWorkspaceFile(file.name, content);
      } else if (isText) {
        const content = await file.text();
        uploaded.push({
          id: `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          parentPath: isRecycle ? 'C:/Downloads' : location,
          kind: 'file',
          content,
          mimeType: file.type || undefined,
          sizeBytes: file.size,
          updatedAt: Date.now(),
        });
      } else {
        const nodeId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await saveFileBlobToIdb(profile.username, nodeId, file);
        uploaded.push({
          id: nodeId,
          name: file.name,
          parentPath: isRecycle ? 'C:/Downloads' : location,
          kind: 'file',
          hasBinaryBlob: true,
          mimeType: file.type || undefined,
          sizeBytes: file.size,
          updatedAt: Date.now(),
        });
      }
    }

    if (uploaded.length > 0) {
      onUpdateProfile((prev) => ({ ...prev, files: [...prev.files, ...uploaded] }));
    }
    setStatusMsg(`Uploaded ${fileList.length} file(s) to IndexedDB`);
    e.target.value = '';
  };

  const handleDownloadProfileNode = async (node: WinFsNode) => {
    if (node.hasBinaryBlob) {
      const blob = await loadFileBlobFromIdb(profile.username, node.id);
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = node.name;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        setStatusMsg(`Downloaded "${node.name}"`);
        return;
      }
    }
    triggerFileDownload(node.name, node.content || '');
    setStatusMsg(`Downloaded "${node.name}"`);
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    if (isWorkspaceDrive) {
      for (const f of workspaceFiles) {
        zip.file(f.path, f.content);
      }
    } else {
      const folderNodes = profile.files.filter(
        (n) => n.kind === 'file' && (n.parentPath === location || location === 'C:'),
      );
      for (const n of folderNodes) {
        const relPath =
          location === 'C:'
            ? `${n.parentPath.replace(/^C:\/?/, '') ? `${n.parentPath.replace(/^C:\/?/, '')}/` : ''}${n.name}`
            : n.name;
        if (n.hasBinaryBlob) {
          const blob = await loadFileBlobFromIdb(profile.username, n.id);
          if (blob) {
            zip.file(relPath, blob);
            continue;
          }
        }
        zip.file(relPath, n.content || '');
      }
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.username}-${isWorkspaceDrive ? 'omniflow-workspace' : 'local-disk'}.zip`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatusMsg('Exported .zip archive');
  };

  const sidebarItems: Array<{ id: DriveLocation; label: string; icon: typeof Folder }> = [
    { id: 'C:/Desktop', label: 'Desktop', icon: Folder },
    { id: 'C:/Downloads', label: 'Downloads', icon: Download },
    { id: 'C:/Documents', label: 'Documents', icon: FileText },
    { id: 'C:', label: 'Local Disk (C:)', icon: HardDrive },
    { id: 'D:', label: 'OmniFlow Workspace (D:)', icon: FileCode2 },
    { id: 'RECYCLE', label: `Recycle Bin (${profile.recycleBin.length})`, icon: Trash2 },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
      {/* Explorer Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 bg-zinc-900/80 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            setNewItemMode('file');
            setNewItemName('');
          }}
          disabled={isRecycle}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 disabled:opacity-40 whitespace-nowrap"
        >
          <FilePlus className="h-3.5 w-3.5 text-emerald-400" />
          <span>New File</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setNewItemMode('folder');
            setNewItemName('');
          }}
          disabled={isRecycle}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 disabled:opacity-40 whitespace-nowrap"
        >
          <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
          <span>New Folder</span>
        </button>
        <button
          type="button"
          onClick={() => fileUploadRef.current?.click()}
          disabled={isRecycle}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 disabled:opacity-40 whitespace-nowrap"
        >
          <Upload className="h-3.5 w-3.5 text-sky-400" />
          <span>Upload</span>
        </button>
        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          disabled={isRecycle}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40 whitespace-nowrap"
        >
          <Archive className="h-3.5 w-3.5" />
          <span>Download .ZIP</span>
        </button>
        <input
          ref={fileUploadRef}
          type="file"
          multiple
          onChange={(e) => void handleUploadFiles(e)}
          className="hidden"
        />

        <div className="relative ml-auto min-w-[140px] flex-1 sm:max-w-[200px]">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search folder..."
            className="min-h-[34px] w-full rounded-lg border border-zinc-800 bg-zinc-950 pr-2.5 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Path Breadcrumb + Inline Create Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950 px-3 py-1.5 text-xs">
        <span className="truncate font-mono text-zinc-300">
          {isWorkspaceDrive
            ? 'This PC > OmniFlow Workspace (D:)'
            : isRecycle
              ? 'This PC > Recycle Bin'
              : `This PC > ${location}`}
        </span>
        {statusMsg ? (
          <span className="truncate text-[11px] text-emerald-400">{statusMsg}</span>
        ) : (
          <span className="hidden truncate text-[11px] text-zinc-500 sm:inline">
            {touchMode
              ? 'Tap to open · Hold 0.5s for menu'
              : 'Double-click to open · Right-click for menu'}
          </span>
        )}
      </div>

      {newItemMode && (
        <form
          onSubmit={handleCreateItem}
          className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-2"
        >
          <input
            type="text"
            autoFocus
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder={newItemMode === 'folder' ? 'Folder name...' : 'File name (e.g. notes.txt)...'}
            className="min-h-[34px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[34px] rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setNewItemMode(null)}
            className="min-h-[34px] rounded-lg border border-zinc-700 px-2.5 text-xs text-zinc-400"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Split: Sidebar Drives + File List */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-900/40 p-2 sm:w-48 sm:flex-col sm:border-r sm:border-b-0">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = location === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLocation(item.id)}
                className={`flex min-h-[36px] shrink-0 items-center gap-2 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        <div
          ref={explorerPaneRef}
          onClick={() => setItemMenu(null)}
          onContextMenu={(e) => {
            if (isRecycle) return;
            e.preventDefault();
            openContextAtPoint(e.clientX, e.clientY, { targetKind: 'background' });
          }}
          className="relative min-h-0 flex-1 overflow-y-auto p-3"
        >
          {isRecycle ? (
            <RecycleBinApp profile={profile} onUpdateProfile={onUpdateProfile} compact />
          ) : isWorkspaceDrive ? (
            <div className="space-y-1.5">
              {visibleWorkspaceFiles.length === 0 && (
                <p className="py-8 text-center text-xs text-zinc-500">
                  No workspace files matched. Create a new file above.
                </p>
              )}
              {visibleWorkspaceFiles.map((file) => {
                const isSelected = selectedKey === file.path;
                return (
                  <div
                    key={file.path}
                    onPointerDown={(e) =>
                      startLongPress(e, { targetKind: 'workspace', workspaceFile: file })
                    }
                    onPointerUp={clearLongPress}
                    onPointerMove={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openContextAtPoint(e.clientX, e.clientY, {
                        targetKind: 'workspace',
                        workspaceFile: file,
                      });
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                      isSelected
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-zinc-800/80 bg-zinc-900/45 hover:border-zinc-700'
                    }`}
                  >
                    {renamingKey === file.path ? (
                      <form onSubmit={handleConfirmRename} className="flex flex-1 items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="min-h-[30px] flex-1 rounded-md border border-emerald-500 bg-zinc-950 px-2 text-xs text-zinc-100 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-zinc-950"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingKey(null)}
                          className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (longPressFiredRef.current) {
                              longPressFiredRef.current = false;
                              return;
                            }
                            setSelectedKey(file.path);
                            if (touchMode) {
                              onOpenInNotepad({
                                source: 'workspace',
                                idOrPath: file.path,
                                name: file.path,
                                content: file.content,
                              });
                              return;
                            }
                            const now = performance.now();
                            const isDouble =
                              lastTapRef.current.key === file.path &&
                              now - lastTapRef.current.time < 420;
                            lastTapRef.current = { key: file.path, time: now };
                            if (isDouble) {
                              onOpenInNotepad({
                                source: 'workspace',
                                idOrPath: file.path,
                                name: file.path,
                                content: file.content,
                              });
                            }
                          }}
                          className="flex min-h-[38px] min-w-0 flex-1 touch-manipulation items-center gap-2.5 text-left"
                        >
                          <FileCode2 className="h-4 w-4 shrink-0 text-emerald-400" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-zinc-100">
                              {file.path}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-500 tabular-nums">
                              {file.language} · {file.content.length} bytes
                            </div>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenInNotepad({
                                source: 'workspace',
                                idOrPath: file.path,
                                name: file.path,
                                content: file.content,
                              })
                            }
                            title="Open in Notepad"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-400 hover:bg-zinc-800"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerFileDownload(
                                file.path.split('/').pop() || 'file.txt',
                                file.content,
                              )
                            }
                            title="Download file"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingKey(file.path);
                              setRenameValue(file.path);
                            }}
                            title="Rename"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteWorkspaceFile(file.path)}
                            title="Delete"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-950/60 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {location !== 'C:' && (
                <button
                  type="button"
                  onClick={() => {
                    const parts = location.split('/');
                    parts.pop();
                    setLocation(parts.join('/') || 'C:');
                  }}
                  className="mb-1 inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Up one folder</span>
                </button>
              )}

              {visibleProfileNodes.length === 0 && (
                <p className="py-8 text-center text-xs text-zinc-500">
                  This folder is empty. Create a file, folder, or long-press here to paste.
                </p>
              )}

              {visibleProfileNodes.map((node) => {
                const isSelected = selectedKey === node.id;
                const openProfileNode = () => {
                  if (node.kind === 'folder') {
                    setLocation(`${node.parentPath}/${node.name}`);
                  } else if (isMediaOrPdfFile(node.name, node.mimeType) && onOpenInMediaViewer) {
                    onOpenInMediaViewer(node);
                  } else {
                    onOpenInNotepad({
                      source: 'profile',
                      idOrPath: node.id,
                      name: node.name,
                      content: node.content || '',
                    });
                  }
                };

                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => startLongPress(e, { targetKind: 'profile', node })}
                    onPointerUp={clearLongPress}
                    onPointerMove={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openContextAtPoint(e.clientX, e.clientY, { targetKind: 'profile', node });
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                      isSelected
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-zinc-800/80 bg-zinc-900/45 hover:border-zinc-700'
                    }`}
                  >
                    {renamingKey === node.id ? (
                      <form onSubmit={handleConfirmRename} className="flex flex-1 items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="min-h-[30px] flex-1 rounded-md border border-emerald-500 bg-zinc-950 px-2 text-xs text-zinc-100 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-zinc-950"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingKey(null)}
                          className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (longPressFiredRef.current) {
                              longPressFiredRef.current = false;
                              return;
                            }
                            setSelectedKey(node.id);
                            if (touchMode) {
                              openProfileNode();
                              return;
                            }
                            const now = performance.now();
                            const isDouble =
                              lastTapRef.current.key === node.id &&
                              now - lastTapRef.current.time < 420;
                            lastTapRef.current = { key: node.id, time: now };
                            if (isDouble) {
                              openProfileNode();
                            }
                          }}
                          className="flex min-h-[38px] min-w-0 flex-1 touch-manipulation items-center gap-2.5 text-left"
                        >
                          {node.kind === 'folder' ? (
                            <Folder className="h-4 w-4 shrink-0 text-amber-400" />
                          ) : (
                            <FileText className="h-4 w-4 shrink-0 text-sky-400" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-zinc-100">
                              {node.name}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-500 tabular-nums">
                              {node.kind === 'folder'
                                ? touchMode
                                  ? 'Folder · Tap to open'
                                  : 'Folder · Double-click to open'
                                : `${(node.content?.length ?? node.sizeBytes ?? 0).toLocaleString()} bytes`}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={openProfileNode}
                            title="Open"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-400 hover:bg-zinc-800"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                          {node.kind === 'file' && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadProfileNode(node)}
                              title="Download"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingKey(node.id);
                              setRenameValue(node.name);
                            }}
                            title="Rename"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNode(node)}
                            title="Move to Recycle Bin"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-950/60 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Long-Press Visual Ripple Ring */}
          {ripple && (
            <span
              key={ripple.id}
              style={{ left: `${ripple.x - 22}px`, top: `${ripple.y - 22}px` }}
              className="pointer-events-none absolute z-40 h-11 w-11 animate-ping rounded-full border-2 border-emerald-400 bg-emerald-400/20"
            />
          )}

          {/* Authentic Windows Long-Press / Right-Click Context Menu */}
          {itemMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ left: `${itemMenu.x}px`, top: `${itemMenu.y}px` }}
              className="absolute z-50 w-46 rounded-xl border border-zinc-700/90 bg-zinc-950/95 p-1.5 text-xs shadow-2xl backdrop-blur-xl"
            >
              {(itemMenu.node || itemMenu.workspaceFile) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (itemMenu.node) {
                        if (itemMenu.node.kind === 'folder') {
                          setLocation(`${itemMenu.node.parentPath}/${itemMenu.node.name}`);
                        } else if (
                          isMediaOrPdfFile(itemMenu.node.name, itemMenu.node.mimeType) &&
                          onOpenInMediaViewer
                        ) {
                          onOpenInMediaViewer(itemMenu.node);
                        } else {
                          onOpenInNotepad({
                            source: 'profile',
                            idOrPath: itemMenu.node.id,
                            name: itemMenu.node.name,
                            content: itemMenu.node.content || '',
                          });
                        }
                      } else if (itemMenu.workspaceFile) {
                        onOpenInNotepad({
                          source: 'workspace',
                          idOrPath: itemMenu.workspaceFile.path,
                          name: itemMenu.workspaceFile.path,
                          content: itemMenu.workspaceFile.content,
                        });
                      }
                      setItemMenu(null);
                    }}
                    className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left font-medium text-zinc-100 hover:bg-zinc-800"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Open</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (itemMenu.node) {
                        setFileClipboard({ kind: 'profile', node: itemMenu.node });
                        setStatusMsg(`Copied "${itemMenu.node.name}"`);
                      } else if (itemMenu.workspaceFile) {
                        setFileClipboard({ kind: 'workspace', file: itemMenu.workspaceFile });
                        setStatusMsg(`Copied "${itemMenu.workspaceFile.path}"`);
                      }
                      setItemMenu(null);
                    }}
                    className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-zinc-200 hover:bg-zinc-800"
                  >
                    <Copy className="h-3.5 w-3.5 text-sky-400" />
                    <span>Copy</span>
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={!fileClipboard}
                onClick={handlePasteFromClipboard}
                className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
              >
                <Clipboard className="h-3.5 w-3.5 text-emerald-400" />
                <span>Paste</span>
              </button>

              {(itemMenu.node || itemMenu.workspaceFile) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (itemMenu.node) {
                        setRenamingKey(itemMenu.node.id);
                        setRenameValue(itemMenu.node.name);
                      } else if (itemMenu.workspaceFile) {
                        setRenamingKey(itemMenu.workspaceFile.path);
                        setRenameValue(itemMenu.workspaceFile.path);
                      }
                      setItemMenu(null);
                    }}
                    className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-zinc-200 hover:bg-zinc-800"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-amber-300" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (itemMenu.node) handleDeleteNode(itemMenu.node);
                      else if (itemMenu.workspaceFile) onDeleteWorkspaceFile(itemMenu.workspaceFile.path);
                      setItemMenu(null);
                    }}
                    className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-rose-300 hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </>
              )}

              <div className="my-1 border-t border-zinc-800" />

              <button
                type="button"
                onClick={() => {
                  setNewItemMode('folder');
                  setNewItemName('');
                  setItemMenu(null);
                }}
                className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-zinc-200 hover:bg-zinc-800"
              >
                <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
                <span>New Folder</span>
              </button>

              {(itemMenu.node || itemMenu.workspaceFile) && (
                <button
                  type="button"
                  onClick={() => {
                    if (itemMenu.node) {
                      setPropsDialog({
                        name: itemMenu.node.name,
                        type: itemMenu.node.kind === 'folder' ? 'File Folder' : 'Text / Local File',
                        location: itemMenu.node.parentPath,
                        sizeBytes: itemMenu.node.content?.length ?? itemMenu.node.sizeBytes ?? 0,
                        updatedAt: itemMenu.node.updatedAt,
                      });
                    } else if (itemMenu.workspaceFile) {
                      setPropsDialog({
                        name: itemMenu.workspaceFile.path,
                        type: `OmniFlow ${itemMenu.workspaceFile.language} file`,
                        location: 'D:/OmniFlowWorkspace',
                        sizeBytes: itemMenu.workspaceFile.content.length,
                      });
                    }
                    setItemMenu(null);
                  }}
                  className="flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-left text-zinc-200 hover:bg-zinc-800"
                >
                  <Info className="h-3.5 w-3.5 text-zinc-400" />
                  <span>Properties</span>
                </button>
              )}
            </div>
          )}

          {/* File/Folder Properties Dialog */}
          {propsDialog && (
            <div
              onClick={() => setPropsDialog(null)}
              className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xs rounded-2xl border border-zinc-700 bg-zinc-950 p-4 text-xs shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <span className="font-semibold text-zinc-100">Properties</span>
                  <button
                    type="button"
                    onClick={() => setPropsDialog(null)}
                    className="rounded p-1 text-zinc-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <dl className="mt-3 space-y-2 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-zinc-500">Name</dt>
                    <dd className="truncate font-mono text-zinc-100">{propsDialog.name}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-zinc-500">Type</dt>
                    <dd className="text-zinc-200">{propsDialog.type}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-zinc-500">Location</dt>
                    <dd className="truncate font-mono text-zinc-200">{propsDialog.location}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-zinc-500">Size</dt>
                    <dd className="font-mono text-zinc-200 tabular-nums">
                      {propsDialog.sizeBytes.toLocaleString()} bytes
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-zinc-500">Owner Profile</dt>
                    <dd className="font-mono text-emerald-300">{profile.username}</dd>
                  </div>
                  {propsDialog.updatedAt && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-500">Modified</dt>
                      <dd className="text-zinc-300">
                        {new Date(propsDialog.updatedAt).toLocaleString()}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. DESKTOP CHROME (RE-EXPORTED FROM ChromeBrowserApp.tsx)                  */
/* -------------------------------------------------------------------------- */
export { ChromeBrowserApp } from './ChromeBrowserApp';
export type { ChromeBrowserHandle } from './ChromeBrowserApp';

/* -------------------------------------------------------------------------- */
/* 3. BROWSER-NATIVE TERMINAL (LINUX SHELL / JAVASCRIPT / PYTHON WASM)        */
/* -------------------------------------------------------------------------- */
type TerminalShellMode = 'linux' | 'python' | 'js';

interface PyodideRuntime {
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout?: (opts: { batched: (msg: string) => void }) => void;
  setStderr?: (opts: { batched: (msg: string) => void }) => void;
}

let cachedPyodidePromise: Promise<PyodideRuntime> | null = null;

async function loadPyodideWasm(): Promise<PyodideRuntime> {
  if (cachedPyodidePromise) return cachedPyodidePromise;
  const win = window as unknown as {
    loadPyodide?: (opts?: Record<string, unknown>) => Promise<PyodideRuntime>;
  };

  cachedPyodidePromise = new Promise<PyodideRuntime>((resolve, reject) => {
    const boot = async () => {
      try {
        if (!win.loadPyodide) {
          reject(new Error('Pyodide loader unavailable'));
          return;
        }
        const py = await win.loadPyodide({
          indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
        });
        resolve(py);
      } catch (err) {
        cachedPyodidePromise = null;
        reject(err);
      }
    };

    if (win.loadPyodide) {
      void boot();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
    script.async = true;
    script.onload = () => void boot();
    script.onerror = () => {
      cachedPyodidePromise = null;
      script.remove();
      reject(new Error('Could not reach Pyodide WASM CDN — offline built-in Python remains active.'));
    };
    document.head.appendChild(script);
  });

  return cachedPyodidePromise;
}

/**
 * Lightweight zero-dependency, zero-latency offline Python 3 interpreter
 * for everyday scripts (variables, f-strings, print, arithmetic, for/range,
 * while, if/elif/else, lists, dicts, len/sum/min/max/sorted).
 */
function runBuiltInPython(source: string): string[] {
  const output: string[] = [];
  const env: Record<string, unknown> = {
    True: true,
    False: false,
    None: null,
  };

  const evalExpr = (raw: string): unknown => {
    const expr = raw.trim();
    if (!expr) return undefined;

    // Handle Python f-strings: f"hello {x}" or f'hello {x}'
    const fStrMatch = expr.match(/^f(["'])([\s\S]*)\1$/);
    if (fStrMatch) {
      return fStrMatch[2].replace(/\{([^}]+)\}/g, (_, inner: string) => {
        const val = evalExpr(inner);
        return val === null || val === undefined ? 'None' : String(val);
      });
    }

    // Translate safe Python operators/helpers to JS equivalents
    const jsExpr = expr
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\s+/g, '!')
      .replace(/(\w+|\))\s*\*\*\s*(\w+|\()/g, 'Math.pow($1,$2)')
      .replace(/(\w+|\))\s*\/\/\s*(\w+|\()/g, 'Math.floor($1/$2)');

    const helpers = {
      len: (x: unknown) =>
        typeof x === 'string' || Array.isArray(x)
          ? x.length
          : x && typeof x === 'object'
            ? Object.keys(x as Record<string, unknown>).length
            : 0,
      sum: (arr: number[]) => (Array.isArray(arr) ? arr.reduce((a, b) => a + Number(b), 0) : 0),
      min: (...args: unknown[]) =>
        args.length === 1 && Array.isArray(args[0])
          ? Math.min(...(args[0] as number[]))
          : Math.min(...(args as number[])),
      max: (...args: unknown[]) =>
        args.length === 1 && Array.isArray(args[0])
          ? Math.max(...(args[0] as number[]))
          : Math.max(...(args as number[])),
      abs: Math.abs,
      round: (n: number, d = 0) => Number(n.toFixed(d)),
      int: (x: unknown) => parseInt(String(x), 10),
      float: (x: unknown) => parseFloat(String(x)),
      str: (x: unknown) => (x === null || x === undefined ? 'None' : String(x)),
      sorted: (arr: unknown[]) => (Array.isArray(arr) ? [...arr].sort((a, b) => (Number(a) - Number(b))) : []),
      range: (a: number, b?: number, step = 1) => {
        const start = b === undefined ? 0 : a;
        const stop = b === undefined ? a : b;
        const res: number[] = [];
        for (let v = start; step > 0 ? v < stop : v > stop; v += step) {
          res.push(v);
          if (res.length > 10_000) break;
        }
        return res;
      },
      math: Math,
    };

    const keys = [...Object.keys(helpers), ...Object.keys(env)];
    const vals = [...Object.values(helpers), ...Object.values(env)];
    // eslint-disable-next-line no-new-func
    const fn = new Function(...keys, `"use strict"; return (${jsExpr});`);
    return fn(...vals);
  };

  const splitArgs = (argStr: string): string[] => {
    const args: string[] = [];
    let current = '';
    let depth = 0;
    let quote: string | null = null;
    for (let i = 0; i < argStr.length; i++) {
      const ch = argStr[i];
      if (quote) {
        current += ch;
        if (ch === quote && argStr[i - 1] !== '\\') quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
      } else if (ch === '(' || ch === '[' || ch === '{') {
        depth++;
        current += ch;
      } else if (ch === ')' || ch === ']' || ch === '}') {
        depth = Math.max(0, depth - 1);
        current += ch;
      } else if (ch === ',' && depth === 0) {
        args.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) args.push(current.trim());
    return args;
  };

  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  let stepBudget = 0;

  const execBlock = (lines: Array<{ indent: number; text: string }>) => {
    let i = 0;
    while (i < lines.length) {
      if (++stepBudget > 5000) {
        output.push('RuntimeError: Execution step limit reached.');
        return;
      }
      const line = lines[i];
      const text = line.text;

      // Ignore imports for math/json gracefully
      if (/^(?:import|from)\s+/.test(text)) {
        i++;
        continue;
      }

      // Collect indented child block helper
      const collectChildren = (startIdx: number, parentIndent: number) => {
        const block: Array<{ indent: number; text: string }> = [];
        let j = startIdx;
        while (j < lines.length && lines[j].indent > parentIndent) {
          block.push(lines[j]);
          j++;
        }
        return { block, nextIdx: j };
      };

      // for x in <iterable>:
      const forMatch = text.match(/^for\s+([a-zA-Z_]\w*)\s+in\s+(.+):$/);
      if (forMatch) {
        const varName = forMatch[1];
        const iterable = evalExpr(forMatch[2]);
        const { block, nextIdx } = collectChildren(i + 1, line.indent);
        if (Array.isArray(iterable) || typeof iterable === 'string') {
          for (const item of iterable) {
            env[varName] = item;
            execBlock(block);
          }
        }
        i = nextIdx;
        continue;
      }

      // while <cond>:
      const whileMatch = text.match(/^while\s+(.+):$/);
      if (whileMatch) {
        const { block, nextIdx } = collectChildren(i + 1, line.indent);
        let guard = 0;
        while (Boolean(evalExpr(whileMatch[1])) && guard < 1000) {
          execBlock(block);
          guard++;
        }
        i = nextIdx;
        continue;
      }

      // if / elif / else
      const ifMatch = text.match(/^if\s+(.+):$/);
      if (ifMatch) {
        let matched = Boolean(evalExpr(ifMatch[1]));
        const first = collectChildren(i + 1, line.indent);
        if (matched) execBlock(first.block);
        let cursor = first.nextIdx;
        while (cursor < lines.length && lines[cursor].indent === line.indent) {
          const elifMatch = lines[cursor].text.match(/^elif\s+(.+):$/);
          const elseMatch = lines[cursor].text.match(/^else\s*:$/);
          if (elifMatch) {
            const sub = collectChildren(cursor + 1, line.indent);
            if (!matched && Boolean(evalExpr(elifMatch[1]))) {
              matched = true;
              execBlock(sub.block);
            }
            cursor = sub.nextIdx;
          } else if (elseMatch) {
            const sub = collectChildren(cursor + 1, line.indent);
            if (!matched) {
              matched = true;
              execBlock(sub.block);
            }
            cursor = sub.nextIdx;
            break;
          } else {
            break;
          }
        }
        i = cursor;
        continue;
      }

      // print(...)
      const printMatch = text.match(/^print\s*\(([\s\S]*)\)$/);
      if (printMatch) {
        const argParts = splitArgs(printMatch[1]);
        const rendered = argParts
          .map((a) => {
            const val = evalExpr(a);
            if (val === null || val === undefined) return 'None';
            if (typeof val === 'object') return JSON.stringify(val);
            return String(val);
          })
          .join(' ');
        output.push(rendered);
        i++;
        continue;
      }

      // Augmented assignment (+=, -=, *=, /=)
      const augMatch = text.match(/^([a-zA-Z_]\w*)\s*(\+=|-=|\*=|\/=)\s*(.+)$/);
      if (augMatch) {
        const [, varName, op, rhs] = augMatch;
        const curr = Number(env[varName] ?? 0);
        const val = Number(evalExpr(rhs));
        if (op === '+=') env[varName] = curr + val;
        else if (op === '-=') env[varName] = curr - val;
        else if (op === '*=') env[varName] = curr * val;
        else if (op === '/=') env[varName] = curr / val;
        i++;
        continue;
      }

      // Assignment: x = expr
      const assignMatch = text.match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/);
      if (assignMatch && !text.includes('==')) {
        env[assignMatch[1]] = evalExpr(assignMatch[2]);
        i++;
        continue;
      }

      // Bare expression (REPL style)
      const val = evalExpr(text);
      if (val !== undefined && rawLines.length <= 2) {
        output.push(typeof val === 'object' ? JSON.stringify(val) : String(val));
      }
      i++;
    }
  };

  const parsed = rawLines
    .map((raw) => {
      const stripped = raw.replace(/#.*$/, '');
      const indent = raw.match(/^\s*/)?.[0].length ?? 0;
      return { indent, text: stripped.trim() };
    })
    .filter((l) => l.text.length > 0);

  try {
    execBlock(parsed);
  } catch (err) {
    output.push(`PythonError: ${err instanceof Error ? err.message : String(err)}`);
  }

  return output;
}

export function PowerShellApp({
  profile,
  onUpdateProfile,
  workspaceFiles,
  onCreateWorkspaceFile,
  injectedText,
  onClearInjectedText,
  onCloseSelf,
  onOpenX86Runner,
  runScriptRequest,
}: {
  profile: WindowsProfileData;
  onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
  workspaceFiles: VirtualFile[];
  onCreateWorkspaceFile: (path: string, content?: string) => void;
  injectedText?: string;
  onClearInjectedText?: () => void;
  onCloseSelf: () => void;
  onOpenX86Runner?: () => void;
  runScriptRequest?: { fileName: string; content: string; nonce: number } | null;
}) {
  const [shellMode, setShellMode] = useState<TerminalShellMode>('linux');
  const [cwd, setCwd] = useState<string>('C:/Desktop');
  const [input, setInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [pyodideState, setPyodideState] = useState<'idle' | 'loading' | 'ready'>('idle');
  const pyodideRef = useRef<PyodideRuntime | null>(null);
  const [lines, setLines] = useState<string[]>([
    `OmniFlow Browser-Native Terminal · Linux Shell · JavaScript · Python`,
    `Mounted Drives: C: (IndexedDB Persistent) · D: (OmniFlow Workspace)`,
    `Try: "ls", "python hello.py", "node demo.js", "tree", or "help".`,
    '',
  ]);
  const endRef = useRef<HTMLDivElement>(null);
  const lastRunNonceRef = useRef<number>(0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  useEffect(() => {
    if (injectedText) {
      setInput((prev) => prev + injectedText);
      onClearInjectedText?.();
    }
  }, [injectedText, onClearInjectedText]);

  const readVirtualFile = useCallback(
    (fileName: string): string | null => {
      const clean = fileName.replace(/\\/g, '/').replace(/^\.\//, '');
      if (cwd === 'D:' || clean.toUpperCase().startsWith('D:/')) {
        const rel = clean.replace(/^D:\/?/i, '');
        const match = workspaceFiles.find((f) => f.path.toLowerCase() === rel.toLowerCase());
        return match ? match.content : null;
      }
      const fullPath = clean.toUpperCase().startsWith('C:/') ? clean : `${cwd}/${clean}`;
      const lastSlash = fullPath.lastIndexOf('/');
      const dir = fullPath.slice(0, lastSlash);
      const base = fullPath.slice(lastSlash + 1);
      const match = profile.files.find(
        (f) =>
          f.kind === 'file' &&
          f.parentPath.toLowerCase() === dir.toLowerCase() &&
          f.name.toLowerCase() === base.toLowerCase(),
      );
      return match ? match.content || '' : null;
    },
    [cwd, profile.files, workspaceFiles],
  );

  const writeVirtualFile = useCallback(
    (fileName: string, content: string) => {
      const clean = fileName.replace(/\\/g, '/').replace(/^\.\//, '');
      if (cwd === 'D:' || clean.toUpperCase().startsWith('D:/')) {
        const rel = clean.replace(/^D:\/?/i, '');
        onCreateWorkspaceFile(rel, content);
        return;
      }
      const targetDir = clean.toUpperCase().startsWith('C:/')
        ? clean.slice(0, clean.lastIndexOf('/'))
        : cwd;
      const base = clean.includes('/') ? clean.slice(clean.lastIndexOf('/') + 1) : clean;
      onUpdateProfile((prev) => {
        const exists = prev.files.some(
          (f) =>
            f.parentPath.toLowerCase() === targetDir.toLowerCase() &&
            f.name.toLowerCase() === base.toLowerCase(),
        );
        if (exists) {
          return {
            ...prev,
            files: prev.files.map((f) =>
              f.parentPath.toLowerCase() === targetDir.toLowerCase() &&
              f.name.toLowerCase() === base.toLowerCase()
                ? { ...f, content, sizeBytes: content.length, updatedAt: Date.now() }
                : f,
            ),
          };
        }
        return {
          ...prev,
          files: [
            ...prev.files,
            {
              id: `fs_term_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              name: base,
              parentPath: targetDir,
              kind: 'file',
              content,
              sizeBytes: content.length,
              updatedAt: Date.now(),
            },
          ],
        };
      });
    },
    [cwd, onCreateWorkspaceFile, onUpdateProfile],
  );

  const executeJsCode = useCallback(
    (code: string): string[] => {
      const out: string[] = [];
      const fmt = (v: unknown) => {
        if (typeof v === 'string') return v;
        try {
          return JSON.stringify(v, null, 2);
        } catch {
          return String(v);
        }
      };
      const virtualConsole = {
        log: (...args: unknown[]) => out.push(args.map(fmt).join(' ')),
        info: (...args: unknown[]) => out.push(args.map(fmt).join(' ')),
        warn: (...args: unknown[]) => out.push(`[warn] ${args.map(fmt).join(' ')}`),
        error: (...args: unknown[]) => out.push(`[error] ${args.map(fmt).join(' ')}`),
        table: (data: unknown) => out.push(fmt(data)),
      };
      const virtualFs = {
        readFileSync: (p: string) => {
          const text = readVirtualFile(p);
          if (text === null) throw new Error(`ENOENT: no such file '${p}'`);
          return text;
        },
        writeFileSync: (p: string, data: string) => {
          writeVirtualFile(p, String(data));
        },
        readdirSync: (dirPath?: string) => {
          const target = (dirPath || cwd).replace(/\\/g, '/').replace(/\/+$/, '');
          if (target.toUpperCase() === 'D:') {
            return workspaceFiles.map((f) => f.path);
          }
          return profile.files
            .filter((n) => n.parentPath.toLowerCase() === target.toLowerCase())
            .map((n) => n.name);
        },
      };

      try {
        // eslint-disable-next-line no-new-func
        const runner = new Function('console', 'fs', `"use strict";\n${code}`);
        const ret = runner(virtualConsole, virtualFs);
        if (ret !== undefined && out.length === 0) {
          out.push(fmt(ret));
        }
      } catch (err) {
        // If single expression failed as statement, try evaluating as expression
        try {
          // eslint-disable-next-line no-new-func
          const exprRunner = new Function('console', 'fs', `"use strict"; return (${code});`);
          const val = exprRunner(virtualConsole, virtualFs);
          if (val !== undefined) out.push(fmt(val));
        } catch {
          out.push(`JS Error: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return out.length > 0 ? out : ['(completed with no output)'];
    },
    [cwd, profile.files, readVirtualFile, workspaceFiles, writeVirtualFile],
  );

  const executePythonCode = useCallback(async (code: string): Promise<string[]> => {
    if (pyodideRef.current) {
      const captured: string[] = [];
      try {
        pyodideRef.current.setStdout?.({ batched: (msg) => captured.push(msg) });
        pyodideRef.current.setStderr?.({ batched: (msg) => captured.push(`[stderr] ${msg}`) });
        const result = await pyodideRef.current.runPythonAsync(code);
        if (result !== undefined && result !== null && captured.length === 0) {
          captured.push(String(result));
        }
        return captured.length > 0 ? captured : ['(completed with no output)'];
      } catch (err) {
        return [...captured, `Pyodide Error: ${err instanceof Error ? err.message : String(err)}`];
      }
    }
    const builtInOut = runBuiltInPython(code);
    return builtInOut.length > 0 ? builtInOut : ['(completed with no output)'];
  }, []);

  const handleLoadPyodide = async () => {
    if (pyodideState !== 'idle') return;
    setPyodideState('loading');
    setLines((prev) => [
      ...prev,
      '[WASM] Downloading Pyodide CPython 3.11 WebAssembly runtime...',
    ]);
    try {
      const py = await loadPyodideWasm();
      pyodideRef.current = py;
      setPyodideState('ready');
      setLines((prev) => [
        ...prev,
        '[WASM] Full WebAssembly Python 3.11 (Pyodide) is ready!',
      ]);
    } catch (err) {
      setPyodideState('idle');
      setLines((prev) => [
        ...prev,
        `[WASM] ${err instanceof Error ? err.message : 'Pyodide unavailable; offline Python remains ready.'}`,
      ]);
    }
  };

  // Support "Run in Terminal" button from Code/Text Editor
  useEffect(() => {
    if (!runScriptRequest || runScriptRequest.nonce === lastRunNonceRef.current) return;
    lastRunNonceRef.current = runScriptRequest.nonce;
    const isPy = runScriptRequest.fileName.toLowerCase().endsWith('.py');
    const header = isPy
      ? `$ python ${runScriptRequest.fileName}`
      : `$ node ${runScriptRequest.fileName}`;
    if (isPy) {
      void executePythonCode(runScriptRequest.content).then((res) => {
        setLines((prev) => [...prev.slice(-160), header, ...res]);
      });
    } else {
      const res = executeJsCode(runScriptRequest.content);
      setLines((prev) => [...prev.slice(-160), header, ...res]);
    }
  }, [runScriptRequest, executeJsCode, executePythonCode]);

  const promptLabel =
    shellMode === 'python'
      ? 'py>>>'
      : shellMode === 'js'
        ? 'js>'
        : `${profile.username.toLowerCase()}@omniflow:${cwd === 'C:/Desktop' ? '~/Desktop' : cwd}$`;

  const runCommand = async (rawCmd: string) => {
    const trimmed = rawCmd.trim();
    const promptPrefix = `${promptLabel} ${trimmed}`;
    if (!trimmed) {
      setLines((prev) => [...prev, promptPrefix]);
      return;
    }

    setCmdHistory((prev) => [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 40));
    setHistoryIdx(-1);

    if (trimmed === 'clear' || trimmed === 'cls') {
      setLines([]);
      return;
    }
    if (trimmed === 'exit') {
      if (shellMode !== 'linux') {
        setShellMode('linux');
        setLines((prev) => [...prev, promptPrefix, 'Returned to Linux shell.']);
      } else {
        onCloseSelf();
      }
      return;
    }

    // Direct Python REPL mode
    if (shellMode === 'python') {
      const out = await executePythonCode(trimmed);
      setLines((prev) => [...prev.slice(-160), promptPrefix, ...out]);
      return;
    }

    // Direct JavaScript REPL mode
    if (shellMode === 'js') {
      const out = executeJsCode(trimmed);
      setLines((prev) => [...prev.slice(-160), promptPrefix, ...out]);
      return;
    }

    const parts = trimmed.match(/(?:[^\s"]+|"[^"]*"|'[^']*')+/g) || [];
    const cmd = (parts[0] || '').toLowerCase();
    const args = parts.slice(1).map((a) => a.replace(/^["']|["']$/g, ''));

    const out: string[] = [];

    if (cmd === 'help') {
      out.push(
        'OmniFlow Browser-Native Terminal Commands:',
        '  ls / dir          List files & folders in current directory',
        '  cd <dir>          Change folder (cd C:, cd Desktop, cd Documents, cd D:, cd ..)',
        '  pwd / tree        Show current path or full C: directory tree',
        '  mkdir <name>      Create a folder   |  touch <file>   Create an empty file',
        '  cat / type <file> Print file contents  |  rm <file>   Move file to Recycle Bin',
        '  grep <q> <file>   Search matching lines inside a file',
        '  echo <t> > <f>    Write text directly into a persistent file',
        '  python <file.py>  Run Python file (or python -c "print(2+2)")',
        '  node <file.js>    Run JavaScript file (or js "Math.sqrt(144)")',
        '  uname -a / whoami Show Browser OS info & active user',
        '  clear / exit      Clear screen or close terminal',
      );
    } else if (cmd === 'uname') {
      out.push(
        'Linux omniflow-browser 6.8.0-wasm #1 SMP Browser-Native x86_64 IndexedDB-FS GNU/Linux',
      );
    } else if (cmd === 'whoami') {
      out.push(`${profile.username} (Local Browser OS · Zero-Server)`);
    } else if (cmd === 'pwd') {
      out.push(cwd);
    } else if (cmd === 'date') {
      out.push(new Date().toString());
    } else if (cmd === 'python' || cmd === 'python3') {
      if (args.length === 0) {
        setShellMode('python');
        out.push(
          `Entered Python 3 interactive mode (${pyodideState === 'ready' ? 'Pyodide WASM' : 'Instant Built-in Engine'}). Type "exit" to return to Linux shell.`,
        );
      } else if (args[0] === '-c') {
        const inlineCode = trimmed.replace(/^python3?\s+-c\s+/i, '').replace(/^["']|["']$/g, '');
        const pyOut = await executePythonCode(inlineCode);
        out.push(...pyOut);
      } else {
        const script = readVirtualFile(args[0]);
        if (script === null) {
          out.push(`python3: can't open file '${args[0]}': No such file`);
        } else {
          const pyOut = await executePythonCode(script);
          out.push(...pyOut);
        }
      }
    } else if (cmd === 'node' || cmd === 'js') {
      if (args.length === 0) {
        setShellMode('js');
        out.push('Entered JavaScript REPL mode (with fs API). Type "exit" to return to Linux shell.');
      } else if (cmd === 'js' || args[0] === '-e') {
        const inlineCode =
          cmd === 'js'
            ? trimmed.slice(2).trim().replace(/^["']|["']$/g, '')
            : trimmed.replace(/^node\s+-e\s+/i, '').replace(/^["']|["']$/g, '');
        out.push(...executeJsCode(inlineCode));
      } else {
        const script = readVirtualFile(args[0]);
        if (script === null) {
          out.push(`node: cannot find module '${args[0]}'`);
        } else {
          out.push(...executeJsCode(script));
        }
      }
    } else if (cmd === 'dir' || cmd === 'ls') {
      if (cwd === 'D:') {
        out.push('Directory: D:/OmniFlowWorkspace');
        workspaceFiles.forEach((f) => {
          out.push(`  -rw-r--r--  ${String(f.content.length).padStart(7, ' ')}  ${f.path}`);
        });
      } else {
        out.push(`Directory: ${cwd}`);
        const nodes = profile.files.filter((n) => n.parentPath === cwd);
        if (nodes.length === 0) {
          out.push('  (empty)');
        } else {
          nodes.forEach((n) => {
            const mode = n.kind === 'folder' ? 'drwxr-xr-x' : '-rw-r--r--';
            const size = n.kind === 'folder' ? '<DIR>' : String(n.sizeBytes ?? n.content?.length ?? 0);
            out.push(`  ${mode}  ${size.padStart(7, ' ')}  ${n.name}`);
          });
        }
      }
    } else if (cmd === 'tree') {
      out.push('C:/');
      const dirs = ['C:/Desktop', 'C:/Documents', 'C:/Downloads'];
      for (const dir of dirs) {
        out.push(`├── ${dir.replace('C:/', '')}/`);
        const children = profile.files.filter((n) => n.parentPath === dir);
        children.forEach((c, idx) => {
          const branch = idx === children.length - 1 ? '└──' : '├──';
          out.push(`│   ${branch} ${c.name}${c.kind === 'folder' ? '/' : ''}`);
        });
      }
    } else if (cmd === 'cd') {
      const target = args[0] || 'C:/Desktop';
      if (target === '~') {
        setCwd('C:/Desktop');
      } else if (target.toUpperCase() === 'D:' || target.toUpperCase() === 'D:\\') {
        setCwd('D:');
      } else if (target.toUpperCase() === 'C:' || target.toUpperCase() === 'C:\\' || target === '/') {
        setCwd('C:');
      } else if (target === '..') {
        if (cwd.includes('/')) {
          setCwd(cwd.slice(0, cwd.lastIndexOf('/')) || 'C:');
        }
      } else {
        const clean = target.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        const candidate = clean.toUpperCase().startsWith('C:') ? clean : `${cwd}/${clean}`;
        const exists =
          candidate === 'C:' ||
          candidate === 'C:/Desktop' ||
          candidate === 'C:/Downloads' ||
          candidate === 'C:/Documents' ||
          profile.files.some(
            (n) => n.kind === 'folder' && `${n.parentPath}/${n.name}`.toLowerCase() === candidate.toLowerCase(),
          );
        if (exists) {
          setCwd(candidate);
        } else {
          out.push(`cd: no such directory '${target}'`);
        }
      }
    } else if (cmd === 'mkdir') {
      const folderName = args[0];
      if (!folderName) {
        out.push('Usage: mkdir <foldername>');
      } else if (cwd === 'D:') {
        onCreateWorkspaceFile(`${folderName}/README.md`, `# ${folderName}\n`);
        out.push(`Created D:/${folderName}/README.md`);
      } else {
        onUpdateProfile((prev) => ({
          ...prev,
          files: [
            ...prev.files,
            {
              id: `fs_dir_${Date.now()}`,
              name: folderName,
              parentPath: cwd,
              kind: 'folder',
              updatedAt: Date.now(),
            },
          ],
        }));
        out.push(`Created folder ${cwd}/${folderName}`);
      }
    } else if (cmd === 'touch') {
      const fileName = args[0];
      if (!fileName) {
        out.push('Usage: touch <filename>');
      } else {
        writeVirtualFile(fileName, '');
        out.push(`Created ${cwd}/${fileName}`);
      }
    } else if (cmd === 'rm' || cmd === 'del') {
      const target = args[0];
      if (!target) {
        out.push(`Usage: ${cmd} <filename>`);
      } else if (cwd === 'D:') {
        out.push('Use This PC to delete workspace D: files.');
      } else {
        const match = profile.files.find(
          (f) => f.parentPath === cwd && f.name.toLowerCase() === target.toLowerCase(),
        );
        if (!match) {
          out.push(`${cmd}: cannot remove '${target}': No such file`);
        } else {
          onUpdateProfile((prev) => ({
            ...prev,
            files: prev.files.filter((f) => f.id !== match.id),
            recycleBin: [{ ...match, deletedFrom: match.parentPath, updatedAt: Date.now() }, ...prev.recycleBin],
          }));
          out.push(`Moved '${match.name}' to Recycle Bin`);
        }
      }
    } else if (cmd === 'cat' || cmd === 'type' || cmd === 'head') {
      const target = args[0];
      if (!target) {
        out.push(`Usage: ${cmd} <filename>`);
      } else {
        const text = readVirtualFile(target);
        if (text === null) out.push(`File not found: ${target}`);
        else out.push(cmd === 'head' ? text.split('\n').slice(0, 10).join('\n') : text);
      }
    } else if (cmd === 'wc') {
      const target = args[0];
      if (!target) {
        out.push('Usage: wc <filename>');
      } else {
        const text = readVirtualFile(target);
        if (text === null) out.push(`wc: ${target}: No such file`);
        else {
          const lineCnt = text.split('\n').length;
          const wordCnt = text.trim() ? text.trim().split(/\s+/).length : 0;
          out.push(`  ${lineCnt} lines  ${wordCnt} words  ${text.length} bytes  ${target}`);
        }
      }
    } else if (cmd === 'grep') {
      const pattern = args[0];
      const target = args[1];
      if (!pattern || !target) {
        out.push('Usage: grep <pattern> <filename>');
      } else {
        const text = readVirtualFile(target);
        if (text === null) out.push(`grep: ${target}: No such file`);
        else {
          const matches = text
            .split('\n')
            .map((l, idx) => ({ l, num: idx + 1 }))
            .filter((item) => item.l.toLowerCase().includes(pattern.toLowerCase()));
          if (matches.length === 0) out.push('(no matches)');
          else matches.forEach((m) => out.push(`${m.num}: ${m.l}`));
        }
      }
    } else if (cmd === 'echo') {
      const rawAfterEcho = trimmed.slice(4).trim();
      const redirectIdx = rawAfterEcho.indexOf('>');
      if (redirectIdx !== -1) {
        const textPart = rawAfterEcho.slice(0, redirectIdx).trim().replace(/^["']|["']$/g, '');
        const fileName = rawAfterEcho.slice(redirectIdx + 1).trim().replace(/^["']|["']$/g, '');
        if (!fileName) {
          out.push('Missing output filename.');
        } else {
          writeVirtualFile(fileName, textPart);
          out.push(`Saved ${fileName} in ${cwd}`);
        }
      } else {
        out.push(rawAfterEcho.replace(/^["']|["']$/g, ''));
      }
    } else {
      out.push(`bash: ${cmd}: command not found. Type "help" for available commands.`);
    }

    setLines((prev) => [...prev.slice(-160), promptPrefix, ...out]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#080d14] font-mono text-xs text-emerald-200">
      {/* Shell Runtime Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-zinc-800 bg-zinc-950/90 px-2.5 py-1.5 font-sans">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-900 p-0.5">
          {(
            [
              { id: 'linux', label: 'Linux / Bash' },
              { id: 'python', label: 'Python' },
              { id: 'js', label: 'JavaScript' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setShellMode(mode.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                shellMode === mode.id
                  ? 'bg-[#0078d4] text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleLoadPyodide()}
            disabled={pyodideState !== 'idle'}
            className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              pyodideState === 'ready'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-sky-400/50'
            }`}
            title="Optionally load full CPython 3.11 WebAssembly (Pyodide)"
          >
            <Cpu className="h-3 w-3 text-sky-400" />
            <span>
              {pyodideState === 'ready'
                ? 'WASM Python Ready'
                : pyodideState === 'loading'
                  ? 'Loading WASM...'
                  : 'Load WASM Python'}
            </span>
          </button>
          {onOpenX86Runner && (
            <button
              type="button"
              onClick={onOpenX86Runner}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25 whitespace-nowrap"
            >
              <span>v86 x86 VM</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Starter Command Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-zinc-800/70 bg-zinc-950/60 px-2.5 py-1.5 font-mono text-[10.5px]">
        {(shellMode === 'linux'
          ? ['ls', 'python hello.py', 'node demo.js', 'tree', 'uname -a']
          : shellMode === 'python'
            ? ['print("Hello Python!")', 'print([x*x for x in range(6)])', 'print(sum(range(1, 101)))']
            : ['console.log(fs.readdirSync("C:/Desktop"))', 'Math.pow(2, 16)', 'new Date().toISOString()']
        ).map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => void runCommand(sample)}
            className="shrink-0 rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-0.5 text-zinc-300 hover:border-emerald-500/50 hover:text-emerald-200"
          >
            {sample}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 leading-5">
        {lines.map((line, idx) => (
          <div key={idx} className="whitespace-pre-wrap break-words">
            {line}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const cmd = input;
          setInput('');
          void runCommand(cmd);
        }}
        className="flex items-center gap-2 border-t border-zinc-800 bg-zinc-950/90 px-3 py-2"
      >
        <span className="shrink-0 text-emerald-400">{promptLabel}</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && cmdHistory.length > 0) {
              e.preventDefault();
              const nextIdx = Math.min(cmdHistory.length - 1, historyIdx + 1);
              setHistoryIdx(nextIdx);
              setInput(cmdHistory[nextIdx]);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (historyIdx <= 0) {
                setHistoryIdx(-1);
                setInput('');
              } else {
                const nextIdx = historyIdx - 1;
                setHistoryIdx(nextIdx);
                setInput(cmdHistory[nextIdx]);
              }
            }
          }}
          placeholder={
            shellMode === 'python'
              ? 'Type Python code (e.g. print(2 + 2))...'
              : shellMode === 'js'
                ? 'Type JavaScript (console.log / fs)...'
                : 'Type Linux, Python, or Node command...'
          }
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-h-[34px] flex-1 bg-transparent text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-md bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
        >
          Run
        </button>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. NOTEPAD & CODE EDITOR                                                   */
/* -------------------------------------------------------------------------- */
export interface NotepadDocument {
  source: 'profile' | 'workspace';
  idOrPath: string;
  name: string;
  content: string;
}

export function NotepadApp({
  profile,
  doc,
  onSaveDoc,
  saveTriggerNonce,
  injectedText,
  onClearInjectedText,
  onRunInTerminal,
}: {
  profile: WindowsProfileData;
  doc: NotepadDocument;
  onSaveDoc: (nextDoc: NotepadDocument) => void;
  saveTriggerNonce: number;
  injectedText?: string;
  onClearInjectedText?: () => void;
  onRunInTerminal?: (fileName: string, content: string) => void;
}) {
  const [name, setName] = useState(doc.name);
  const [content, setContent] = useState(doc.content);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    setName(doc.name);
    setContent(doc.content);
    setSavedAt(null);
  }, [doc.idOrPath, doc.name, doc.content]);

  useEffect(() => {
    if (injectedText) {
      setContent((prev) => prev + injectedText);
      onClearInjectedText?.();
    }
  }, [injectedText, onClearInjectedText]);

  const handleSave = () => {
    onSaveDoc({
      ...doc,
      name: name.trim() || 'untitled.txt',
      content,
    });
    setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  };

  useEffect(() => {
    if (saveTriggerNonce > 0) {
      handleSave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveTriggerNonce]);

  const lineCount = content ? content.split('\n').length : 1;
  const isRunnableScript = /\.(js|mjs|py)$/i.test(name.trim());

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/80 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[32px] min-w-[120px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none sm:max-w-[260px]"
          />
          <span className="hidden text-[11px] text-zinc-400 sm:inline">
            {doc.source === 'workspace' ? 'D: OmniFlow Workspace' : `C: ${profile.username}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {savedAt && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
              <Check className="h-3 w-3" />
              <span>Saved {savedAt}</span>
            </span>
          )}
          {isRunnableScript && onRunInTerminal && (
            <button
              type="button"
              onClick={() => {
                handleSave();
                onRunInTerminal(name.trim() || 'script.js', content);
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>

      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        spellCheck={false}
        placeholder="Type code or notes here... Press Ctrl+S or click Save."
        className="min-h-0 flex-1 resize-none bg-zinc-950 p-3.5 font-mono text-xs leading-6 text-zinc-100 focus:outline-none"
      />

      <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-900/60 px-3 py-1.5 font-mono text-[11px] text-zinc-400 tabular-nums">
        <span>
          Lines: {lineCount} · Chars: {content.length}
        </span>
        <span>UTF-8 · Persistent IndexedDB Storage</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. TASK MANAGER                                                            */
/* -------------------------------------------------------------------------- */
export function TaskManagerApp({
  username,
  runningApps,
  onEndTask,
  onQuickRepairUi,
}: {
  username: string;
  runningApps: Array<{ id: WinAppId; title: string; minimized: boolean }>;
  onEndTask: (id: WinAppId) => void;
  onQuickRepairUi: () => void;
}) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1500);
    return () => window.clearInterval(id);
  }, []);

  const rows = runningApps.map((app, idx) => {
    const cpu = Number((((idx * 3.7 + ((tick * 5 + idx * 11) % 9)) % 14) + 0.6).toFixed(1));
    const ramMb = Math.round(48 + idx * 34 + ((tick * 7 + idx * 19) % 28));
    return { ...app, cpu, ramMb };
  });

  const totalCpu = Math.min(99, Number(rows.reduce((acc, r) => acc + r.cpu, 2.4).toFixed(1)));
  const totalRamMb = rows.reduce((acc, r) => acc + r.ramMb, 240);

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
      <div className="space-y-2.5 border-b border-zinc-800 bg-zinc-900/60 p-3 text-xs">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
            <div className="text-[11px] text-zinc-400">CPU Load</div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-base font-bold text-emerald-400 tabular-nums">
              <Cpu className="h-4 w-4" />
              <span>{totalCpu}%</span>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
            <div className="text-[11px] text-zinc-400">Session RAM</div>
            <div className="mt-0.5 font-mono text-base font-bold text-sky-400 tabular-nums">
              {totalRamMb} MB
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
            <div className="text-[11px] text-zinc-400">Active User</div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold text-zinc-100">
              {username}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2">
          <span className="text-[11px] text-zinc-300">
            Window stuck or layout frozen? Reset UI safely without deleting files.
          </span>
          <button
            type="button"
            onClick={onQuickRepairUi}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Quick Repair / Reset UI</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="space-y-1.5">
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/45 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-zinc-100">{row.title}</div>
                <div className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  CPU {row.cpu}% · RAM {row.ramMb} MB · {row.minimized ? 'Minimized' : 'Running'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onEndTask(row.id)}
                className="inline-flex min-h-[32px] shrink-0 items-center rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                End Task
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. WINDOWS SETTINGS                                                        */
/* -------------------------------------------------------------------------- */
export function WindowsSettingsApp({
  profile,
  onUpdateProfile,
  onLockPc,
  storageHealth,
  onCleanTempCache,
  onDownloadBackupZip,
  onQuickRepairUi,
  onOpenRemoteLink,
}: {
  profile: WindowsProfileData;
  onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
  onLockPc: () => void;
  storageHealth: BrowserStorageHealth | null;
  onCleanTempCache: () => void;
  onDownloadBackupZip: () => void;
  onQuickRepairUi: () => void;
  onOpenRemoteLink?: () => void;
}) {
  const [pinDraft, setPinDraft] = useState(profile.pin);
  const [pinSaved, setPinSaved] = useState(false);

  const handleSavePin = (e: FormEvent) => {
    e.preventDefault();
    const clean = pinDraft.replace(/\D/g, '').slice(0, 4);
    if (clean.length > 0 && clean.length < 4) return;
    onUpdateProfile((prev) => ({ ...prev, pin: clean }));
    setPinSaved(true);
    window.setTimeout(() => setPinSaved(false), 1800);
  };

  const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  return (
    <div className="h-full overflow-y-auto bg-zinc-950 p-4 text-zinc-100">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5">
          <div>
            <div className="text-sm font-semibold text-zinc-100">{profile.username}</div>
            <div className="font-mono text-[11px] text-zinc-400">
              {getIsolatedProfileKey(profile.username)}
            </div>
          </div>
          <button
            type="button"
            onClick={onLockPc}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-semibold text-zinc-200 hover:border-emerald-500/50"
          >
            <Lock className="h-3.5 w-3.5 text-emerald-400" />
            <span>Switch User / Lock PC</span>
          </button>
        </div>

        {/* Surface Tablet Touch Mode & Virtual Keyboard */}
        <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
          <div className="text-xs font-semibold text-zinc-200">
            Surface Tablet Mode &amp; Hardware Keyboard
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-medium text-zinc-100">Windows 11 Touch Mode Scaling</div>
              <div className="text-[11px] text-zinc-400">
                Enlarges window titlebars, Start Menu tiles, close buttons &amp; taskbar icons.
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.touchModeEnabled}
              onChange={(e) =>
                onUpdateProfile((prev) => ({ ...prev, touchModeEnabled: e.target.checked }))
              }
              className="h-4 w-4 shrink-0 accent-emerald-500"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-zinc-800/80 pt-2.5 text-xs">
            <div>
              <div className="font-medium text-zinc-100">Auto-Pop On-Screen Keyboard</div>
              <div className="text-[11px] text-zinc-400">
                Automatically show the 6-row Hardware OSK whenever you tap a text input.
              </div>
            </div>
            <input
              type="checkbox"
              checked={profile.autoPopOsk}
              onChange={(e) =>
                onUpdateProfile((prev) => ({ ...prev, autoPopOsk: e.target.checked }))
              }
              className="h-4 w-4 shrink-0 accent-emerald-500"
            />
          </label>
        </div>

        {/* Storage Quota Guard */}
        <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-zinc-200">Isolated Storage Quota Guard</span>
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                storageHealth?.isNearLimit ? 'text-amber-300' : 'text-emerald-400'
              }`}
            >
              {storageHealth
                ? `${storageHealth.percentUsed}% used (${formatMb(storageHealth.usedBytes)} / ${formatMb(storageHealth.quotaBytes)})`
                : 'Calculating...'}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all ${
                storageHealth?.isNearLimit ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(2, storageHealth?.percentUsed || 0)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onCleanTempCache}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Auto-Clean Temp Cache</span>
            </button>
            <button
              type="button"
              onClick={onDownloadBackupZip}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              <Archive className="h-3.5 w-3.5" />
              <span>Download .ZIP Backup</span>
            </button>
          </div>
        </div>

        {/* Self-Healing Quick Repair */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
          <div className="max-w-sm">
            <div className="text-xs font-semibold text-zinc-200">Self-Healing Quick Repair</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              Resets frozen windows, stuck menus, and layout glitches without deleting any saved
              files.
            </div>
          </div>
          <button
            type="button"
            onClick={onQuickRepairUi}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Quick Repair / Reset UI</span>
          </button>
        </div>

        {/* Wallpaper Picker */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-zinc-300">Desktop Wallpaper</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {WIN_WALLPAPERS.map((wp) => {
              const active = profile.wallpaperId === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() =>
                    onUpdateProfile((prev) => ({ ...prev, wallpaperId: wp.id as WinWallpaperId }))
                  }
                  className={`overflow-hidden rounded-xl border-2 text-left transition-all ${
                    active ? 'border-emerald-400' : 'border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="h-12 w-full" style={{ background: wp.previewCss }} />
                  <div className="bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200">
                    {wp.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accent Color Picker */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-zinc-300">Accent Color</div>
          <div className="flex flex-wrap gap-2">
            {WIN_ACCENT_COLORS.map((color) => {
              const active = profile.accentColor === color.value;
              return (
                <button
                  key={color.value}
                  type="button"
                  onClick={() =>
                    onUpdateProfile((prev) => ({ ...prev, accentColor: color.value }))
                  }
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-3 text-xs font-medium ${
                    active
                      ? 'border-white bg-zinc-900 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: color.value }}
                  />
                  <span>{color.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional 4-Digit Session PIN */}
        <form onSubmit={handleSavePin} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
          <label className="block text-xs font-semibold text-zinc-300">
            Session PIN Lock (4 digits, leave blank to disable)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="4 digits"
              className="min-h-[38px] w-36 rounded-lg border border-zinc-700 bg-zinc-950 px-3 font-mono text-xs tracking-[0.25em] text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              {pinSaved ? 'PIN Updated' : 'Save PIN'}
            </button>
          </div>
        </form>

        {/* Optional Advanced Remote Link (Hidden from Main Desktop Bar) */}
        {onOpenRemoteLink && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5">
            <div className="max-w-sm">
              <div className="text-xs font-semibold text-zinc-300">
                Advanced Remote Link (Optional)
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Connect an external self-hosted noVNC / Guacamole remote desktop URL if you run your
                own server. Not required for normal use.
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenRemoteLink}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-300 hover:border-sky-400/50 hover:text-white"
            >
              <SettingsIcon className="h-3.5 w-3.5 text-zinc-400" />
              <span>Open Remote Link</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. CALCULATOR                                                              */
/* -------------------------------------------------------------------------- */
export function CalculatorApp() {
  const [display, setDisplay] = useState('0');
  const [prevVal, setPrevVal] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);

  const pressDigit = (d: string) => {
    if (resetNext || display === '0') {
      setDisplay(d === '.' ? '0.' : d);
      setResetNext(false);
    } else {
      if (d === '.' && display.includes('.')) return;
      setDisplay(display + d);
    }
  };

  const compute = (a: number, b: number, operator: string): number => {
    if (operator === '+') return a + b;
    if (operator === '-') return a - b;
    if (operator === '×') return a * b;
    if (operator === '÷') return b === 0 ? 0 : a / b;
    return b;
  };

  const pressOp = (nextOp: string) => {
    const current = Number(display);
    if (prevVal !== null && op && !resetNext) {
      const res = compute(prevVal, current, op);
      setDisplay(String(Number(res.toFixed(8))));
      setPrevVal(res);
    } else {
      setPrevVal(current);
    }
    setOp(nextOp);
    setResetNext(true);
  };

  const pressEquals = () => {
    if (prevVal === null || !op) return;
    const res = compute(prevVal, Number(display), op);
    setDisplay(String(Number(res.toFixed(8))));
    setPrevVal(null);
    setOp(null);
    setResetNext(true);
  };

  const keys = [
    ['C', '±', '%', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '-'],
    ['1', '2', '3', '+'],
    ['0', '.', '⌫', '='],
  ];

  return (
    <div className="flex h-full flex-col justify-between bg-zinc-950 p-3 text-zinc-100">
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-right">
        <div className="h-4 font-mono text-xs text-zinc-500 tabular-nums">
          {prevVal !== null && op ? `${prevVal} ${op}` : ''}
        </div>
        <div className="truncate font-mono text-3xl font-bold text-white tabular-nums">
          {display}
        </div>
      </div>

      <div className="mt-3 grid flex-1 grid-cols-4 gap-1.5">
        {keys.flat().map((k) => {
          const isOp = ['÷', '×', '-', '+', '='].includes(k);
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                if (k === 'C') {
                  setDisplay('0');
                  setPrevVal(null);
                  setOp(null);
                  setResetNext(false);
                } else if (k === '⌫') {
                  setDisplay((d) => (d.length > 1 ? d.slice(0, -1) : '0'));
                } else if (k === '±') {
                  setDisplay((d) => String(Number(d) * -1));
                } else if (k === '%') {
                  setDisplay((d) => String(Number(d) / 100));
                } else if (k === '=') {
                  pressEquals();
                } else if (isOp) {
                  pressOp(k);
                } else {
                  pressDigit(k);
                }
              }}
              className={`min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${
                k === '='
                  ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                  : isOp
                    ? 'bg-zinc-800 text-emerald-300 hover:bg-zinc-700'
                    : 'bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
              }`}
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. RECYCLE BIN                                                             */
/* -------------------------------------------------------------------------- */
export function RecycleBinApp({
  profile,
  onUpdateProfile,
  compact = false,
}: {
  profile: WindowsProfileData;
  onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
  compact?: boolean;
}) {
  const handleRestore = (item: WinFsNode) => {
    onUpdateProfile((prev) => ({
      ...prev,
      recycleBin: prev.recycleBin.filter((r) => r.id !== item.id),
      files: [
        ...prev.files,
        { ...item, parentPath: item.deletedFrom || 'C:/Desktop', deletedFrom: undefined },
      ],
    }));
  };

  const handleEmptyAll = () => {
    onUpdateProfile((prev) => ({ ...prev, recycleBin: [] }));
  };

  return (
    <div className={compact ? 'space-y-2' : 'flex h-full flex-col bg-zinc-950 p-3 text-zinc-100'}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-400">
          {profile.recycleBin.length} deleted item(s) in {profile.username}&apos;s Recycle Bin
        </span>
        {profile.recycleBin.length > 0 && (
          <button
            type="button"
            onClick={handleEmptyAll}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Empty Bin</span>
          </button>
        )}
      </div>

      {profile.recycleBin.length === 0 ? (
        <p className="py-10 text-center text-xs text-zinc-500">Recycle Bin is empty.</p>
      ) : (
        <div className="space-y-1.5 overflow-y-auto">
          {profile.recycleBin.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-zinc-100">{item.name}</div>
                <div className="font-mono text-[11px] text-zinc-500">
                  Original: {item.deletedFrom || 'C:/Desktop'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRestore(item)}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Restore</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
