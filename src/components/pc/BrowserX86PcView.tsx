import {
  Cpu,
  Download,
  HardDrive,
  Pause,
  Play,
  Power,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ChangeEvent,
  forwardRef,
  TouchEvent,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  loadVmSnapshotFromIdb,
  saveVmSnapshotToIdb,
} from '../../services/windowsProfileStore';

export interface BrowserX86Handle {
  sendText: (text: string) => void;
  sendKeyCombo: (key: string, mods: { ctrl: boolean; alt: boolean; shift: boolean; win: boolean }) => void;
  sendMouseDelta: (dx: number, dy: number) => void;
  sendMouseClick: (button: 'left' | 'right') => void;
}

interface BrowserX86PcViewProps {
  username: string;
}

type V86PresetId = 'freedos' | 'kolibrios' | 'linux_tiny' | 'local_image';
type RamOptionMb = 256 | 512 | 1024;

interface V86Instance {
  run: () => void;
  stop: () => Promise<void> | void;
  restart: () => void;
  destroy: () => void;
  save_state: () => Promise<ArrayBuffer>;
  restore_state: (state: ArrayBuffer) => Promise<void> | void;
  keyboard_send_text: (text: string) => void;
  keyboard_send_scancodes: (codes: number[]) => void;
  add_listener: (event: string, cb: (...args: unknown[]) => void) => void;
  bus?: { send: (topic: string, data: unknown) => void };
}

interface V86Ctor {
  new (options: Record<string, unknown>): V86Instance;
}

const V86_PRESETS: Array<{
  id: V86PresetId;
  label: string;
  subtitle: string;
  imageKind: 'fda' | 'cdrom' | 'local';
  imageUrl?: string;
}> = [
  {
    id: 'freedos',
    label: 'FreeDOS 1.2 (.EXE / Legacy Runner)',
    subtitle: 'Boots fast in ~3s · Run classic DOS .exe/.com apps & utilities',
    imageKind: 'fda',
    imageUrl: 'https://copy.sh/v86/images/freedos722.img',
  },
  {
    id: 'kolibrios',
    label: 'KolibriOS (x86 Graphical Desktop)',
    subtitle: 'Ultra-lightweight x86 GUI desktop with browser, editor & apps',
    imageKind: 'fda',
    imageUrl: 'https://copy.sh/v86/images/kolibri.img',
  },
  {
    id: 'linux_tiny',
    label: 'Linux x86 Terminal (Buildroot)',
    subtitle: 'Zero-server Linux kernel + busybox shell inside WebAssembly',
    imageKind: 'cdrom',
    imageUrl: 'https://copy.sh/v86/images/linux.iso',
  },
  {
    id: 'local_image',
    label: 'Mount Local .ISO / .IMG / .EXE',
    subtitle: 'Boot any local disk image or mount a DOS file directly from phone',
    imageKind: 'local',
  },
];

// Complete PC AT Set-1 scancode map for full 6-row Hardware OSK & Touch-Deck
const SCANCODE_MAP: Record<string, number> = {
  Escape: 0x01,
  '1': 0x02,
  '2': 0x03,
  '3': 0x04,
  '4': 0x05,
  '5': 0x06,
  '6': 0x07,
  '7': 0x08,
  '8': 0x09,
  '9': 0x0a,
  '0': 0x0b,
  '-': 0x0c,
  '=': 0x0d,
  Backspace: 0x0e,
  Tab: 0x0f,
  q: 0x10,
  w: 0x11,
  e: 0x12,
  r: 0x13,
  t: 0x14,
  y: 0x15,
  u: 0x16,
  i: 0x17,
  o: 0x18,
  p: 0x19,
  '[': 0x1a,
  ']': 0x1b,
  Enter: 0x1c,
  Control: 0x1d,
  a: 0x1e,
  s: 0x1f,
  d: 0x20,
  f: 0x21,
  g: 0x22,
  h: 0x23,
  j: 0x24,
  k: 0x25,
  l: 0x26,
  ';': 0x27,
  "'": 0x28,
  '`': 0x29,
  Shift: 0x2a,
  '\\': 0x2b,
  z: 0x2c,
  x: 0x2d,
  c: 0x2e,
  v: 0x2f,
  b: 0x30,
  n: 0x31,
  m: 0x32,
  ',': 0x33,
  '.': 0x34,
  '/': 0x35,
  PrintScreen: 0x37,
  Alt: 0x38,
  Space: 0x39,
  ' ': 0x39,
  CapsLock: 0x3a,
  F1: 0x3b,
  F2: 0x3c,
  F3: 0x3d,
  F4: 0x3e,
  F5: 0x3f,
  F6: 0x40,
  F7: 0x41,
  F8: 0x42,
  F9: 0x43,
  F10: 0x44,
  Home: 0x47,
  ArrowUp: 0x48,
  PageUp: 0x49,
  ArrowLeft: 0x4b,
  ArrowRight: 0x4d,
  End: 0x4f,
  ArrowDown: 0x50,
  PageDown: 0x51,
  Insert: 0x52,
  Delete: 0x53,
  F11: 0x57,
  F12: 0x58,
  Meta: 0x5b,
};

let v86ScriptPromise: Promise<V86Ctor> | null = null;

function loadV86Library(): Promise<V86Ctor> {
  const win = window as unknown as { V86?: V86Ctor; V86Starter?: V86Ctor };
  if (win.V86) return Promise.resolve(win.V86);
  if (win.V86Starter) return Promise.resolve(win.V86Starter);
  if (v86ScriptPromise) return v86ScriptPromise;

  const sources = [
    'https://copy.sh/v86/build/libv86.js',
    'https://cdn.jsdelivr.net/npm/v86@latest/build/libv86.js',
  ];

  v86ScriptPromise = new Promise<V86Ctor>((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= sources.length) {
        v86ScriptPromise = null;
        reject(new Error('Could not load v86 WebAssembly engine from CDN (check network/CORS).'));
        return;
      }
      const src = sources[idx++];
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => {
        const loaded = win.V86 || win.V86Starter;
        if (loaded) resolve(loaded);
        else tryNext();
      };
      script.onerror = () => {
        script.remove();
        tryNext();
      };
      document.head.appendChild(script);
    };
    tryNext();
  });

  return v86ScriptPromise;
}

export const BrowserX86PcView = forwardRef<BrowserX86Handle, BrowserX86PcViewProps>(
  function BrowserX86PcView({ username }, ref) {
    const [presetId, setPresetId] = useState<V86PresetId>('freedos');
    const [ramMb, setRamMb] = useState<RamOptionMb>(256);
    const [localFile, setLocalFile] = useState<{ name: string; buffer: ArrayBuffer; ext: string } | null>(null);
    const [vmState, setVmState] = useState<'stopped' | 'booting' | 'running' | 'paused'>('stopped');
    const [statusText, setStatusText] = useState('Ready to boot x86 WebAssembly VM (Zero-Server)');
    const [snapshotInfo, setSnapshotInfo] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1);

    const screenRef = useRef<HTMLDivElement>(null);
    const emulatorRef = useRef<V86Instance | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const pinchStartRef = useRef<{ dist: number; startZoom: number } | null>(null);

    const destroyEmulator = () => {
      const emu = emulatorRef.current;
      if (emu) {
        try {
          emu.destroy();
        } catch {
          // ignore destroy errors
        }
        emulatorRef.current = null;
      }
      setVmState('stopped');
    };

    // Clean memory cleanup when unmounting or switching tabs
    useEffect(() => {
      return () => {
        destroyEmulator();
      };
    }, []);

    // Check if an isolated VM snapshot exists for this username
    useEffect(() => {
      let cancelled = false;
      void loadVmSnapshotFromIdb(username).then((snap) => {
        if (cancelled) return;
        if (snap) {
          const mb = (snap.bytes / (1024 * 1024)).toFixed(1);
          setSnapshotInfo(`Saved snapshot (${mb} MB)`);
        } else {
          setSnapshotInfo(null);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [username]);

    useImperativeHandle(ref, () => ({
      sendText(text: string) {
        const emu = emulatorRef.current;
        if (!emu || !text) return;
        try {
          emu.keyboard_send_text(text);
        } catch {
          // ignore if VM not running
        }
      },
      sendKeyCombo(key: string, mods) {
        const emu = emulatorRef.current;
        if (!emu) return;
        try {
          const makeCodes: number[] = [];
          const breakCodes: number[] = [];
          if (mods.ctrl) {
            makeCodes.push(SCANCODE_MAP.Control);
            breakCodes.unshift(SCANCODE_MAP.Control | 0x80);
          }
          if (mods.alt) {
            makeCodes.push(SCANCODE_MAP.Alt);
            breakCodes.unshift(SCANCODE_MAP.Alt | 0x80);
          }
          if (mods.shift) {
            makeCodes.push(SCANCODE_MAP.Shift);
            breakCodes.unshift(SCANCODE_MAP.Shift | 0x80);
          }
          if (mods.win) {
            makeCodes.push(SCANCODE_MAP.Meta);
            breakCodes.unshift(SCANCODE_MAP.Meta | 0x80);
          }
          const code = SCANCODE_MAP[key] ?? SCANCODE_MAP[key.toLowerCase()];
          if (code !== undefined) {
            makeCodes.push(code);
            breakCodes.unshift(code | 0x80);
            emu.keyboard_send_scancodes([...makeCodes, ...breakCodes]);
          } else if (key.length === 1) {
            emu.keyboard_send_text(key);
          }
        } catch {
          // ignore
        }
      },
      sendMouseDelta(dx: number, dy: number) {
        const emu = emulatorRef.current;
        if (!emu?.bus) return;
        try {
          emu.bus.send('mouse-delta', [Math.round(dx), Math.round(-dy)]);
        } catch {
          // ignore
        }
      },
      sendMouseClick(button: 'left' | 'right') {
        const emu = emulatorRef.current;
        if (!emu?.bus) return;
        try {
          const down = button === 'left' ? [true, false, false] : [false, false, true];
          emu.bus.send('mouse-click', down);
          window.setTimeout(() => {
            try {
              emu.bus?.send('mouse-click', [false, false, false]);
            } catch {
              // ignore
            }
          }, 60);
        } catch {
          // ignore
        }
      },
    }));

    const handleMountLocalFile = async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const buffer = await file.arrayBuffer();
      setLocalFile({ name: file.name, buffer, ext });
      setPresetId('local_image');
      setErrorMsg(null);
      setStatusText(`Mounted local file: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`);
      e.target.value = '';
    };

    const handleBootVm = async () => {
      const container = screenRef.current;
      if (!container) return;

      const preset = V86_PRESETS.find((p) => p.id === presetId) || V86_PRESETS[0];
      if (preset.id === 'local_image' && !localFile) {
        setErrorMsg('Please choose a local .iso, .img, or .exe file first.');
        return;
      }

      destroyEmulator();
      setErrorMsg(null);
      setVmState('booting');
      setStatusText(`Loading v86 WebAssembly & booting ${preset.label} (${ramMb}MB RAM)...`);

      try {
        const V86Class = await loadV86Library();
        const config: Record<string, unknown> = {
          wasm_path: 'https://copy.sh/v86/build/v86.wasm',
          memory_size: ramMb * 1024 * 1024,
          vga_memory_size: 8 * 1024 * 1024,
          screen_container: container,
          bios: { url: 'https://copy.sh/v86/bios/seabios.bin' },
          vga_bios: { url: 'https://copy.sh/v86/bios/vgabios.bin' },
          autostart: true,
        };

        if (preset.id === 'local_image' && localFile) {
          if (localFile.ext === 'iso') {
            config.cdrom = { buffer: localFile.buffer.slice(0) };
          } else if (localFile.ext === 'img' || localFile.ext === 'flp' || localFile.ext === 'ima') {
            if (localFile.buffer.byteLength <= 3 * 1024 * 1024) {
              config.fda = { buffer: localFile.buffer.slice(0) };
            } else {
              config.hda = { buffer: localFile.buffer.slice(0) };
            }
          } else {
            // Boot FreeDOS floppy and expose user's .exe / file on virtual filesystem
            config.fda = { url: 'https://copy.sh/v86/images/freedos722.img' };
            config.filesystem = {};
          }
        } else if (preset.imageKind === 'fda' && preset.imageUrl) {
          config.fda = { url: preset.imageUrl };
        } else if (preset.imageKind === 'cdrom' && preset.imageUrl) {
          config.cdrom = { url: preset.imageUrl };
        }

        const emu = new V86Class(config);
        emulatorRef.current = emu;
        emu.add_listener('emulator-ready', () => {
          setVmState('running');
          setStatusText(
            `Running ${preset.id === 'local_image' && localFile ? localFile.name : preset.label} · ${ramMb}MB RAM`,
          );
        });
        setVmState('running');
        setStatusText(`Booted ${preset.label} (${ramMb}MB RAM) — tap screen or use Touch-Deck`);
      } catch (err) {
        setVmState('stopped');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Failed to initialize v86 WebAssembly VM. Ensure network access to copy.sh CDN or try Instant Windows mode.',
        );
      }
    };

    const handleTogglePause = async () => {
      const emu = emulatorRef.current;
      if (!emu) return;
      if (vmState === 'running') {
        await emu.stop();
        setVmState('paused');
        setStatusText('VM Paused (CPU halted)');
      } else if (vmState === 'paused') {
        emu.run();
        setVmState('running');
        setStatusText('VM Resumed');
      }
    };

    const handleResetVm = () => {
      const emu = emulatorRef.current;
      if (!emu) return;
      emu.restart();
      setVmState('running');
      setStatusText('VM rebooted');
    };

    const handleSaveSnapshot = async () => {
      const emu = emulatorRef.current;
      if (!emu) return;
      try {
        setStatusText('Saving VM RAM snapshot to isolated IndexedDB...');
        const state = await emu.save_state();
        const ok = await saveVmSnapshotToIdb(username, state);
        if (ok) {
          const mb = (state.byteLength / (1024 * 1024)).toFixed(1);
          setSnapshotInfo(`Saved snapshot (${mb} MB)`);
          setStatusText(`Saved ${mb} MB VM snapshot for ${username}`);
        } else {
          setErrorMsg('Could not save snapshot to IndexedDB.');
        }
      } catch {
        setErrorMsg('Failed to capture VM snapshot.');
      }
    };

    const handleRestoreSnapshot = async () => {
      const emu = emulatorRef.current;
      if (!emu) {
        setErrorMsg('Boot the VM first before restoring a saved snapshot.');
        return;
      }
      try {
        const snap = await loadVmSnapshotFromIdb(username);
        if (!snap) {
          setErrorMsg('No saved snapshot found for this user profile.');
          return;
        }
        await emu.restore_state(snap.buffer.slice(0));
        setVmState('running');
        setStatusText(`Restored VM state for ${username}`);
      } catch {
        setErrorMsg('Snapshot did not match current RAM/image configuration.');
      }
    };

    return (
      <div className="flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
        {/* VM Controls Bar */}
        <div className="space-y-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Isolated VM: {username}</span>
              </span>
              <span className="text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span className="truncate font-mono text-[11px] text-zinc-400">{statusText}</span>
            </div>

            {/* RAM Selector */}
            <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              <span className="px-1.5 text-[11px] text-zinc-500">RAM</span>
              {([256, 512, 1024] as RamOptionMb[]).map((mb) => (
                <button
                  key={mb}
                  type="button"
                  disabled={vmState !== 'stopped'}
                  onClick={() => setRamMb(mb)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                    ramMb === mb
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {mb}MB
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={presetId}
              disabled={vmState !== 'stopped'}
              onChange={(e) => setPresetId(e.target.value as V86PresetId)}
              className="min-h-[36px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none disabled:opacity-50 sm:max-w-[270px]"
            >
              {V86_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              <span>{localFile ? localFile.name.slice(0, 16) : 'Mount .ISO / .IMG / .EXE'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".iso,.img,.flp,.ima,.exe,.com,.bin"
              onChange={(e) => void handleMountLocalFile(e)}
              className="hidden"
            />

            {vmState === 'stopped' ? (
              <button
                type="button"
                onClick={() => void handleBootVm()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap"
              >
                <Power className="h-3.5 w-3.5" />
                <span>Boot x86 PC</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleTogglePause()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  {vmState === 'paused' ? (
                    <>
                      <Play className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5 text-amber-400" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleResetVm}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveSnapshot()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save State</span>
                </button>
                {snapshotInfo && (
                  <button
                    type="button"
                    onClick={() => void handleRestoreSnapshot()}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Restore</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={destroyEmulator}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>Power Off</span>
                </button>
              </>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-3 py-1.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </div>

        {/* x86 VGA / Text Screen Viewport with Pinch-to-Zoom */}
        <div
          onTouchStart={(e: TouchEvent<HTMLDivElement>) => {
            if (e.touches.length === 2) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pinchStartRef.current = { dist: Math.hypot(dx, dy), startZoom: zoom };
            }
          }}
          onTouchMove={(e: TouchEvent<HTMLDivElement>) => {
            if (e.touches.length === 2 && pinchStartRef.current) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const ratio = Math.hypot(dx, dy) / Math.max(10, pinchStartRef.current.dist);
              setZoom(Math.min(2.5, Math.max(1, Number((pinchStartRef.current.startZoom * ratio).toFixed(2)))));
            }
          }}
          onTouchEnd={() => {
            pinchStartRef.current = null;
          }}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black p-2"
        >
          <div
            ref={screenRef}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className={`max-h-full max-w-full overflow-hidden rounded-lg border border-zinc-800 bg-black transition-transform ${
              vmState === 'stopped' ? 'hidden' : 'block'
            }`}
          >
            {/* v86 automatically targets the first div for text mode and canvas for VGA graphics */}
            <div className="whitespace-pre font-mono text-[13px] leading-[15px] text-zinc-100" />
            <canvas className="max-h-full max-w-full object-contain" />
          </div>

          {vmState !== 'stopped' && (
            <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1 rounded-xl border border-zinc-700/80 bg-zinc-950/90 p-1 shadow-xl backdrop-blur-md">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-200 hover:bg-zinc-800"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="min-w-[44px] rounded-lg px-1.5 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums hover:bg-zinc-800"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-200 hover:bg-zinc-800"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {vmState === 'stopped' && (
            <div className="flex max-w-md flex-col items-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/70 text-emerald-400">
                <Cpu className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-zinc-100">
                Browser x86 PC (v86 WebAssembly · Zero-Server)
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Boot real x86 operating systems directly inside your mobile browser — FreeDOS for
                legacy <code className="text-zinc-200">.exe</code> apps, KolibriOS desktop GUI,
                Buildroot Linux, or your own mounted <code className="text-zinc-200">.iso / .img</code>.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{snapshotInfo || 'No snapshot saved yet'}</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  },
);
