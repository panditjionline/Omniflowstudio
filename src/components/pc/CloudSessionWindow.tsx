import {
  Check,
  Cloud,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Hand,
  HelpCircle,
  KeyRound,
  Maximize2,
  Minimize2,
  Minus,
  RefreshCw,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FormEvent,
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_OMNI_BRIDGE_URL,
  DEFAULT_STANDARD_NOVNC_URL,
  RemoteEndpointPreset,
} from '../../services/windowsProfileStore';

export interface CloudSessionWindowState {
  windowId: string;
  serverId: string;
  name: string;
  url: string;
  password?: string;
  endpointPreset?: RemoteEndpointPreset;
  resolutionWidth?: number;
  resolutionHeight?: number;
  providerTag?: string;
  autoScale: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  minimized: boolean;
  maximized: boolean;
  zIndex: number;
}

export interface CloudConnectionUpdate {
  url: string;
  password: string;
  endpointPreset: RemoteEndpointPreset;
  resolutionWidth: number;
  resolutionHeight: number;
}

export type OmniBridgeMessage =
  | { type: 'OMNI_KEY'; key: string; code: string; down: boolean }
  | { type: 'OMNI_TEXT'; text: string }
  | { type: 'OMNI_PASTE'; text: string }
  | { type: 'OMNI_MOUSE'; x: number; y: number; mask: number }
  | { type: 'OMNI_WHEEL'; x: number; y: number; deltaY: number };

export const RESOLUTION_PRESETS: Array<{ label: string; w: number; h: number }> = [
  { label: '1280×720', w: 1280, h: 720 },
  { label: '1366×768', w: 1366, h: 768 },
  { label: '1920×1080', w: 1920, h: 1080 },
  { label: '1024×768', w: 1024, h: 768 },
];

export const OMNI_BRIDGE_ONE_LINE_SNIPPET = `<script>window.addEventListener("message",e=>{const d=e.data||{},r=window.rfb||window.UI?.rfb;if(!r)return;if(d.type==="OMNI_KEY")r.sendKey(d.key?.length===1?d.key.charCodeAt(0):0,d.code,!!d.down);else if(d.type==="OMNI_PASTE"&&r.clipboardPasteFrom)r.clipboardPasteFrom(d.text||"");else if(d.type==="OMNI_TEXT"||d.type==="OMNI_PASTE"){for(const c of d.text||""){r.sendKey(c.charCodeAt(0),null,true);r.sendKey(c.charCodeAt(0),null,false);}}else if(d.type==="OMNI_MOUSE"&&r._sock)r._sock.send(new Uint8Array([5,d.mask|0,(d.x>>8)&255,d.x&255,(d.y>>8)&255,d.y&255]));else if(d.type==="OMNI_WHEEL"&&r._sock){const m=d.deltaY<0?8:16;r._sock.send(new Uint8Array([5,m,(d.x>>8)&255,d.x&255,(d.y>>8)&255,d.y&255]));r._sock.send(new Uint8Array([5,0,(d.x>>8)&255,d.x&255,(d.y>>8)&255,d.y&255]));}});</script>`;

export function postOmniBridgeMessage(
  iframeEl: HTMLIFrameElement | null | undefined,
  payload: OmniBridgeMessage,
): boolean {
  if (!iframeEl?.contentWindow) return false;
  try {
    iframeEl.contentWindow.postMessage(payload, '*');
    return true;
  } catch {
    return false;
  }
}

export function normalizeEndpointInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(127\.0\.0\.1|localhost|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function applyPresetToEndpointUrl(
  rawUrl: string,
  preset: RemoteEndpointPreset,
): string {
  const targetFile = preset === 'omni_bridge' ? '/omni.html' : '/vnc.html';
  const normalized = normalizeEndpointInput(rawUrl);
  if (!normalized) {
    return preset === 'omni_bridge' ? DEFAULT_OMNI_BRIDGE_URL : DEFAULT_STANDARD_NOVNC_URL;
  }
  try {
    const parsed = new URL(normalized);
    if (/\/(omni|vnc|vnc_lite)\.html$/i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/\/(omni|vnc|vnc_lite)\.html$/i, targetFile);
    } else if (parsed.pathname === '/' || parsed.pathname === '') {
      parsed.pathname = targetFile;
    } else {
      parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}${targetFile}`;
    }
    return parsed.toString();
  } catch {
    return preset === 'omni_bridge' ? DEFAULT_OMNI_BRIDGE_URL : DEFAULT_STANDARD_NOVNC_URL;
  }
}

export function buildNoVncIframeUrl(
  rawUrl: string,
  autoScale: boolean,
  password?: string,
  cacheBustTs?: number,
): string {
  const cleaned = normalizeEndpointInput(rawUrl);
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const cleanPass = (password || '').trim();
    if (cleanPass) {
      parsed.searchParams.set('password', cleanPass);
    }

    // Preserve omni.html cleanly; add resize/autoconnect defaults for standard noVNC endpoints
    if (!/\/omni\.html$/i.test(parsed.pathname)) {
      if (autoScale) {
        parsed.searchParams.set('resize', 'scale');
        if (!parsed.searchParams.has('autoconnect')) {
          parsed.searchParams.set('autoconnect', 'true');
        }
      } else {
        parsed.searchParams.set('resize', 'off');
      }
    }

    if (typeof cacheBustTs === 'number' && cacheBustTs > 0) {
      parsed.searchParams.set('t', String(cacheBustTs));
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function formatDisplayUrl(rawUrl: string): string {
  try {
    const parsed = new URL(normalizeEndpointInput(rawUrl));
    if (parsed.searchParams.has('password')) {
      parsed.searchParams.set('password', '••••');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

interface CloudSessionWindowProps {
  session: CloudSessionWindowState;
  isActive: boolean;
  touchMode: boolean;
  taskbarHeightPx: number;
  onFocus: () => void;
  onTitlePointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onTitlePointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onTitlePointerUp: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onToggleAutoScale: () => void;
  onUpdateConnection: (patch: CloudConnectionUpdate) => void;
  onRegisterIframe: (windowId: string, iframe: HTMLIFrameElement | null) => void;
}

export function CloudSessionWindow({
  session,
  isActive,
  touchMode,
  taskbarHeightPx,
  onFocus,
  onTitlePointerDown,
  onTitlePointerMove,
  onTitlePointerUp,
  onMinimize,
  onToggleMaximize,
  onClose,
  onToggleAutoScale,
  onUpdateConnection,
  onRegisterIframe,
}: CloudSessionWindowProps) {
  const [frameNonce, setFrameNonce] = useState(1);
  const [cacheBustTs, setCacheBustTs] = useState<number>(() => Date.now());
  const [status, setStatus] = useState<'connecting' | 'connected'>('connecting');
  const [zoom, setZoom] = useState(1);
  const [editingConn, setEditingConn] = useState(false);
  const [bridgeHelpOpen, setBridgeHelpOpen] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const [presetDraft, setPresetDraft] = useState<RemoteEndpointPreset>(
    session.endpointPreset || (/\/omni\.html/i.test(session.url) ? 'omni_bridge' : 'standard_novnc'),
  );
  const [urlDraft, setUrlDraft] = useState(session.url);
  const [passwordDraft, setPasswordDraft] = useState(session.password || '');
  const [showPassword, setShowPassword] = useState(false);
  const [resWidthDraft, setResWidthDraft] = useState(session.resolutionWidth || 1280);
  const [resHeightDraft, setResHeightDraft] = useState(session.resolutionHeight || 720);
  const [touchBridgeActive, setTouchBridgeActive] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const overlayPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const overlayGestureRef = useRef<{
    maxPointers: number;
    moved: boolean;
    twoFingerLastY: number | null;
    twoFingerAccumY: number;
  }>({
    maxPointers: 0,
    moved: false,
    twoFingerLastY: null,
    twoFingerAccumY: 0,
  });

  const activeResW = session.resolutionWidth || 1280;
  const activeResH = session.resolutionHeight || 720;

  useEffect(() => {
    setUrlDraft(session.url);
    setPasswordDraft(session.password || '');
    setPresetDraft(
      session.endpointPreset || (/\/omni\.html/i.test(session.url) ? 'omni_bridge' : 'standard_novnc'),
    );
    setResWidthDraft(session.resolutionWidth || 1280);
    setResHeightDraft(session.resolutionHeight || 720);
  }, [
    session.url,
    session.password,
    session.endpointPreset,
    session.resolutionWidth,
    session.resolutionHeight,
  ]);

  const handleIframeRef = useCallback(
    (el: HTMLIFrameElement | null) => {
      iframeRef.current = el;
      onRegisterIframe(session.windowId, session.minimized ? null : el);
    },
    [session.windowId, session.minimized, onRegisterIframe],
  );

  useEffect(() => {
    if (session.minimized) {
      onRegisterIframe(session.windowId, null);
    } else if (iframeRef.current) {
      onRegisterIframe(session.windowId, iframeRef.current);
    }
  }, [session.windowId, session.minimized, onRegisterIframe]);

  const iframeSrc = useMemo(
    () => buildNoVncIframeUrl(session.url, session.autoScale, session.password, cacheBustTs),
    [session.url, session.autoScale, session.password, cacheBustTs],
  );

  const handleSelectPreset = (nextPreset: RemoteEndpointPreset) => {
    setPresetDraft(nextPreset);
    setUrlDraft((prev) => applyPresetToEndpointUrl(prev, nextPreset));
  };

  const handleSaveConnection = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeEndpointInput(urlDraft);
    if (!normalized) return;
    onUpdateConnection({
      url: normalized,
      password: passwordDraft,
      endpointPreset: presetDraft,
      resolutionWidth: resWidthDraft,
      resolutionHeight: resHeightDraft,
    });
    setEditingConn(false);
    setStatus('connecting');
    setCacheBustTs(Date.now());
    setFrameNonce((n) => n + 1);
  };

  const handleCopyBridgeSnippet = async () => {
    try {
      await navigator.clipboard?.writeText(OMNI_BRIDGE_ONE_LINE_SNIPPET);
    } catch {
      // ignore clipboard errors
    }
    setCopiedSnippet(true);
    window.setTimeout(() => setCopiedSnippet(false), 1800);
  };

  // Direct touch-to-active-resolution OMNI_MOUSE & 2-finger OMNI_WHEEL bridge when Touch Bridge overlay is toggled ON
  const toNormalizedClientCoords = (
    el: HTMLDivElement,
    clientX: number,
    clientY: number,
  ) => {
    const rect = el.getBoundingClientRect();
    const nx = Math.max(
      0,
      Math.min(
        activeResW,
        Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * activeResW),
      ),
    );
    const ny = Math.max(
      0,
      Math.min(
        activeResH,
        Math.round(((clientY - rect.top) / Math.max(1, rect.height)) * activeResH),
      ),
    );
    return { x: nx, y: ny };
  };

  const toNormalizedCoords = (e: ReactPointerEvent<HTMLDivElement>) =>
    toNormalizedClientCoords(e.currentTarget, e.clientX, e.clientY);

  const getTwoFingerCenter = () => {
    const pts = Array.from(overlayPointersRef.current.values());
    if (pts.length < 2) return null;
    return {
      x: (pts[0].x + pts[1].x) / 2,
      y: (pts[0].y + pts[1].y) / 2,
    };
  };

  const handleOverlayDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    onFocus();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    overlayPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (overlayPointersRef.current.size === 1) {
      overlayGestureRef.current = {
        maxPointers: 1,
        moved: false,
        twoFingerLastY: null,
        twoFingerAccumY: 0,
      };
      const { x, y } = toNormalizedCoords(e);
      postOmniBridgeMessage(iframeRef.current, { type: 'OMNI_MOUSE', x, y, mask: 0 });
    } else {
      overlayGestureRef.current.maxPointers = Math.max(
        overlayGestureRef.current.maxPointers,
        overlayPointersRef.current.size,
      );
      const center = getTwoFingerCenter();
      if (center) {
        overlayGestureRef.current.twoFingerLastY = center.y;
        overlayGestureRef.current.twoFingerAccumY = 0;
      }
    }
  };

  const handleOverlayMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const prev = overlayPointersRef.current.get(e.pointerId);
    if (!prev) return;
    if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 4) {
      overlayGestureRef.current.moved = true;
    }
    overlayPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (overlayPointersRef.current.size === 1 && overlayGestureRef.current.maxPointers === 1) {
      const { x, y } = toNormalizedCoords(e);
      postOmniBridgeMessage(iframeRef.current, { type: 'OMNI_MOUSE', x, y, mask: 0 });
      return;
    }

    if (overlayPointersRef.current.size >= 2) {
      const center = getTwoFingerCenter();
      if (!center) return;
      if (overlayGestureRef.current.twoFingerLastY === null) {
        overlayGestureRef.current.twoFingerLastY = center.y;
        return;
      }
      const dy = center.y - overlayGestureRef.current.twoFingerLastY;
      overlayGestureRef.current.twoFingerLastY = center.y;
      // Natural mobile swipe: swiping fingers up (dy < 0) scrolls page down (deltaY > 0)
      overlayGestureRef.current.twoFingerAccumY += -dy;

      const STEP_PX = 16;
      if (Math.abs(overlayGestureRef.current.twoFingerAccumY) >= STEP_PX) {
        overlayGestureRef.current.moved = true;
        const steps = Math.trunc(overlayGestureRef.current.twoFingerAccumY / STEP_PX);
        overlayGestureRef.current.twoFingerAccumY -= steps * STEP_PX;
        const { x, y } = toNormalizedClientCoords(e.currentTarget, center.x, center.y);
        const stepDir = steps > 0 ? 120 : -120;
        const count = Math.min(4, Math.abs(steps));
        for (let i = 0; i < count; i += 1) {
          postOmniBridgeMessage(iframeRef.current, {
            type: 'OMNI_WHEEL',
            x,
            y,
            deltaY: stepDir,
          });
        }
      }
    }
  };

  const handleOverlayUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const { x, y } = toNormalizedCoords(e);
    overlayPointersRef.current.delete(e.pointerId);
    if (overlayPointersRef.current.size < 2) {
      overlayGestureRef.current.twoFingerLastY = null;
      overlayGestureRef.current.twoFingerAccumY = 0;
    }
    if (overlayPointersRef.current.size === 0 && !overlayGestureRef.current.moved) {
      const mask = overlayGestureRef.current.maxPointers >= 2 ? 4 : 1;
      postOmniBridgeMessage(iframeRef.current, { type: 'OMNI_MOUSE', x, y, mask });
      window.setTimeout(() => {
        postOmniBridgeMessage(iframeRef.current, { type: 'OMNI_MOUSE', x, y, mask: 0 });
      }, 40);
    }
  };

  const handleOverlayWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!e.deltaY) return;
    e.preventDefault();
    const { x, y } = toNormalizedClientCoords(e.currentTarget, e.clientX, e.clientY);
    postOmniBridgeMessage(iframeRef.current, {
      type: 'OMNI_WHEEL',
      x,
      y,
      deltaY: e.deltaY,
    });
  };

  if (session.minimized) return null;

  const isOmniBridge =
    session.endpointPreset === 'omni_bridge' || /\/omni\.html/i.test(session.url);

  return (
    <div
      onPointerDown={onFocus}
      style={
        session.maximized
          ? { inset: `0 0 ${taskbarHeightPx}px 0`, zIndex: session.zIndex }
          : {
              left: `${session.x}px`,
              top: `${session.y}px`,
              width: `${session.w}px`,
              height: `${session.h}px`,
              zIndex: session.zIndex,
            }
      }
      className={`absolute flex flex-col overflow-hidden border bg-[#121722] shadow-[0_18px_50px_rgba(0,0,0,0.62)] ${
        session.maximized ? 'rounded-none border-white/10' : 'rounded-[10px]'
      } ${isActive ? 'border-emerald-400/50 ring-1 ring-emerald-400/20' : 'border-white/15'}`}
    >
      {/* Draggable Windows 11 Mica Title Bar */}
      <div
        onPointerDown={onTitlePointerDown}
        onPointerMove={onTitlePointerMove}
        onPointerUp={onTitlePointerUp}
        onPointerCancel={onTitlePointerUp}
        onDoubleClick={onToggleMaximize}
        className={`flex shrink-0 cursor-move touch-none items-center justify-between gap-2 border-b border-white/10 pl-3 ${
          touchMode ? 'h-11' : 'h-9'
        } ${isActive ? 'bg-[#172536]/96' : 'bg-[#141a24]/92'}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              status === 'connected'
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                : 'animate-pulse bg-amber-400'
            }`}
          />
          <Cloud className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate text-xs font-semibold text-white">{session.name}</span>
          <span className="hidden shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 sm:inline">
            {isOmniBridge ? 'Omni Bridge' : 'Standard noVNC'}
          </span>
        </div>

        {/* Window Controls */}
        <div
          className="flex h-full shrink-0 items-stretch"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onMinimize}
            className={`inline-flex touch-manipulation items-center justify-center text-zinc-300 transition-colors hover:bg-white/10 hover:text-white ${
              touchMode ? 'w-10' : 'w-9'
            }`}
            aria-label="Minimize Remote PC window"
            title="Minimize"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleMaximize}
            className={`inline-flex touch-manipulation items-center justify-center text-zinc-300 transition-colors hover:bg-white/10 hover:text-white ${
              touchMode ? 'w-10' : 'w-9'
            }`}
            aria-label="Maximize or Restore Remote PC window"
            title={session.maximized ? 'Restore' : 'Maximize'}
          >
            {session.maximized ? <Minimize2 className="h-3 w-3" /> : <Square className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`inline-flex touch-manipulation items-center justify-center text-zinc-300 transition-colors hover:bg-[#c42b1c] hover:text-white active:bg-[#b02315] ${
              touchMode ? 'w-10' : 'w-9'
            }`}
            aria-label="Disconnect and close Remote PC window"
            title="Disconnect & Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Universal Connection Bar (Presets + Host/Port + Optional Password + Resolution + Bridge Help) */}
      <div className="shrink-0 border-b border-white/10 bg-[#0d1422] px-2.5 py-1.5 text-[10.5px]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-zinc-400">
            <span className="truncate font-mono text-[10px] text-zinc-300">
              {formatDisplayUrl(session.url)}
            </span>
            {Boolean(session.password?.trim()) && (
              <span
                title="Optional password saved locally in localStorage"
                className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-300"
              >
                <KeyRound className="h-2.5 w-2.5" />
                <span className="hidden sm:inline">Pwd</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setEditingConn((v) => !v)}
              title="Edit Endpoint URL, Preset, Password & Resolution"
              className={`inline-flex h-6 shrink-0 touch-manipulation items-center gap-1 rounded border px-1.5 text-[10px] font-medium ${
                editingConn
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-white/10 bg-white/5 text-sky-300 hover:border-sky-400/50 hover:bg-white/10'
              }`}
            >
              <Edit3 className="h-2.5 w-2.5" />
              <span>{editingConn ? 'Close' : 'Connect'}</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setBridgeHelpOpen(true)}
              title="Bridge Setup Help (1-line omni.html snippet)"
              className="inline-flex h-6 touch-manipulation items-center gap-1 rounded border border-indigo-400/35 bg-indigo-500/15 px-1.5 text-[10px] font-medium text-indigo-200 hover:bg-indigo-500/25"
            >
              <HelpCircle className="h-2.5 w-2.5" />
              <span className="hidden sm:inline">Bridge Help</span>
            </button>

            <button
              type="button"
              onClick={() => setTouchBridgeActive((v) => !v)}
              title={`Touch-to-OMNI_MOUSE (${activeResW}×${activeResH}) bridge overlay`}
              className={`inline-flex h-6 touch-manipulation items-center gap-1 rounded border px-1.5 text-[10px] font-medium ${
                touchBridgeActive
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Hand className="h-2.5 w-2.5" />
              <span className="hidden md:inline">Touch Bridge</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleAutoScale();
                setStatus('connecting');
                setCacheBustTs(Date.now());
                setFrameNonce((n) => n + 1);
              }}
              className={`inline-flex h-6 touch-manipulation items-center gap-1 rounded border px-1.5 text-[10px] font-medium ${
                session.autoScale
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-zinc-400'
              }`}
              title="Toggle Auto-Scale"
            >
              <Maximize2 className="h-2.5 w-2.5" />
              <span>Scale</span>
            </button>

            <div className="flex items-center rounded border border-white/10 bg-black/30">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                className="inline-flex h-6 w-6 touch-manipulation items-center justify-center text-zinc-300 hover:bg-white/10"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="px-1 font-mono text-[10px] text-sky-300 tabular-nums"
                title="Reset zoom"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.25, Number((z + 0.25).toFixed(2))))}
                className="inline-flex h-6 w-6 touch-manipulation items-center justify-center text-zinc-300 hover:bg-white/10"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3 w-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setStatus('connecting');
                setCacheBustTs(Date.now());
                setFrameNonce((n) => n + 1);
              }}
              className="inline-flex h-6 w-6 touch-manipulation items-center justify-center rounded border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/15"
              title="Reconnect Remote Session"
              aria-label="Reconnect"
            >
              <RefreshCw className="h-3 w-3" />
            </button>

            {iframeSrc && (
              <button
                type="button"
                onClick={() => window.open(iframeSrc, '_blank', 'noopener')}
                className="inline-flex h-6 touch-manipulation items-center gap-1 rounded border border-sky-500/35 bg-sky-500/15 px-1.5 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25"
                title="Open Remote URL in External Tab"
              >
                <ExternalLink className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        </div>

        {/* Expanded Universal Connection Editor */}
        {editingConn && (
          <form
            onSubmit={handleSaveConnection}
            className="mt-2 space-y-2 rounded-xl border border-white/12 bg-[#0a101d] p-2.5"
          >
            {/* Endpoint Preset Selector */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-medium text-zinc-400">Preset:</span>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('omni_bridge')}
                  className={`inline-flex h-6 touch-manipulation items-center rounded-md border px-2 text-[10px] font-semibold ${
                    presetDraft === 'omni_bridge'
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:text-white'
                  }`}
                >
                  Omni Bridge (omni.html)
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('standard_novnc')}
                  className={`inline-flex h-6 touch-manipulation items-center rounded-md border px-2 text-[10px] font-semibold ${
                    presetDraft === 'standard_novnc'
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:text-white'
                  }`}
                >
                  Standard noVNC (vnc.html)
                </button>
              </div>

              <label className="flex items-center gap-1 text-[10px] text-zinc-400">
                <span>Res:</span>
                <select
                  value={`${resWidthDraft}x${resHeightDraft}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number);
                    if (w && h) {
                      setResWidthDraft(w);
                      setResHeightDraft(h);
                    }
                  }}
                  className="h-6 rounded-md border border-white/12 bg-zinc-950 px-1.5 font-mono text-[10px] text-zinc-200 focus:border-sky-400 focus:outline-none"
                >
                  {RESOLUTION_PRESETS.map((rp) => (
                    <option key={rp.label} value={`${rp.w}x${rp.h}`}>
                      {rp.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Host/Port URL + Optional Password */}
            <div className="grid gap-1.5 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <input
                  type="text"
                  autoFocus
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder={DEFAULT_OMNI_BRIDGE_URL}
                  className="h-8 w-full rounded-lg border border-white/15 bg-zinc-950 px-2.5 font-mono text-[11px] text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="relative sm:col-span-3">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordDraft}
                  onChange={(e) => setPasswordDraft(e.target.value)}
                  placeholder="Optional password"
                  autoComplete="off"
                  className="h-8 w-full rounded-lg border border-white/15 bg-zinc-950 pr-7 pl-2.5 text-[11px] text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 text-zinc-400 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-1 sm:col-span-2">
                <button
                  type="submit"
                  className="inline-flex h-8 flex-1 touch-manipulation items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Connect</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Live Remote Desktop Viewport */}
      <div className="relative min-h-0 flex-1 overflow-auto bg-black">
        {iframeSrc ? (
          <div
            style={{
              width: `${zoom * 100}%`,
              height: `${zoom * 100}%`,
              minWidth: '100%',
              minHeight: '100%',
            }}
            className="relative"
          >
            <iframe
              ref={handleIframeRef}
              data-cloud-win-id={session.windowId}
              key={`${frameNonce}_${iframeSrc}`}
              src={iframeSrc}
              title={`Remote PC — ${session.name}`}
              onLoad={() => setStatus('connected')}
              allow="clipboard-read; clipboard-write; fullscreen"
              className="h-full w-full border-0 bg-black"
            />
            {touchBridgeActive && (
              <div
                onPointerDown={handleOverlayDown}
                onPointerMove={handleOverlayMove}
                onPointerUp={handleOverlayUp}
                onPointerCancel={handleOverlayUp}
                onWheel={handleOverlayWheel}
                className="absolute inset-0 z-10 touch-none bg-transparent"
                title={`Touch Bridge ON: tap = left click, 2-finger tap = right click, 2-finger vertical swipe = scroll (${activeResW}×${activeResH})`}
              />
            )}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-rose-300">
            Invalid remote URL. Use a valid http:// or https:// link (e.g.{' '}
            {DEFAULT_OMNI_BRIDGE_URL}).
          </div>
        )}

        {/* Inline Bridge Setup Help Modal */}
        {bridgeHelpOpen && (
          <div
            onClick={() => setBridgeHelpOpen(false)}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#0f172a] p-4 text-xs text-zinc-200 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <HelpCircle className="h-4 w-4 text-sky-400" />
                  <span>Universal Omni Bridge Setup Help</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBridgeHelpOpen(false)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-zinc-400 hover:text-white"
                  aria-label="Close Bridge Setup Help"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 text-[11.5px] leading-relaxed text-zinc-300">
                Standard <code className="text-sky-300">vnc.html</code> endpoints work immediately
                with direct touch. To enable full custom PC Keys, native Phone Keyboard typing,
                Clipboard Paste, and normalized Trackpad/Mouse bridging across cross-origin
                servers, add this 1-line snippet inside your noVNC{' '}
                <code className="text-emerald-300">omni.html</code> (or{' '}
                <code className="text-emerald-300">vnc.html</code>):
              </p>

              <div className="mt-3 overflow-hidden rounded-xl border border-white/12 bg-zinc-950">
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
                  <span className="font-mono text-[10.5px] text-zinc-400">
                    1-line omni.html postMessage bridge
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyBridgeSnippet()}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 text-[10.5px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    {copiedSnippet ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedSnippet ? 'Copied!' : 'Copy Snippet'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto p-3 font-mono text-[10.5px] leading-5 text-emerald-200">
                  {OMNI_BRIDGE_ONE_LINE_SNIPPET}
                </pre>
              </div>

              <div className="mt-3 grid gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 font-mono text-[10px] text-zinc-300">
                <div>
                  <span className="text-sky-300">OMNI_KEY</span> ·{' '}
                  {`{ type: "OMNI_KEY", key, code, down: true | false }`}
                </div>
                <div>
                  <span className="text-emerald-300">OMNI_TEXT</span> ·{' '}
                  {`{ type: "OMNI_TEXT", text }`}
                </div>
                <div>
                  <span className="text-amber-300">OMNI_PASTE</span> ·{' '}
                  {`{ type: "OMNI_PASTE", text }`}
                </div>
                <div>
                  <span className="text-indigo-300">OMNI_MOUSE</span> ·{' '}
                  {`{ type: "OMNI_MOUSE", x, y, mask }`} (scaled to {activeResW}×{activeResH};
                  mask: 1=left, 4=right, 0=release)
                </div>
                <div>
                  <span className="text-cyan-300">OMNI_WHEEL</span> ·{' '}
                  {`{ type: "OMNI_WHEEL", x, y, deltaY }`} (wheel up: deltaY &lt; 0, down: deltaY &gt; 0)
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
