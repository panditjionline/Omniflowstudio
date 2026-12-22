import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  CornerDownLeft,
  Delete,
  Eye,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Send,
  Sliders,
  X,
} from 'lucide-react';
import {
  ClipboardEvent,
  FormEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { QuickHelpButton } from '../QuickHelpButton';

export type ModifierLatchState = 'off' | 'latched' | 'locked';

export interface HardwareKeyPayload {
  key: string;
  code: string;
  keyCode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  charToInsert?: string;
}

interface KeyDef {
  id: string;
  label: string;
  shiftLabel?: string;
  key: string;
  shiftKey?: string;
  code: string;
  keyCode: number;
  widthClass?: string;
  isModifier?: 'ctrl' | 'alt' | 'shift' | 'win' | 'caps';
}

const ROW_1_FN: KeyDef[] = [
  { id: 'esc', label: 'Esc', key: 'Escape', code: 'Escape', keyCode: 27, widthClass: 'min-w-[38px]' },
  { id: 'f1', label: 'F1', key: 'F1', code: 'F1', keyCode: 112 },
  { id: 'f2', label: 'F2', key: 'F2', code: 'F2', keyCode: 113 },
  { id: 'f3', label: 'F3', key: 'F3', code: 'F3', keyCode: 114 },
  { id: 'f4', label: 'F4', key: 'F4', code: 'F4', keyCode: 115 },
  { id: 'f5', label: 'F5', key: 'F5', code: 'F5', keyCode: 116 },
  { id: 'f6', label: 'F6', key: 'F6', code: 'F6', keyCode: 117 },
  { id: 'f7', label: 'F7', key: 'F7', code: 'F7', keyCode: 118 },
  { id: 'f8', label: 'F8', key: 'F8', code: 'F8', keyCode: 119 },
  { id: 'f9', label: 'F9', key: 'F9', code: 'F9', keyCode: 120 },
  { id: 'f10', label: 'F10', key: 'F10', code: 'F10', keyCode: 121 },
  { id: 'f11', label: 'F11', key: 'F11', code: 'F11', keyCode: 122 },
  { id: 'f12', label: 'F12', key: 'F12', code: 'F12', keyCode: 123 },
  { id: 'prtsc', label: 'PrtSc', key: 'PrintScreen', code: 'PrintScreen', keyCode: 44, widthClass: 'min-w-[44px]' },
  { id: 'del', label: 'Del', key: 'Delete', code: 'Delete', keyCode: 46, widthClass: 'min-w-[38px]' },
];

const ROW_2_NUM: KeyDef[] = [
  { id: 'backquote', label: '`', shiftLabel: '~', key: '`', shiftKey: '~', code: 'Backquote', keyCode: 192 },
  { id: '1', label: '1', shiftLabel: '!', key: '1', shiftKey: '!', code: 'Digit1', keyCode: 49 },
  { id: '2', label: '2', shiftLabel: '@', key: '2', shiftKey: '@', code: 'Digit2', keyCode: 50 },
  { id: '3', label: '3', shiftLabel: '#', key: '3', shiftKey: '#', code: 'Digit3', keyCode: 51 },
  { id: '4', label: '4', shiftLabel: '$', key: '4', shiftKey: '$', code: 'Digit4', keyCode: 52 },
  { id: '5', label: '5', shiftLabel: '%', key: '5', shiftKey: '%', code: 'Digit5', keyCode: 53 },
  { id: '6', label: '6', shiftLabel: '^', key: '6', shiftKey: '^', code: 'Digit6', keyCode: 54 },
  { id: '7', label: '7', shiftLabel: '&', key: '7', shiftKey: '&', code: 'Digit7', keyCode: 55 },
  { id: '8', label: '8', shiftLabel: '*', key: '8', shiftKey: '*', code: 'Digit8', keyCode: 56 },
  { id: '9', label: '9', shiftLabel: '(', key: '9', shiftKey: '(', code: 'Digit9', keyCode: 57 },
  { id: '0', label: '0', shiftLabel: ')', key: '0', shiftKey: ')', code: 'Digit0', keyCode: 48 },
  { id: 'minus', label: '-', shiftLabel: '_', key: '-', shiftKey: '_', code: 'Minus', keyCode: 189 },
  { id: 'equal', label: '=', shiftLabel: '+', key: '=', shiftKey: '+', code: 'Equal', keyCode: 187 },
  { id: 'bksp', label: 'Bksp', key: 'Backspace', code: 'Backspace', keyCode: 8, widthClass: 'min-w-[56px] flex-[1.5]' },
];

const ROW_3_TOP: KeyDef[] = [
  { id: 'tab', label: 'Tab', key: 'Tab', code: 'Tab', keyCode: 9, widthClass: 'min-w-[44px] flex-[1.3]' },
  { id: 'q', label: 'q', key: 'q', code: 'KeyQ', keyCode: 81 },
  { id: 'w', label: 'w', key: 'w', code: 'KeyW', keyCode: 87 },
  { id: 'e', label: 'e', key: 'e', code: 'KeyE', keyCode: 69 },
  { id: 'r', label: 'r', key: 'r', code: 'KeyR', keyCode: 82 },
  { id: 't', label: 't', key: 't', code: 'KeyT', keyCode: 84 },
  { id: 'y', label: 'y', key: 'y', code: 'KeyY', keyCode: 89 },
  { id: 'u', label: 'u', key: 'u', code: 'KeyU', keyCode: 85 },
  { id: 'i', label: 'i', key: 'i', code: 'KeyI', keyCode: 73 },
  { id: 'o', label: 'o', key: 'o', code: 'KeyO', keyCode: 79 },
  { id: 'p', label: 'p', key: 'p', code: 'KeyP', keyCode: 80 },
  { id: 'lbrack', label: '[', shiftLabel: '{', key: '[', shiftKey: '{', code: 'BracketLeft', keyCode: 219 },
  { id: 'rbrack', label: ']', shiftLabel: '}', key: ']', shiftKey: '}', code: 'BracketRight', keyCode: 221 },
  { id: 'bslash', label: '\\', shiftLabel: '|', key: '\\', shiftKey: '|', code: 'Backslash', keyCode: 220, widthClass: 'min-w-[38px]' },
];

const ROW_4_HOME: KeyDef[] = [
  { id: 'caps', label: 'Caps', key: 'CapsLock', code: 'CapsLock', keyCode: 20, widthClass: 'min-w-[50px] flex-[1.45]', isModifier: 'caps' },
  { id: 'a', label: 'a', key: 'a', code: 'KeyA', keyCode: 65 },
  { id: 's', label: 's', key: 's', code: 'KeyS', keyCode: 83 },
  { id: 'd', label: 'd', key: 'd', code: 'KeyD', keyCode: 68 },
  { id: 'f', label: 'f', key: 'f', code: 'KeyF', keyCode: 70 },
  { id: 'g', label: 'g', key: 'g', code: 'KeyG', keyCode: 71 },
  { id: 'h', label: 'h', key: 'h', code: 'KeyH', keyCode: 72 },
  { id: 'j', label: 'j', key: 'j', code: 'KeyJ', keyCode: 74 },
  { id: 'k', label: 'k', key: 'k', code: 'KeyK', keyCode: 75 },
  { id: 'l', label: 'l', key: 'l', code: 'KeyL', keyCode: 76 },
  { id: 'semi', label: ';', shiftLabel: ':', key: ';', shiftKey: ':', code: 'Semicolon', keyCode: 186 },
  { id: 'quote', label: "'", shiftLabel: '"', key: "'", shiftKey: '"', code: 'Quote', keyCode: 222 },
  { id: 'enter', label: 'Enter', key: 'Enter', code: 'Enter', keyCode: 13, widthClass: 'min-w-[58px] flex-[1.7]' },
];

const ROW_5_BOT: KeyDef[] = [
  { id: 'lshift', label: 'Shift', key: 'Shift', code: 'ShiftLeft', keyCode: 16, widthClass: 'min-w-[54px] flex-[1.7]', isModifier: 'shift' },
  { id: 'z', label: 'z', key: 'z', code: 'KeyZ', keyCode: 90 },
  { id: 'x', label: 'x', key: 'x', code: 'KeyX', keyCode: 88 },
  { id: 'c', label: 'c', key: 'c', code: 'KeyC', keyCode: 67 },
  { id: 'v', label: 'v', key: 'v', code: 'KeyV', keyCode: 86 },
  { id: 'b', label: 'b', key: 'b', code: 'KeyB', keyCode: 66 },
  { id: 'n', label: 'n', key: 'n', code: 'KeyN', keyCode: 78 },
  { id: 'm', label: 'm', key: 'm', code: 'KeyM', keyCode: 77 },
  { id: 'comma', label: ',', shiftLabel: '<', key: ',', shiftKey: '<', code: 'Comma', keyCode: 188 },
  { id: 'period', label: '.', shiftLabel: '>', key: '.', shiftKey: '>', code: 'Period', keyCode: 190 },
  { id: 'slash', label: '/', shiftLabel: '?', key: '/', shiftKey: '?', code: 'Slash', keyCode: 191 },
  { id: 'rshift', label: 'Shift', key: 'Shift', code: 'ShiftRight', keyCode: 16, widthClass: 'min-w-[54px] flex-[1.7]', isModifier: 'shift' },
];

export type OskKeyboardMode = 'pc' | 'phone' | 'nav' | 'numpad';

interface WindowsOskKeyboardProps {
  visible: boolean;
  autoPopEnabled: boolean;
  onToggleAutoPop: (next: boolean) => void;
  onClose: () => void;
  onHardwareKey: (payload: HardwareKeyPayload) => void;
  onSendText?: (text: string) => void;
  onSendPaste?: (text: string) => void;
}

/**
 * Dispatches authentic DOM KeyboardEvents (keydown, keypress, keyup) AND updates React-controlled
 * <input> / <textarea> elements seamlessly when focused.
 */
export function dispatchHardwareKeyToFocusedElement(payload: HardwareKeyPayload): boolean {
  const active = document.activeElement as HTMLElement | null;
  const target: EventTarget = active || window;

  const init: KeyboardEventInit = {
    key: payload.key,
    code: payload.code,
    keyCode: payload.keyCode,
    which: payload.keyCode,
    ctrlKey: payload.ctrlKey,
    altKey: payload.altKey,
    shiftKey: payload.shiftKey,
    metaKey: payload.metaKey,
    bubbles: true,
    cancelable: true,
  };

  try {
    target.dispatchEvent(new KeyboardEvent('keydown', init));
    if (payload.charToInsert) {
      target.dispatchEvent(new KeyboardEvent('keypress', init));
    }
  } catch {
    // ignore dispatch edge cases
  }

  let handledByInput = false;

  if (
    active &&
    (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) &&
    !active.readOnly &&
    !active.disabled
  ) {
    const start = active.selectionStart ?? active.value.length;
    const end = active.selectionEnd ?? active.value.length;

    const setReactInputValue = (nextValue: string, nextCursor: number) => {
      const proto =
        active instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor?.set) {
        descriptor.set.call(active, nextValue);
      } else {
        active.value = nextValue;
      }
      try {
        active.setSelectionRange(nextCursor, nextCursor);
      } catch {
        // some input types don't support setSelectionRange
      }
      active.dispatchEvent(new Event('input', { bubbles: true }));
    };

    if (payload.ctrlKey && !payload.altKey && !payload.metaKey) {
      const lk = payload.key.toLowerCase();
      if (lk === 'a') {
        try {
          active.setSelectionRange(0, active.value.length);
        } catch {
          // ignore
        }
        handledByInput = true;
      } else if (lk === 'x') {
        const selected = active.value.slice(start, end);
        if (selected) {
          void navigator.clipboard?.writeText(selected).catch(() => undefined);
          setReactInputValue(active.value.slice(0, start) + active.value.slice(end), start);
        }
        handledByInput = true;
      } else if (lk === 'c') {
        const selected = active.value.slice(start, end);
        if (selected) {
          void navigator.clipboard?.writeText(selected).catch(() => undefined);
        }
        handledByInput = true;
      }
    } else if (!payload.ctrlKey && !payload.altKey && !payload.metaKey) {
      if (payload.key === 'Backspace') {
        if (start !== end) {
          setReactInputValue(active.value.slice(0, start) + active.value.slice(end), start);
        } else if (start > 0) {
          setReactInputValue(active.value.slice(0, start - 1) + active.value.slice(end), start - 1);
        }
        handledByInput = true;
      } else if (payload.key === 'Delete') {
        if (start !== end) {
          setReactInputValue(active.value.slice(0, start) + active.value.slice(end), start);
        } else if (end < active.value.length) {
          setReactInputValue(active.value.slice(0, start) + active.value.slice(end + 1), start);
        }
        handledByInput = true;
      } else if (payload.key === 'Enter') {
        if (active instanceof HTMLTextAreaElement) {
          setReactInputValue(active.value.slice(0, start) + '\n' + active.value.slice(end), start + 1);
        } else if (active.form) {
          active.form.requestSubmit();
        }
        handledByInput = true;
      } else if (payload.key === 'Tab') {
        if (active instanceof HTMLTextAreaElement) {
          setReactInputValue(active.value.slice(0, start) + '  ' + active.value.slice(end), start + 2);
          handledByInput = true;
        }
      } else if (payload.key === 'ArrowLeft') {
        try {
          const nextPos = Math.max(0, start - 1);
          active.setSelectionRange(nextPos, nextPos);
        } catch {
          // ignore
        }
        handledByInput = true;
      } else if (payload.key === 'ArrowRight') {
        try {
          const nextPos = Math.min(active.value.length, end + 1);
          active.setSelectionRange(nextPos, nextPos);
        } catch {
          // ignore
        }
        handledByInput = true;
      } else if (payload.key === 'Home') {
        try {
          active.setSelectionRange(0, 0);
        } catch {
          // ignore
        }
        handledByInput = true;
      } else if (payload.key === 'End') {
        try {
          active.setSelectionRange(active.value.length, active.value.length);
        } catch {
          // ignore
        }
        handledByInput = true;
      } else if (payload.charToInsert) {
        setReactInputValue(
          active.value.slice(0, start) + payload.charToInsert + active.value.slice(end),
          start + payload.charToInsert.length,
        );
        handledByInput = true;
      }
    }
  }

  try {
    target.dispatchEvent(new KeyboardEvent('keyup', init));
  } catch {
    // ignore
  }

  return handledByInput;
}

export function WindowsOskKeyboard({
  visible,
  autoPopEnabled,
  onToggleAutoPop,
  onClose,
  onHardwareKey,
  onSendText,
  onSendPaste,
}: WindowsOskKeyboardProps) {
  const [keyboardMode, setKeyboardMode] = useState<OskKeyboardMode>('pc');
  const [phoneInputValue, setPhoneInputValue] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const [ctrlState, setCtrlState] = useState<ModifierLatchState>('off');
  const [altState, setAltState] = useState<ModifierLatchState>('off');
  const [shiftState, setShiftState] = useState<ModifierLatchState>('off');
  const [winState, setWinState] = useState<ModifierLatchState>('off');
  const [capsOn, setCapsOn] = useState(false);

  const [showPrefs, setShowPrefs] = useState(false);
  const [heightPx, setHeightPx] = useState(244);
  const [opacityPct, setOpacityPct] = useState(92);

  const [floating, setFloating] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [floatPos, setFloatPos] = useState({ x: 12, y: 84 });

  const lastModTapRef = useRef<{ mod: string; time: number }>({ mod: '', time: 0 });
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const floatDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (visible && keyboardMode === 'phone' && !minimized) {
      const id = window.setTimeout(() => {
        phoneInputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [visible, keyboardMode, minimized]);

  if (!visible) return null;

  const flashPasteFeedback = (msg: string) => {
    setPasteFeedback(msg);
    window.setTimeout(() => {
      setPasteFeedback((curr) => (curr === msg ? null : curr));
    }, 1800);
  };

  const handleSwitchMode = (nextMode: OskKeyboardMode) => {
    setKeyboardMode(nextMode);
    setMinimized(false);
    if (nextMode !== 'pc') {
      setShowPrefs(false);
    }
    if (nextMode === 'phone') {
      window.setTimeout(() => {
        phoneInputRef.current?.focus();
      }, 30);
    }
  };

  const handleToggleFloat = () => {
    setFloating((prev) => {
      const next = !prev;
      if (!next) {
        setMinimized(false);
      }
      return next;
    });
  };

  const handleCycleOpacity = () => {
    setOpacityPct((curr) => (curr >= 92 ? 75 : curr >= 72 ? 58 : 95));
  };

  const handleFloatHeaderDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!floating) return;
    if ((e.target as HTMLElement).closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    floatDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: floatPos.x,
      origY: floatPos.y,
    };
  };

  const handleFloatHeaderMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!floatDragRef.current) return;
    const dx = e.clientX - floatDragRef.current.startX;
    const dy = e.clientY - floatDragRef.current.startY;
    setFloatPos({
      x: Math.max(6, floatDragRef.current.origX + dx),
      y: Math.max(6, floatDragRef.current.origY + dy),
    });
  };

  const handleFloatHeaderUp = () => {
    floatDragRef.current = null;
  };

  const handlePhoneSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = phoneInputValue;
    if (text.length > 0) {
      onSendText?.(text);
      setPhoneInputValue('');
      flashPasteFeedback('Sent text');
    } else {
      onHardwareKey({
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      });
    }
    phoneInputRef.current?.focus();
  };

  const handlePhonePasteButton = async () => {
    try {
      const clipText = await navigator.clipboard?.readText();
      if (clipText) {
        onSendPaste?.(clipText);
        flashPasteFeedback('Pasted to VM');
        phoneInputRef.current?.focus();
        return;
      }
      flashPasteFeedback('Clipboard empty — long-press input to paste');
    } catch {
      flashPasteFeedback('Long-press input box & tap Paste');
    }
    phoneInputRef.current?.focus();
  };

  const handlePhoneNativePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text');
    if (pasted) {
      e.preventDefault();
      onSendPaste?.(pasted);
      flashPasteFeedback('Pasted to VM');
    }
  };

  const hapticPulse = () => {
    try {
      navigator.vibrate?.(10);
    } catch {
      // ignore unsupported vibration API
    }
  };

  const isShiftActive = shiftState !== 'off';
  const isCtrlActive = ctrlState !== 'off';
  const isAltActive = altState !== 'off';
  const isWinActive = winState !== 'off';

  const cycleModifier = (
    mod: 'ctrl' | 'alt' | 'shift' | 'win',
    current: ModifierLatchState,
    setter: (v: ModifierLatchState) => void,
  ) => {
    hapticPulse();
    const now = performance.now();
    const isDoubleTap = lastModTapRef.current.mod === mod && now - lastModTapRef.current.time < 340;
    lastModTapRef.current = { mod, time: now };

    if (isDoubleTap) {
      setter('locked');
      return;
    }
    if (current === 'off') {
      setter('latched');
    } else {
      setter('off');
    }
  };

  const releaseLatchedModifiers = () => {
    if (ctrlState === 'latched') setCtrlState('off');
    if (altState === 'latched') setAltState('off');
    if (shiftState === 'latched') setShiftState('off');
    if (winState === 'latched') setWinState('off');
  };

  const triggerKey = (
    def: KeyDef,
    overrideMods?: Partial<{ ctrl: boolean; alt: boolean; shift: boolean; win: boolean }>,
  ) => {
    hapticPulse();

    if (def.isModifier === 'caps') {
      setCapsOn((v) => !v);
      return;
    }
    if (def.isModifier === 'ctrl') {
      cycleModifier('ctrl', ctrlState, setCtrlState);
      return;
    }
    if (def.isModifier === 'alt') {
      cycleModifier('alt', altState, setAltState);
      return;
    }
    if (def.isModifier === 'shift') {
      cycleModifier('shift', shiftState, setShiftState);
      return;
    }
    if (def.isModifier === 'win') {
      if (winState === 'latched') {
        // Second quick tap locks Win, or if normal tap with no combo, also allow Start Menu trigger
        cycleModifier('win', winState, setWinState);
      } else {
        cycleModifier('win', winState, setWinState);
      }
      return;
    }

    const ctrlKey = overrideMods?.ctrl ?? isCtrlActive;
    const altKey = overrideMods?.alt ?? isAltActive;
    const shiftKey = overrideMods?.shift ?? isShiftActive;
    const metaKey = overrideMods?.win ?? isWinActive;

    const isLetter = /^[a-z]$/.test(def.key);
    let resolvedKey = def.key;
    if (isLetter) {
      resolvedKey = shiftKey !== capsOn ? def.key.toUpperCase() : def.key.toLowerCase();
    } else if (shiftKey && def.shiftKey) {
      resolvedKey = def.shiftKey;
    }

    const charToInsert =
      !ctrlKey && !altKey && !metaKey && resolvedKey.length === 1 ? resolvedKey : undefined;

    onHardwareKey({
      key: resolvedKey,
      code: def.code,
      keyCode: def.keyCode,
      ctrlKey,
      altKey,
      shiftKey,
      metaKey,
      charToInsert,
    });

    if (!overrideMods) {
      releaseLatchedModifiers();
    }
  };

  const fireQuickCombo = (
    key: string,
    code: string,
    keyCode: number,
    mods: { ctrl?: boolean; alt?: boolean; shift?: boolean; win?: boolean },
  ) => {
    hapticPulse();
    onHardwareKey({
      key,
      code,
      keyCode,
      ctrlKey: Boolean(mods.ctrl),
      altKey: Boolean(mods.alt),
      shiftKey: Boolean(mods.shift),
      metaKey: Boolean(mods.win),
    });
  };

  const modButtonClass = (state: ModifierLatchState) => {
    if (state === 'locked') {
      return 'border-amber-400 bg-amber-500 text-zinc-950 font-bold';
    }
    if (state === 'latched') {
      return 'border-emerald-400 bg-emerald-500 text-zinc-950 font-bold';
    }
    return 'border-zinc-700/80 bg-zinc-800/90 text-zinc-200 hover:bg-zinc-700';
  };

  const renderKeyLabel = (def: KeyDef) => {
    if (def.id === 'bksp') return <Delete className="h-3.5 w-3.5" />;
    if (def.id === 'enter') {
      return (
        <span className="inline-flex items-center gap-1">
          <CornerDownLeft className="h-3 w-3" />
          <span>Enter</span>
        </span>
      );
    }
    if (def.isModifier === 'caps') {
      return (
        <span className="inline-flex items-center gap-1">
          <span
            className={`h-1.5 w-1.5 rounded-full ${capsOn ? 'bg-emerald-400' : 'bg-zinc-600'}`}
          />
          <span>Caps</span>
        </span>
      );
    }
    if (/^[a-z]$/.test(def.key)) {
      return isShiftActive !== capsOn ? def.label.toUpperCase() : def.label;
    }
    if (def.shiftLabel) {
      return isShiftActive ? def.shiftLabel : def.label;
    }
    return def.label;
  };

  const keyHeight = Math.max(24, Math.floor((heightPx - 64) / 6));

  const floatingWidthClass =
    minimized
      ? 'w-[248px] max-w-[92vw]'
      : keyboardMode === 'numpad'
        ? 'w-[268px] max-w-[92vw]'
        : keyboardMode === 'nav'
          ? 'w-[316px] max-w-[94vw]'
          : keyboardMode === 'phone'
            ? 'w-[344px] max-w-[94vw]'
            : 'w-[min(96vw,640px)]';

  const modeTitle =
    keyboardMode === 'pc'
      ? 'PC Full'
      : keyboardMode === 'phone'
        ? 'Phone'
        : keyboardMode === 'nav'
          ? 'Nav / Arrows'
          : 'Numpad';

  const keyboardShell = (
    <div
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
      style={{ opacity: opacityPct / 100 }}
      className={`select-none touch-manipulation bg-zinc-950/95 shadow-2xl backdrop-blur-xl ${
        floating
          ? `${floatingWidthClass} overflow-hidden rounded-2xl border border-white/18 shadow-[0_18px_50px_rgba(0,0,0,0.7)]`
          : 'shrink-0 border-t border-zinc-700/90'
      }`}
    >
      {/* Floating Overlay Compact Draggable Header */}
      {floating && (
        <div
          onPointerDown={handleFloatHeaderDown}
          onPointerMove={handleFloatHeaderMove}
          onPointerUp={handleFloatHeaderUp}
          onPointerCancel={handleFloatHeaderUp}
          className="flex cursor-move touch-none items-center justify-between gap-2 border-b border-white/10 bg-[#152035]/95 px-2.5 py-1.5"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="truncate text-[11px] font-semibold text-white">
              ⌨️ {modeTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleCycleOpacity}
              title={`Opacity: ${opacityPct}% (tap to cycle)`}
              className="inline-flex h-6 touch-manipulation items-center gap-1 rounded-md border border-white/12 bg-white/6 px-1.5 font-mono text-[10px] font-medium text-zinc-200 hover:bg-white/15"
            >
              <Eye className="h-3 w-3 text-sky-300" />
              <span>{opacityPct}%</span>
            </button>
            <button
              type="button"
              onClick={() => setMinimized((m) => !m)}
              title={minimized ? 'Expand Keyboard' : 'Minimize Keyboard'}
              aria-label={minimized ? 'Expand Keyboard' : 'Minimize Keyboard'}
              className="inline-flex h-6 w-6 touch-manipulation items-center justify-center rounded-md border border-white/12 bg-white/6 text-zinc-200 hover:bg-white/15"
            >
              {minimized ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleFloat}
              title="Dock Keyboard to Bottom"
              className="inline-flex h-6 touch-manipulation items-center gap-1 rounded-md border border-sky-400/35 bg-sky-500/15 px-1.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              <Minimize2 className="h-3 w-3" />
              <span>Dock</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Keyboard"
              aria-label="Close Keyboard"
              className="inline-flex h-6 w-6 touch-manipulation items-center justify-center rounded-md text-zinc-300 hover:bg-[#c42b1c] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {!minimized && (
        <div className="px-1.5 py-1.5">
          {/* Compact Multi-Mode Switcher Bar (PC Full | Phone | Nav / Arrows | Numpad + Float Toggle) */}
          <div className="mb-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <div
              role="group"
              aria-label="Keyboard mode switcher"
              className="inline-flex shrink-0 items-center rounded-lg border border-zinc-700/90 bg-zinc-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => handleSwitchMode('pc')}
                className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  keyboardMode === 'pc'
                    ? 'bg-[#0078d4] text-white shadow-sm'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <span>PC Full</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('phone')}
                className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  keyboardMode === 'phone'
                    ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <span>Phone</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('nav')}
                className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  keyboardMode === 'nav'
                    ? 'bg-sky-500 text-zinc-950 shadow-sm'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <span>Nav / Arrows</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('numpad')}
                className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  keyboardMode === 'numpad'
                    ? 'bg-amber-400 text-zinc-950 shadow-sm'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <span>Numpad</span>
              </button>
            </div>

            {/* Float / Dock Detach Button */}
            <button
              type="button"
              onClick={handleToggleFloat}
              title={floating ? 'Dock Keyboard to Bottom' : 'Detach into Floating Draggable Window'}
              className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                floating
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-zinc-700/90 bg-zinc-900 text-zinc-200 hover:border-sky-400/50 hover:text-white'
              }`}
            >
              {floating ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              <span>{floating ? 'Dock' : 'Float'}</span>
            </button>

            {keyboardMode === 'pc' && (
              <>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('c', 'KeyC', 67, { ctrl: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-semibold text-emerald-300 active:bg-emerald-500 active:text-zinc-950"
                >
                  Ctrl+C
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('v', 'KeyV', 86, { ctrl: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-semibold text-emerald-300 active:bg-emerald-500 active:text-zinc-950"
                >
                  Ctrl+V
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('z', 'KeyZ', 90, { ctrl: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-semibold text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                >
                  Ctrl+Z
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('s', 'KeyS', 83, { ctrl: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-semibold text-emerald-300 active:bg-emerald-500 active:text-zinc-950"
                >
                  Ctrl+S
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('a', 'KeyA', 65, { ctrl: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-medium text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('r', 'KeyR', 82, { win: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-semibold text-sky-300 active:bg-sky-500 active:text-zinc-950"
                >
                  Win+R
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('Tab', 'Tab', 9, { alt: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-semibold text-sky-300 active:bg-sky-500 active:text-zinc-950"
                >
                  Alt+Tab
                </button>
                <button
                  type="button"
                  onClick={() => fireQuickCombo('F4', 'F4', 115, { alt: true })}
                  className="min-h-[28px] shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-medium text-rose-300 active:bg-rose-500 active:text-zinc-950"
                >
                  Alt+F4
                </button>
              </>
            )}

            {keyboardMode === 'phone' && pasteFeedback && (
              <span className="shrink-0 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-medium text-emerald-300">
                {pasteFeedback}
              </span>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-1">
              <QuickHelpButton topic="keyboard" size="xs" />
              <button
                type="button"
                onClick={() => setShowPrefs((v) => !v)}
                title="Keyboard Height & Opacity"
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
                  showPrefs
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                }`}
              >
                <Sliders className="h-3 w-3" />
                <span className="hidden sm:inline">Size</span>
              </button>
              {!floating && (
                <button
                  type="button"
                  onClick={onClose}
                  title="Hide Keyboard"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Height, Opacity & Auto-Pop Preferences */}
          {showPrefs && (
            <div className="mb-1.5 flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-1.5 text-[11px] text-zinc-300">
              {keyboardMode === 'pc' && (
                <label className="flex items-center gap-1.5">
                  <span>Height</span>
                  <input
                    type="range"
                    min={190}
                    max={310}
                    step={10}
                    value={heightPx}
                    onChange={(e) => setHeightPx(Number(e.target.value))}
                    className="w-20 accent-emerald-500"
                  />
                </label>
              )}
              <label className="flex items-center gap-1.5">
                <span>Opacity</span>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={opacityPct}
                  onChange={(e) => setOpacityPct(Number(e.target.value))}
                  className="w-20 accent-emerald-500"
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={autoPopEnabled}
                  onChange={(e) => onToggleAutoPop(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <span>Auto-pop on text focus</span>
              </label>
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                className="ml-auto text-zinc-400 hover:text-white"
                aria-label="Close keyboard settings"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* MODE 2: Native Phone Keyboard Input Bar with Voice/Regional Typing, Paste & Send */}
          {keyboardMode === 'phone' && (
            <form onSubmit={handlePhoneSubmit} className="flex items-center gap-1.5 py-0.5">
              <input
                ref={phoneInputRef}
                type="text"
                autoFocus
                enterKeyHint="send"
                value={phoneInputValue}
                onChange={(e) => setPhoneInputValue(e.target.value)}
                onPaste={handlePhoneNativePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' && phoneInputValue === '') {
                    e.preventDefault();
                    onHardwareKey({
                      key: 'Backspace',
                      code: 'Backspace',
                      keyCode: 8,
                      ctrlKey: false,
                      altKey: false,
                      shiftKey: false,
                      metaKey: false,
                    });
                  }
                }}
                placeholder="Type, voice-type, or paste to active PC window..."
                className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-emerald-500/45 bg-zinc-900 px-3 text-sm text-white placeholder:text-zinc-400 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handlePhonePasteButton()}
                title="Paste clipboard text directly to VM"
                className="inline-flex min-h-[40px] shrink-0 touch-manipulation items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 active:bg-sky-500 active:text-zinc-950"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste</span>
              </button>
              <button
                type="submit"
                title="Send typed text to VM"
                className="inline-flex min-h-[40px] shrink-0 touch-manipulation items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 active:bg-emerald-300"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onHardwareKey({
                    key: 'Enter',
                    code: 'Enter',
                    keyCode: 13,
                    ctrlKey: false,
                    altKey: false,
                    shiftKey: false,
                    metaKey: false,
                  });
                  phoneInputRef.current?.focus();
                }}
                title="Send Enter key"
                className="inline-flex h-[40px] w-[40px] shrink-0 touch-manipulation items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 active:bg-emerald-500 active:text-zinc-950"
              >
                <CornerDownLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onHardwareKey({
                    key: 'Backspace',
                    code: 'Backspace',
                    keyCode: 8,
                    ctrlKey: false,
                    altKey: false,
                    shiftKey: false,
                    metaKey: false,
                  });
                  phoneInputRef.current?.focus();
                }}
                title="Send Backspace key"
                className="inline-flex h-[40px] w-[40px] shrink-0 touch-manipulation items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 active:bg-emerald-500 active:text-zinc-950"
              >
                <Delete className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* MODE 3: Compact Nav / Arrows Directional Pad (Minimal Vertical Space) */}
          {keyboardMode === 'nav' && (
            <div className="grid grid-cols-12 gap-1.5 py-0.5">
              {/* Left Cluster: Esc, Home, End, PgUp, PgDn */}
              <div className="col-span-5 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_esc', label: 'Esc', key: 'Escape', code: 'Escape', keyCode: 27 })
                  }
                  className="col-span-2 flex h-9 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/12 font-mono text-xs font-semibold text-rose-200 active:bg-rose-500 active:text-zinc-950"
                >
                  Esc
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_home', label: 'Home', key: 'Home', code: 'Home', keyCode: 36 })
                  }
                  className="flex h-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 font-mono text-[11px] font-medium text-zinc-200 active:bg-sky-500 active:text-zinc-950"
                >
                  Home
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_pgup', label: 'PgUp', key: 'PageUp', code: 'PageUp', keyCode: 33 })
                  }
                  className="flex h-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 font-mono text-[11px] font-medium text-sky-300 active:bg-sky-500 active:text-zinc-950"
                >
                  PgUp
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_end', label: 'End', key: 'End', code: 'End', keyCode: 35 })
                  }
                  className="flex h-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 font-mono text-[11px] font-medium text-zinc-200 active:bg-sky-500 active:text-zinc-950"
                >
                  End
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_pgdn', label: 'PgDn', key: 'PageDown', code: 'PageDown', keyCode: 34 })
                  }
                  className="flex h-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 font-mono text-[11px] font-medium text-sky-300 active:bg-sky-500 active:text-zinc-950"
                >
                  PgDn
                </button>
              </div>

              {/* Right Cluster: D-Pad + Backspace + Enter */}
              <div className="col-span-7 grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_bksp', label: 'Bksp', key: 'Backspace', code: 'Backspace', keyCode: 8 })
                  }
                  aria-label="Backspace"
                  className="flex h-9 items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                >
                  <Delete className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_up', label: '↑', key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 })
                  }
                  aria-label="Arrow Up"
                  className="flex h-9 items-center justify-center rounded-lg border border-sky-500/35 bg-sky-500/15 text-sky-200 active:bg-sky-500 active:text-zinc-950"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_enter', label: 'Enter', key: 'Enter', code: 'Enter', keyCode: 13 })
                  }
                  aria-label="Enter"
                  className="flex h-9 items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/18 text-xs font-semibold text-emerald-200 active:bg-emerald-500 active:text-zinc-950"
                >
                  <CornerDownLeft className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_left', label: '←', key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 })
                  }
                  aria-label="Arrow Left"
                  className="flex h-9 items-center justify-center rounded-lg border border-sky-500/35 bg-sky-500/15 text-sky-200 active:bg-sky-500 active:text-zinc-950"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_down', label: '↓', key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 })
                  }
                  aria-label="Arrow Down"
                  className="flex h-9 items-center justify-center rounded-lg border border-sky-500/35 bg-sky-500/15 text-sky-200 active:bg-sky-500 active:text-zinc-950"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_right', label: '→', key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 })
                  }
                  aria-label="Arrow Right"
                  className="flex h-9 items-center justify-center rounded-lg border border-sky-500/35 bg-sky-500/15 text-sky-200 active:bg-sky-500 active:text-zinc-950"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'nav_enter_wide', label: 'Enter', key: 'Enter', code: 'Enter', keyCode: 13 })
                  }
                  className="col-span-3 flex h-9 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 font-mono text-xs font-semibold text-emerald-200 active:bg-emerald-500 active:text-zinc-950"
                >
                  <CornerDownLeft className="h-3.5 w-3.5" />
                  <span>Enter</span>
                </button>
              </div>
            </div>
          )}

          {/* MODE 4: Compact Calculator-Style Numpad */}
          {keyboardMode === 'numpad' && (
            <div className="mx-auto grid max-w-[280px] grid-cols-4 gap-1 py-0.5">
              {[
                { id: 'np_div', label: '/', key: '/', code: 'NumpadDivide', keyCode: 111, accent: 'op' },
                { id: 'np_mul', label: '*', key: '*', code: 'NumpadMultiply', keyCode: 106, accent: 'op' },
                { id: 'np_sub', label: '-', key: '-', code: 'NumpadSubtract', keyCode: 109, accent: 'op' },
                { id: 'np_bksp', label: 'Bksp', key: 'Backspace', code: 'Backspace', keyCode: 8, accent: 'bksp' },
                { id: 'np_7', label: '7', key: '7', code: 'Numpad7', keyCode: 103 },
                { id: 'np_8', label: '8', key: '8', code: 'Numpad8', keyCode: 104 },
                { id: 'np_9', label: '9', key: '9', code: 'Numpad9', keyCode: 105 },
                { id: 'np_add', label: '+', key: '+', code: 'NumpadAdd', keyCode: 107, accent: 'op' },
                { id: 'np_4', label: '4', key: '4', code: 'Numpad4', keyCode: 100 },
                { id: 'np_5', label: '5', key: '5', code: 'Numpad5', keyCode: 101 },
                { id: 'np_6', label: '6', key: '6', code: 'Numpad6', keyCode: 102 },
                { id: 'np_dot', label: '.', key: '.', code: 'NumpadDecimal', keyCode: 110, accent: 'op' },
                { id: 'np_1', label: '1', key: '1', code: 'Numpad1', keyCode: 97 },
                { id: 'np_2', label: '2', key: '2', code: 'Numpad2', keyCode: 98 },
                { id: 'np_3', label: '3', key: '3', code: 'Numpad3', keyCode: 99 },
                { id: 'np_enter', label: 'Enter', key: 'Enter', code: 'NumpadEnter', keyCode: 13, accent: 'enter', spanRows: true },
                { id: 'np_0', label: '0', key: '0', code: 'Numpad0', keyCode: 96, spanCols: 3 },
              ].map((item) => {
                const styleClass =
                  item.accent === 'enter'
                    ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-200 font-semibold active:bg-emerald-500 active:text-zinc-950'
                    : item.accent === 'op'
                      ? 'border-amber-400/30 bg-amber-500/12 text-amber-200 font-semibold active:bg-amber-400 active:text-zinc-950'
                      : item.accent === 'bksp'
                        ? 'border-zinc-700 bg-zinc-900 text-rose-300 active:bg-rose-500 active:text-zinc-950'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-100 font-semibold active:bg-emerald-500 active:text-zinc-950';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      triggerKey({
                        id: item.id,
                        label: item.label,
                        key: item.key,
                        code: item.code,
                        keyCode: item.keyCode,
                      })
                    }
                    className={`flex items-center justify-center rounded-lg border font-mono text-sm tabular-nums transition-colors ${
                      item.spanRows ? 'row-span-2 min-h-[76px]' : 'h-9'
                    } ${item.spanCols === 3 ? 'col-span-3' : ''} ${styleClass}`}
                    aria-label={item.label}
                  >
                    {item.accent === 'bksp' ? (
                      <Delete className="h-4 w-4" />
                    ) : item.accent === 'enter' ? (
                      <CornerDownLeft className="h-4 w-4" />
                    ) : (
                      item.label
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* MODE 1: Full 6-Row Hardware Keyboard Matrix (PC Full) */}
          {keyboardMode === 'pc' && (
            <div className="space-y-1 overflow-x-auto">
              {[ROW_1_FN, ROW_2_NUM, ROW_3_TOP, ROW_4_HOME, ROW_5_BOT].map((row, rowIdx) => (
                <div key={rowIdx} className="flex min-w-[332px] items-center gap-1">
                  {row.map((def) => {
                    const modClass =
                      def.isModifier === 'shift'
                        ? modButtonClass(shiftState)
                        : def.isModifier === 'caps' && capsOn
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200 font-semibold'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-100 hover:bg-zinc-800 active:bg-emerald-500 active:text-zinc-950';

                    return (
                      <button
                        key={def.id}
                        type="button"
                        onClick={() => triggerKey(def)}
                        style={{ height: `${keyHeight}px` }}
                        className={`flex flex-1 items-center justify-center rounded-md border px-1 font-mono text-[10.5px] transition-colors sm:text-xs ${
                          def.widthClass || 'min-w-[20px]'
                        } ${modClass}`}
                      >
                        {renderKeyLabel(def)}
                      </button>
                    );
                  })}
                </div>
              ))}

              {/* Row 6: Control, Win, Alt, Spacebar, AltGr, Home, End, PgUp, PgDn, Arrow Keys */}
              <div className="flex min-w-[332px] items-center gap-1">
                <button
                  type="button"
                  onClick={() => cycleModifier('ctrl', ctrlState, setCtrlState)}
                  style={{ height: `${keyHeight}px` }}
                  className={`flex min-w-[38px] items-center justify-center rounded-md border px-1.5 font-mono text-[10.5px] sm:text-xs ${modButtonClass(ctrlState)}`}
                  title="Tap to latch, double-tap to lock"
                >
                  Ctrl
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticPulse();
                    if (winState === 'off') {
                      setWinState('latched');
                      onHardwareKey({
                        key: 'Meta',
                        code: 'MetaLeft',
                        keyCode: 91,
                        ctrlKey: isCtrlActive,
                        altKey: isAltActive,
                        shiftKey: isShiftActive,
                        metaKey: true,
                      });
                    } else {
                      setWinState('off');
                    }
                  }}
                  style={{ height: `${keyHeight}px` }}
                  className={`flex min-w-[36px] items-center justify-center rounded-md border px-1.5 font-mono text-[10.5px] sm:text-xs ${modButtonClass(winState)}`}
                  title="Windows Key / Start Menu"
                >
                  Win
                </button>
                <button
                  type="button"
                  onClick={() => cycleModifier('alt', altState, setAltState)}
                  style={{ height: `${keyHeight}px` }}
                  className={`flex min-w-[34px] items-center justify-center rounded-md border px-1.5 font-mono text-[10.5px] sm:text-xs ${modButtonClass(altState)}`}
                >
                  Alt
                </button>

                {/* Spacebar */}
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({
                      id: 'space',
                      label: 'Space',
                      key: ' ',
                      code: 'Space',
                      keyCode: 32,
                    })
                  }
                  style={{ height: `${keyHeight}px` }}
                  className="flex min-w-[74px] flex-[3.5] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 font-mono text-[10.5px] text-zinc-400 hover:bg-zinc-800 active:bg-emerald-500 active:text-zinc-950"
                >
                  Space
                </button>

                <button
                  type="button"
                  onClick={() => cycleModifier('alt', altState, setAltState)}
                  style={{ height: `${keyHeight}px` }}
                  className={`hidden min-w-[38px] items-center justify-center rounded-md border px-1 font-mono text-[10px] sm:flex ${modButtonClass(altState)}`}
                >
                  AltGr
                </button>

                {[
                  { id: 'home', label: 'Hm', key: 'Home', code: 'Home', keyCode: 36 },
                  { id: 'end', label: 'End', key: 'End', code: 'End', keyCode: 35 },
                  { id: 'pgup', label: 'PU', key: 'PageUp', code: 'PageUp', keyCode: 33 },
                  { id: 'pgdn', label: 'PD', key: 'PageDown', code: 'PageDown', keyCode: 34 },
                ].map((navKey) => (
                  <button
                    key={navKey.id}
                    type="button"
                    onClick={() => triggerKey(navKey)}
                    style={{ height: `${keyHeight}px` }}
                    className="flex min-w-[26px] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 px-1 font-mono text-[10px] text-zinc-300 active:bg-emerald-500 active:text-zinc-950"
                  >
                    {navKey.label}
                  </button>
                ))}

                {/* Full Arrow Cluster */}
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'left', label: '←', key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 })
                  }
                  style={{ height: `${keyHeight}px` }}
                  className="flex min-w-[28px] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                  aria-label="Left arrow"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'up', label: '↑', key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 })
                  }
                  style={{ height: `${keyHeight}px` }}
                  className="flex min-w-[28px] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                  aria-label="Up arrow"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'down', label: '↓', key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 })
                  }
                  style={{ height: `${keyHeight}px` }}
                  className="flex min-w-[28px] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                  aria-label="Down arrow"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerKey({ id: 'right', label: '→', key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 })
                  }
                  style={{ height: `${keyHeight}px` }}
                  className="flex min-w-[28px] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-200 active:bg-emerald-500 active:text-zinc-950"
                  aria-label="Right arrow"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (floating) {
    return (
      <div style={{ left: `${floatPos.x}px`, top: `${floatPos.y}px` }} className="absolute z-[70]">
        {keyboardShell}
      </div>
    );
  }

  return keyboardShell;
}
