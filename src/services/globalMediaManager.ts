/**
 * OmniFlow Strict Global Single-Active-Player & Viewport Auto-Pause Manager
 *
 * Exposed globally as `window.__omniMediaManager`.
 * Guarantees:
 *  1. User-Click Play Only (Zero Auto-Play): strips `autoplay` from all DOM <video> and <audio>.
 *  2. Single-Active-Player Rule: playing any <audio>, <video>, AudioContext, or speechSynthesis
 *     immediately pauses/stops every other active player across the app.
 *  3. Viewport Auto-Pause (IntersectionObserver, threshold: 0.25): any playing media pauses
 *     the moment it scrolls out of view.
 *  4. Tab Switch, Page Hide & Unmount Auto-Pause: pauses all media on OmniFlow tab switch,
 *     browser visibilitychange/pagehide, or element removal.
 */

export interface RegisteredAudioContextEntry {
  ctx: AudioContext;
  stopFn?: () => void;
  container?: Element | null;
}

export interface RegisteredMediaOptions {
  /** Optional visible container element to observe for viewport scrolling (ideal for detached `new Audio()` players). */
  observeElement?: Element | null;
  /** Optional callback invoked whenever this player is auto-paused by the manager. */
  onAutoPause?: () => void;
}

export interface OmniMediaManager {
  init: () => void;
  register: (el: HTMLMediaElement, opts?: RegisteredMediaOptions) => () => void;
  unregister: (el: HTMLMediaElement) => void;
  registerAudioContext: (
    ctx: AudioContext,
    stopFn?: () => void,
    container?: Element | null,
  ) => () => void;
  unregisterAudioContext: (ctx: AudioContext) => void;
  notifyPlay: (source: HTMLMediaElement | AudioContext | 'speech') => void;
  pauseAll: (except?: HTMLMediaElement | AudioContext | 'speech') => void;
  getActiveCount: () => number;
}

declare global {
  interface Window {
    __omniMediaManager?: OmniMediaManager;
  }
}

function isInternalCaptureNode(el: HTMLMediaElement): boolean {
  return el.dataset?.omniInternalCapture === 'true';
}

function createOmniMediaManager(): OmniMediaManager {
  let initialized = false;
  const mediaElements = new Set<HTMLMediaElement>();
  const mediaCallbacks = new WeakMap<HTMLMediaElement, () => void>();
  const observedTargetToMedia = new WeakMap<Element, Set<HTMLMediaElement>>();
  const mediaToObservedTarget = new WeakMap<HTMLMediaElement, Element>();
  const audioContexts = new Map<AudioContext, RegisteredAudioContextEntry>();
  let intersectionObserver: IntersectionObserver | null = null;
  let mutationObserver: MutationObserver | null = null;

  const pauseMediaSafely = (el: HTMLMediaElement) => {
    if (isInternalCaptureNode(el)) return;
    try {
      if (!el.paused) {
        el.pause();
      }
      const cb = mediaCallbacks.get(el);
      if (cb) cb();
    } catch {
      // ignore detached media errors
    }
  };

  const stripAutoPlay = (el: HTMLMediaElement) => {
    if (isInternalCaptureNode(el)) return;
    try {
      if (el.autoplay) {
        el.autoplay = false;
      }
      if (el.hasAttribute('autoplay')) {
        el.removeAttribute('autoplay');
      }
    } catch {
      // ignore
    }
  };

  const ensureIntersectionObserver = (): IntersectionObserver | null => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return null;
    }
    if (!intersectionObserver) {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const outOfView = !entry.isIntersecting || entry.intersectionRatio < 0.25;
            if (!outOfView) continue;

            // 1. Check direct <audio>/<video> elements mapped to this observed node
            const linked = observedTargetToMedia.get(entry.target);
            if (linked) {
              linked.forEach((mediaEl) => {
                if (!mediaEl.paused) {
                  pauseMediaSafely(mediaEl);
                }
              });
            }

            // 2. Check AudioContexts anchored to this container
            audioContexts.forEach((ctxEntry) => {
              if (ctxEntry.container === entry.target && ctxEntry.ctx.state === 'running') {
                try {
                  if (ctxEntry.stopFn) {
                    ctxEntry.stopFn();
                  } else {
                    void ctxEntry.ctx.suspend().catch(() => {});
                  }
                } catch {
                  // ignore
                }
              }
            });
          }
        },
        { threshold: [0, 0.25] },
      );
    }
    return intersectionObserver;
  };

  const attachObserverForMedia = (el: HTMLMediaElement, observeElement?: Element | null) => {
    if (isInternalCaptureNode(el)) return;
    const io = ensureIntersectionObserver();
    if (!io) return;

    // Pick the best visible element to track in viewport (explicit container or the element itself)
    const target: Element | null =
      observeElement ||
      (el.isConnected && !el.classList.contains('hidden') ? el : el.parentElement);

    if (!target) return;

    const prevTarget = mediaToObservedTarget.get(el);
    if (prevTarget && prevTarget !== target) {
      const prevSet = observedTargetToMedia.get(prevTarget);
      if (prevSet) {
        prevSet.delete(el);
        if (prevSet.size === 0) {
          io.unobserve(prevTarget);
        }
      }
    }

    let set = observedTargetToMedia.get(target);
    if (!set) {
      set = new Set<HTMLMediaElement>();
      observedTargetToMedia.set(target, set);
    }
    set.add(el);
    mediaToObservedTarget.set(el, target);
    io.observe(target);
  };

  const unregister = (el: HTMLMediaElement) => {
    mediaElements.delete(el);
    const target = mediaToObservedTarget.get(el);
    if (target) {
      const set = observedTargetToMedia.get(target);
      if (set) {
        set.delete(el);
        if (set.size === 0 && intersectionObserver) {
          intersectionObserver.unobserve(target);
        }
      }
      mediaToObservedTarget.delete(el);
    }
  };

  const register = (el: HTMLMediaElement, opts?: RegisteredMediaOptions): (() => void) => {
    if (isInternalCaptureNode(el)) {
      return () => {};
    }
    stripAutoPlay(el);
    mediaElements.add(el);
    if (opts?.onAutoPause) {
      mediaCallbacks.set(el, opts.onAutoPause);
    }
    attachObserverForMedia(el, opts?.observeElement);
    return () => {
      pauseMediaSafely(el);
      unregister(el);
    };
  };

  const unregisterAudioContext = (ctx: AudioContext) => {
    const entry = audioContexts.get(ctx);
    if (entry?.container && intersectionObserver) {
      // Only unobserve if no media element is also observing it
      const linked = observedTargetToMedia.get(entry.container);
      if (!linked || linked.size === 0) {
        intersectionObserver.unobserve(entry.container);
      }
    }
    audioContexts.delete(ctx);
  };

  const registerAudioContext = (
    ctx: AudioContext,
    stopFn?: () => void,
    container?: Element | null,
  ): (() => void) => {
    audioContexts.set(ctx, { ctx, stopFn, container });
    if (container) {
      const io = ensureIntersectionObserver();
      io?.observe(container);
    }
    return () => {
      unregisterAudioContext(ctx);
    };
  };

  const pauseAll = (except?: HTMLMediaElement | AudioContext | 'speech') => {
    // 1. Pause all registered & DOM <audio>/<video> elements except `except`
    const allDomMedia =
      typeof document !== 'undefined'
        ? Array.from(document.querySelectorAll<HTMLMediaElement>('audio, video'))
        : [];
    const combined = new Set<HTMLMediaElement>([...mediaElements, ...allDomMedia]);

    combined.forEach((el) => {
      if (el === except) return;
      if (isInternalCaptureNode(el)) return;
      pauseMediaSafely(el);
    });

    // 2. Suspend / stop all registered AudioContexts except `except`
    audioContexts.forEach((entry, ctx) => {
      if (ctx === except) return;
      try {
        if (entry.stopFn) {
          entry.stopFn();
        } else if (ctx.state === 'running') {
          void ctx.suspend().catch(() => {});
        }
      } catch {
        // ignore
      }
    });

    // 3. Cancel active speechSynthesis unless `except === 'speech'`
    if (
      except !== 'speech' &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    }
  };

  const notifyPlay = (source: HTMLMediaElement | AudioContext | 'speech') => {
    if (source instanceof HTMLMediaElement) {
      if (isInternalCaptureNode(source)) return;
      if (!mediaElements.has(source)) {
        register(source);
      }
    }
    pauseAll(source);
  };

  const scanNodeForMedia = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node instanceof HTMLMediaElement) {
      register(node);
      return;
    }
    node.querySelectorAll<HTMLMediaElement>('audio, video').forEach((el) => {
      register(el);
    });
  };

  const cleanupRemovedNode = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node instanceof HTMLMediaElement) {
      pauseMediaSafely(node);
      unregister(node);
      return;
    }
    node.querySelectorAll<HTMLMediaElement>('audio, video').forEach((el) => {
      pauseMediaSafely(el);
      unregister(el);
    });
  };

  const init = () => {
    if (initialized || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    initialized = true;

    // 1. Scan any existing <audio>/<video> elements
    document.querySelectorAll<HTMLMediaElement>('audio, video').forEach((el) => {
      register(el);
    });

    // 2. Global capture-phase 'play' listener enforces Single-Active-Player across the entire DOM
    document.addEventListener(
      'play',
      (evt) => {
        const target = evt.target;
        if (target instanceof HTMLMediaElement && !isInternalCaptureNode(target)) {
          notifyPlay(target);
        }
      },
      true,
    );

    // 3. Auto-pause on browser tab hide, minimize, or navigation away
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pauseAll();
      }
    });
    window.addEventListener('pagehide', () => {
      pauseAll();
    });

    // 4. MutationObserver automatically tracks newly mounted media and pauses unmounted media
    if (typeof MutationObserver !== 'undefined' && document.body) {
      mutationObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          m.addedNodes.forEach(scanNodeForMedia);
          m.removedNodes.forEach(cleanupRemovedNode);
        }
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }
  };

  const getActiveCount = (): number => {
    let count = 0;
    mediaElements.forEach((el) => {
      if (!el.paused && !el.ended && !isInternalCaptureNode(el)) {
        count += 1;
      }
    });
    audioContexts.forEach((_, ctx) => {
      if (ctx.state === 'running') count += 1;
    });
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking) count += 1;
      } catch {
        // ignore
      }
    }
    return count;
  };

  return {
    init,
    register,
    unregister,
    registerAudioContext,
    unregisterAudioContext,
    notifyPlay,
    pauseAll,
    getActiveCount,
  };
}

export const globalMediaManager: OmniMediaManager =
  typeof window !== 'undefined' && window.__omniMediaManager
    ? window.__omniMediaManager
    : createOmniMediaManager();

if (typeof window !== 'undefined') {
  window.__omniMediaManager = globalMediaManager;
}
