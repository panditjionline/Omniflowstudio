import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Maximize2,
  Minimize2,
  MousePointer2,
  X,
} from 'lucide-react';
import {
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
  useRef,
  useState,
} from 'react';

interface VirtualMousePadProps {
  visible: boolean;
  onClose: () => void;
  onMove: (dx: number, dy: number) => void;
  onClickAction: (action: 'left' | 'right' | 'double') => void;
  onScroll: (deltaY: number) => void;
}

type VncBridgePayload =
  | { type: 'OMNI_MOUSE'; x: number; y: number; mask: number }
  | { type: 'OMNI_WHEEL'; x: number; y: number; deltaY: number };

function sendToAllVncIframes(payload: VncBridgePayload) {
  const iframes = document.querySelectorAll('iframe');
  iframes.forEach((iframe) => {
    try {
      iframe.contentWindow?.postMessage(payload, '*');
    } catch {
      // ignore cross-origin postMessage edge cases
    }
  });
}

export function VirtualMousePad({
  visible,
  onClose,
  onMove,
  onClickAction,
  onScroll,
}: VirtualMousePadProps) {
  const [floating, setFloating] = useState(false);
  const [pos, setPos] = useState({ x: 16, y: 72 });
  const [feedback, setFeedback] = useState<string | null>(null);

  // Direct VNC cursor coordinates (0..1280, 0..720), centered at (640, 360)
  const vncPosRef = useRef<{ x: number; y: number }>({ x: 640, y: 360 });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const padGestureRef = useRef<{
    maxPointers: number;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    twoFingerLastY: number | null;
    twoFingerAccumY: number;
  }>({
    maxPointers: 0,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    twoFingerLastY: null,
    twoFingerAccumY: 0,
  });

  const scrollLastYRef = useRef<number | null>(null);
  const scrollAccumYRef = useRef<number>(0);

  if (!visible) return null;

  const flashAction = (label: string) => {
    setFeedback(label);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === label ? null : curr));
    }, 650);
  };

  const dispatchVncMove = (dx: number, dy: number) => {
    const nextX = Math.max(0, Math.min(1280, vncPosRef.current.x + dx * 1.8));
    const nextY = Math.max(0, Math.min(720, vncPosRef.current.y + dy * 1.8));
    vncPosRef.current = { x: nextX, y: nextY };
    sendToAllVncIframes({
      type: 'OMNI_MOUSE',
      x: Math.round(nextX),
      y: Math.round(nextY),
      mask: 0,
    });
    onMove(dx * 1.4, dy * 1.4);
  };

  const dispatchVncClick = (action: 'left' | 'right' | 'double') => {
    const x = Math.round(vncPosRef.current.x);
    const y = Math.round(vncPosRef.current.y);

    if (action === 'double') {
      sendToAllVncIframes({ type: 'OMNI_MOUSE', x, y, mask: 1 });
      window.setTimeout(() => {
        sendToAllVncIframes({ type: 'OMNI_MOUSE', x, y, mask: 0 });
      }, 35);
      window.setTimeout(() => {
        sendToAllVncIframes({ type: 'OMNI_MOUSE', x, y, mask: 1 });
      }, 95);
      window.setTimeout(() => {
        sendToAllVncIframes({ type: 'OMNI_MOUSE', x, y, mask: 0 });
      }, 130);
    } else {
      const mask = action === 'right' ? 4 : 1;
      sendToAllVncIframes({ type: 'OMNI_MOUSE', x, y, mask });
      window.setTimeout(() => {
        sendToAllVncIframes({ type: 'OMNI_MOUSE', x, y, mask: 0 });
      }, 40);
    }

    onClickAction(action);
  };

  const dispatchVncScroll = (deltaY: number) => {
    const x = Math.round(vncPosRef.current.x);
    const y = Math.round(vncPosRef.current.y);
    sendToAllVncIframes({ type: 'OMNI_WHEEL', x, y, deltaY });
    onScroll(deltaY);
  };

  // Floating drag handlers
  const handleHeaderDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!floating) return;
    if ((e.target as HTMLElement).closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handleHeaderMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({
      x: Math.max(8, dragRef.current.origX + dx),
      y: Math.max(8, dragRef.current.origY + dy),
    });
  };

  const handleHeaderUp = () => {
    dragRef.current = null;
  };

  const getTwoFingerAvgY = (): number | null => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return null;
    return (pts[0].y + pts[1].y) / 2;
  };

  // Trackpad surface handlers (1-finger drag/tap = move/left click, 2-finger tap = right click, 2-finger swipe = scroll)
  const handlePadDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      padGestureRef.current = {
        maxPointers: 1,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        twoFingerLastY: null,
        twoFingerAccumY: 0,
      };
    } else {
      padGestureRef.current.maxPointers = Math.max(
        padGestureRef.current.maxPointers,
        pointersRef.current.size,
      );
      padGestureRef.current.twoFingerLastY = getTwoFingerAvgY();
      padGestureRef.current.twoFingerAccumY = 0;
    }
  };

  const handlePadMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger vertical swipe anywhere on the trackpad scrolls smoothly
    if (pointersRef.current.size >= 2) {
      const avgY = getTwoFingerAvgY();
      if (avgY === null) return;
      if (padGestureRef.current.twoFingerLastY === null) {
        padGestureRef.current.twoFingerLastY = avgY;
        return;
      }
      const dy = avgY - padGestureRef.current.twoFingerLastY;
      padGestureRef.current.twoFingerLastY = avgY;
      // Natural touch scroll: swiping fingers up scrolls down (+deltaY)
      padGestureRef.current.twoFingerAccumY += -dy;

      const STEP_PX = 14;
      if (Math.abs(padGestureRef.current.twoFingerAccumY) >= STEP_PX) {
        padGestureRef.current.moved = true;
        const steps = Math.trunc(padGestureRef.current.twoFingerAccumY / STEP_PX);
        padGestureRef.current.twoFingerAccumY -= steps * STEP_PX;
        const stepDelta = steps > 0 ? 120 : -120;
        const count = Math.min(4, Math.abs(steps));
        for (let i = 0; i < count; i += 1) {
          dispatchVncScroll(stepDelta);
        }
        flashAction(stepDelta > 0 ? 'Scroll ↓' : 'Scroll ↑');
      }
      return;
    }

    if (pointersRef.current.size === 1 && padGestureRef.current.maxPointers === 1) {
      const dx = e.clientX - padGestureRef.current.lastX;
      const dy = e.clientY - padGestureRef.current.lastY;
      const totalDist = Math.hypot(
        e.clientX - padGestureRef.current.startX,
        e.clientY - padGestureRef.current.startY,
      );
      if (totalDist > 2.5) {
        padGestureRef.current.moved = true;
      }
      if (dx !== 0 || dy !== 0) {
        padGestureRef.current.lastX = e.clientX;
        padGestureRef.current.lastY = e.clientY;
        if (padGestureRef.current.moved) {
          dispatchVncMove(dx, dy);
        }
      }
    }
  };

  const handlePadUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      padGestureRef.current.twoFingerLastY = null;
      padGestureRef.current.twoFingerAccumY = 0;
    }
    if (pointersRef.current.size === 0 && !padGestureRef.current.moved) {
      if (padGestureRef.current.maxPointers >= 2) {
        dispatchVncClick('right');
        flashAction('Right Click');
      } else {
        dispatchVncClick('left');
        flashAction('Left Click');
      }
    }
  };

  const handlePadWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!e.deltaY) return;
    e.preventDefault();
    dispatchVncScroll(e.deltaY);
    flashAction(e.deltaY > 0 ? 'Scroll ↓' : 'Scroll ↑');
  };

  // Dedicated right-edge vertical "Scroll" strip
  const handleScrollDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    scrollLastYRef.current = e.clientY;
    scrollAccumYRef.current = 0;
  };

  const handleScrollMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrollLastYRef.current === null) return;
    const dy = e.clientY - scrollLastYRef.current;
    scrollLastYRef.current = e.clientY;
    scrollAccumYRef.current += dy;

    const STEP_PX = 12;
    if (Math.abs(scrollAccumYRef.current) >= STEP_PX) {
      const steps = Math.trunc(scrollAccumYRef.current / STEP_PX);
      scrollAccumYRef.current -= steps * STEP_PX;
      const stepDelta = steps > 0 ? 120 : -120;
      const count = Math.min(4, Math.abs(steps));
      for (let i = 0; i < count; i += 1) {
        dispatchVncScroll(stepDelta);
      }
      flashAction(stepDelta > 0 ? 'Scroll ↓' : 'Scroll ↑');
    }
  };

  const handleScrollUp = () => {
    scrollLastYRef.current = null;
    scrollAccumYRef.current = 0;
  };

  const panelBody = (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`overflow-hidden border border-white/18 bg-[#101827]/92 text-zinc-100 shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl select-none ${
        floating ? 'w-[306px] max-w-[92vw] rounded-2xl' : 'w-full border-x-0 border-b-0'
      }`}
    >
      {/* Movable / Dockable Header Bar */}
      <div
        onPointerDown={handleHeaderDown}
        onPointerMove={handleHeaderMove}
        onPointerUp={handleHeaderUp}
        onPointerCancel={handleHeaderUp}
        className={`flex items-center justify-between gap-2 border-b border-white/10 bg-[#152035]/90 px-3 py-1.5 ${
          floating ? 'cursor-move touch-none' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {floating && <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
          <MousePointer2 className="h-3.5 w-3.5 shrink-0 text-[#60cdff]" />
          <span className="truncate text-[11px] font-semibold text-white">Virtual Mouse Pad</span>
          {feedback && (
            <span className="rounded bg-[#0078d4]/35 px-1.5 py-0.5 text-[10px] font-medium text-[#bae6fd]">
              {feedback}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setFloating((f) => !f)}
            title={floating ? 'Dock Mouse Pad to Bottom' : 'Float & Move Mouse Pad'}
            className="inline-flex h-7 touch-manipulation items-center gap-1 rounded-md border border-white/12 bg-white/6 px-2 text-[10.5px] font-medium text-zinc-200 hover:bg-white/15"
          >
            {floating ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>Dock</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>Float</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Turn Off Virtual Mouse"
            aria-label="Close Virtual Mouse Pad"
            className="inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-md text-zinc-300 hover:bg-[#c42b1c] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Trackpad Surface + Dedicated Right-Edge Vertical Scroll Strip */}
      <div className="p-2.5">
        <div className="flex gap-2">
          <div
            onPointerDown={handlePadDown}
            onPointerMove={handlePadMove}
            onPointerUp={handlePadUp}
            onPointerCancel={handlePadUp}
            onWheel={handlePadWheel}
            className="relative flex h-[116px] flex-1 touch-none flex-col items-center justify-center rounded-xl border border-white/12 bg-[#0a101d]/90 px-2 text-center shadow-inner"
          >
            <MousePointer2 className="h-4 w-4 text-[#60cdff]/60" />
            <span className="mt-1 text-[11px] font-medium text-zinc-300">
              Slide Cursor · 2-Finger Swipe to Scroll
            </span>
            <span className="mt-0.5 text-[10px] text-zinc-500">
              1-Finger Tap: Left · 2-Finger Tap: Right
            </span>
          </div>

          {/* Dedicated Vertical "Scroll" Strip on Right Edge */}
          <div className="flex w-12 shrink-0 touch-none flex-col items-center justify-between overflow-hidden rounded-xl border border-sky-400/25 bg-[#0a101d]/95">
            <button
              type="button"
              onClick={() => {
                dispatchVncScroll(-120);
                flashAction('Scroll ↑');
              }}
              aria-label="Scroll Up"
              className="flex h-7 w-full touch-manipulation items-center justify-center border-b border-white/10 text-zinc-300 hover:bg-white/10 active:bg-[#0078d4]/40"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <div
              onPointerDown={handleScrollDown}
              onPointerMove={handleScrollMove}
              onPointerUp={handleScrollUp}
              onPointerCancel={handleScrollUp}
              onWheel={handlePadWheel}
              className="flex w-full flex-1 cursor-ns-resize touch-none flex-col items-center justify-center gap-1 text-[9px] font-semibold tracking-wide text-sky-300/90"
              title="Drag vertically to scroll"
            >
              <span className="h-0.5 w-4 rounded-full bg-zinc-600" />
              <span>Scroll</span>
              <span className="h-0.5 w-4 rounded-full bg-zinc-600" />
            </div>
            <button
              type="button"
              onClick={() => {
                dispatchVncScroll(120);
                flashAction('Scroll ↓');
              }}
              aria-label="Scroll Down"
              className="flex h-7 w-full touch-manipulation items-center justify-center border-t border-white/10 text-zinc-300 hover:bg-white/10 active:bg-[#0078d4]/40"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Dedicated Left Click | Double Click | Right Click Buttons */}
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              dispatchVncClick('left');
              flashAction('Left Click');
            }}
            className="min-h-[38px] touch-manipulation rounded-lg border border-white/12 bg-white/8 text-[11px] font-semibold text-white transition-colors hover:bg-white/15 active:bg-[#0078d4]"
          >
            Left Click
          </button>
          <button
            type="button"
            onClick={() => {
              dispatchVncClick('double');
              flashAction('Double Click');
            }}
            className="min-h-[38px] touch-manipulation rounded-lg border border-[#60cdff]/35 bg-[#0078d4]/25 text-[11px] font-semibold text-[#bae6fd] transition-colors hover:bg-[#0078d4]/40 active:bg-[#0078d4] active:text-white"
          >
            Double Click
          </button>
          <button
            type="button"
            onClick={() => {
              dispatchVncClick('right');
              flashAction('Right Click');
            }}
            className="min-h-[38px] touch-manipulation rounded-lg border border-white/12 bg-white/8 text-[11px] font-semibold text-white transition-colors hover:bg-white/15 active:bg-[#0078d4]"
          >
            Right Click
          </button>
        </div>
      </div>
    </div>
  );

  if (floating) {
    return (
      <div style={{ left: `${pos.x}px`, top: `${pos.y}px` }} className="absolute z-[68]">
        {panelBody}
      </div>
    );
  }

  return <div className="shrink-0 z-[55]">{panelBody}</div>;
}
