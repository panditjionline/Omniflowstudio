import {
  Download,
  FileImage,
  FileText,
  Film,
  Music,
  RotateCw,
  Sparkles,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  loadFileBlobFromIdb,
  saveFileBlobToIdb,
  WindowsProfileData,
  WinFsNode,
} from '../../services/windowsProfileStore';

export type MediaCategory = 'image' | 'pdf' | 'video' | 'audio' | 'unknown';

export function detectMediaCategory(name: string, mimeType?: string): MediaCategory {
  const lower = name.toLowerCase();
  const mime = (mimeType || '').toLowerCase();
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(lower)
  ) {
    return 'image';
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|ogg|mov|m4v)$/i.test(lower)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(lower)) {
    return 'audio';
  }
  return 'unknown';
}

export function isMediaOrPdfFile(name: string, mimeType?: string): boolean {
  return detectMediaCategory(name, mimeType) !== 'unknown';
}

/**
 * Generates a real, standards-compliant PDF 1.4 Blob 100% client-side (zero network)
 * so users can test PDF viewing immediately out of the box.
 */
function buildBuiltInSamplePdfBlob(username: string): Blob {
  const lines = [
    'OmniFlow Studio - Browser-Native Desktop OS',
    `Local Profile: ${username} (Persistent IndexedDB)`,
    '',
    'Zero-Setup Self-Contained Capabilities:',
    '1. This PC: Upload, download, organize folders & export .ZIP.',
    '2. Desktop Chrome: 1366x768 PC scale + built-in live search.',
    '3. Terminal: Linux shell, JavaScript runtime & Python engine.',
    '4. Code / Text Editor: Edit files with instant Save & Run.',
    '5. Media / PDF Viewer: Open images, videos, audio & PDFs.',
    '6. x86 WebAssembly VM (v86): Boot FreeDOS, KolibriOS or Linux.',
    '',
    '100% client-side on Google AI Studio. Works offline as a PWA.',
  ];

  const escapePdf = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  let stream = 'BT\n/F1 18 Tf\n54 740 Td\n';
  lines.forEach((line, idx) => {
    if (idx === 0) {
      stream += `(${escapePdf(line)}) Tj\n/F1 11 Tf\n0 -28 Td\n`;
    } else {
      stream += `(${escapePdf(line)}) Tj\n0 -20 Td\n`;
    }
  });
  stream += 'ET\n';

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

interface MediaPdfViewerAppProps {
  profile: WindowsProfileData;
  onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
  initialNodeId?: string | null;
}

export function MediaPdfViewerApp({
  profile,
  onUpdateProfile,
  initialNodeId,
}: MediaPdfViewerAppProps) {
  const mediaNodes = useMemo(
    () =>
      profile.files
        .filter((n) => n.kind === 'file' && isMediaOrPdfFile(n.name, n.mimeType))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    [profile.files],
  );

  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialNodeId || mediaNodes[0]?.id || null,
  );
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialNodeId) {
      setSelectedId(initialNodeId);
    }
  }, [initialNodeId]);

  const activeNode: WinFsNode | null = useMemo(() => {
    if (selectedId) {
      const found = mediaNodes.find((n) => n.id === selectedId);
      if (found) return found;
    }
    return mediaNodes[0] || null;
  }, [mediaNodes, selectedId]);

  const activeCategory: MediaCategory = activeNode
    ? detectMediaCategory(activeNode.name, activeNode.mimeType)
    : 'unknown';

  // Resolve Blob / ObjectURL from IndexedDB or inline SVG content
  useEffect(() => {
    let revoked = false;
    let createdUrl: string | null = null;
    setZoom(1);
    setRotation(0);

    if (!activeNode) {
      setObjectUrl(null);
      return;
    }

    const resolveMedia = async () => {
      setLoadingBlob(true);
      try {
        if (activeNode.hasBinaryBlob) {
          const blob = await loadFileBlobFromIdb(profile.username, activeNode.id);
          if (blob && !revoked) {
            createdUrl = URL.createObjectURL(blob);
            setObjectUrl(createdUrl);
            setLoadingBlob(false);
            return;
          }
        }
        if (activeNode.content && activeNode.name.toLowerCase().endsWith('.svg')) {
          const blob = new Blob([activeNode.content], { type: 'image/svg+xml' });
          if (!revoked) {
            createdUrl = URL.createObjectURL(blob);
            setObjectUrl(createdUrl);
            setLoadingBlob(false);
            return;
          }
        }
        if (activeNode.content && activeNode.name.toLowerCase().endsWith('.pdf')) {
          const blob = new Blob([activeNode.content], { type: 'application/pdf' });
          if (!revoked) {
            createdUrl = URL.createObjectURL(blob);
            setObjectUrl(createdUrl);
            setLoadingBlob(false);
            return;
          }
        }
        if (!revoked) {
          setObjectUrl(null);
          setLoadingBlob(false);
        }
      } catch {
        if (!revoked) {
          setObjectUrl(null);
          setLoadingBlob(false);
        }
      }
    };

    void resolveMedia();

    return () => {
      revoked = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [activeNode, profile.username]);

  const handleUploadMedia = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const nodeId = `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isSvg = file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml';

    if (isSvg) {
      const svgText = await file.text();
      onUpdateProfile((prev) => ({
        ...prev,
        files: [
          ...prev.files,
          {
            id: nodeId,
            name: file.name,
            parentPath: 'C:/Downloads',
            kind: 'file',
            content: svgText,
            mimeType: 'image/svg+xml',
            sizeBytes: file.size,
            updatedAt: Date.now(),
          },
        ],
      }));
    } else {
      await saveFileBlobToIdb(profile.username, nodeId, file);
      onUpdateProfile((prev) => ({
        ...prev,
        files: [
          ...prev.files,
          {
            id: nodeId,
            name: file.name,
            parentPath: 'C:/Downloads',
            kind: 'file',
            hasBinaryBlob: true,
            mimeType: file.type || undefined,
            sizeBytes: file.size,
            updatedAt: Date.now(),
          },
        ],
      }));
    }

    setSelectedId(nodeId);
    setStatusMsg(`Saved "${file.name}" to C:/Downloads`);
    e.target.value = '';
  };

  const handleCreateSamplePdf = async () => {
    const pdfBlob = buildBuiltInSamplePdfBlob(profile.username);
    const nodeId = `pdf_guide_${Date.now()}`;
    await saveFileBlobToIdb(profile.username, nodeId, pdfBlob);
    onUpdateProfile((prev) => ({
      ...prev,
      files: [
        ...prev.files,
        {
          id: nodeId,
          name: 'OmniFlow-QuickStart.pdf',
          parentPath: 'C:/Documents',
          kind: 'file',
          hasBinaryBlob: true,
          mimeType: 'application/pdf',
          sizeBytes: pdfBlob.size,
          updatedAt: Date.now(),
        },
      ],
    }));
    setSelectedId(nodeId);
    setStatusMsg('Generated OmniFlow-QuickStart.pdf in C:/Documents');
  };

  const handleDownloadActive = () => {
    if (!activeNode || !objectUrl) return;
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = activeNode.name;
    a.click();
  };

  const renderCategoryIcon = (cat: MediaCategory) => {
    if (cat === 'pdf') return <FileText className="h-3.5 w-3.5 shrink-0 text-rose-400" />;
    if (cat === 'video') return <Film className="h-3.5 w-3.5 shrink-0 text-violet-400" />;
    if (cat === 'audio') return <Music className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
    return <FileImage className="h-3.5 w-3.5 shrink-0 text-sky-400" />;
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
      {/* Top Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-zinc-800 bg-zinc-900/80 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0078d4] px-3 text-xs font-semibold text-white hover:bg-[#1988dd] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Open Image / PDF / Video</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,audio/*,.pdf,application/pdf"
            onChange={(e) => void handleUploadMedia(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => void handleCreateSamplePdf()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:border-sky-400/50 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            <span>Sample PDF</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {activeCategory === 'image' && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                title="Zoom Out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                }}
                className="min-w-[44px] rounded-lg border border-zinc-800 bg-zinc-950 px-1.5 py-1 font-mono text-[11px] text-sky-300 tabular-nums hover:bg-zinc-800"
                title="Reset View"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                title="Zoom In"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                title="Rotate 90°"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {activeNode && objectUrl && (
            <button
              type="button"
              onClick={handleDownloadActive}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: File Library Sidebar + Viewer Stage */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-900/40 p-2 sm:w-52 sm:flex-col sm:border-r sm:border-b-0">
          <div className="hidden px-2 pb-1 text-[11px] font-semibold text-zinc-400 sm:block">
            Local Media &amp; PDFs ({mediaNodes.length})
          </div>
          {mediaNodes.length === 0 ? (
            <div className="px-2 py-2 text-[11px] text-zinc-500">
              No media files yet. Open a file or tap Sample PDF.
            </div>
          ) : (
            mediaNodes.map((node) => {
              const cat = detectMediaCategory(node.name, node.mimeType);
              const isSelected = activeNode?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedId(node.id)}
                  className={`flex min-h-[36px] shrink-0 items-center gap-2 rounded-lg px-2.5 text-left text-xs transition-colors sm:w-full ${
                    isSelected
                      ? 'bg-[#0078d4]/25 font-semibold text-sky-200 ring-1 ring-sky-400/40'
                      : 'text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  {renderCategoryIcon(cat)}
                  <span className="max-w-[140px] truncate">{node.name}</span>
                </button>
              );
            })
          )}
        </aside>

        {/* Viewer Canvas */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0a0f18]">
          {activeNode && (
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/80 px-3 py-1.5 text-[11px] text-zinc-400">
              <span className="truncate font-mono text-zinc-200">
                {activeNode.parentPath}/{activeNode.name}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {statusMsg || `${((activeNode.sizeBytes || activeNode.content?.length || 0) / 1024).toFixed(1)} KB`}
              </span>
            </div>
          )}

          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
            {loadingBlob ? (
              <div className="text-xs text-zinc-400">Loading file from IndexedDB...</div>
            ) : !activeNode || !objectUrl ? (
              <div className="flex max-w-sm flex-col items-center text-center">
                <FileImage className="h-10 w-10 text-sky-400/80" />
                <h3 className="mt-3 text-sm font-semibold text-zinc-100">
                  Browser-Native Media &amp; PDF Viewer
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Open local images, PDFs, videos, or audio files directly from your device. Files
                  stay saved inside your browser&apos;s IndexedDB drive.
                </p>
              </div>
            ) : activeCategory === 'image' ? (
              <div className="flex h-full w-full items-center justify-center overflow-auto">
                <img
                  src={objectUrl}
                  alt={activeNode.name}
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transition: 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                  className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
                />
              </div>
            ) : activeCategory === 'pdf' ? (
              <div className="flex h-full w-full flex-col gap-2">
                <iframe
                  src={objectUrl}
                  title={activeNode.name}
                  className="min-h-0 w-full flex-1 rounded-lg border border-zinc-800 bg-white"
                />
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  <span>PDF rendered locally from IndexedDB</span>
                  <button
                    type="button"
                    onClick={handleDownloadActive}
                    className="font-semibold text-sky-300 hover:underline"
                  >
                    Save / Open PDF Copy
                  </button>
                </div>
              </div>
            ) : activeCategory === 'video' ? (
              <video
                src={objectUrl}
                controls
                playsInline
                className="max-h-full max-w-full rounded-xl border border-zinc-800 bg-black shadow-2xl"
              />
            ) : activeCategory === 'audio' ? (
              <div className="flex w-full max-w-md flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                  <Music className="h-8 w-8" />
                </div>
                <div className="mt-3 max-w-full truncate text-sm font-semibold text-white">
                  {activeNode.name}
                </div>
                <audio src={objectUrl} controls className="mt-4 w-full" />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
