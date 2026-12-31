/**
 * OmniFlow Phase 1 Pure-TS Runtime Error Bus for `webgl_3d`
 *
 * - Zero `three` or React imports.
 * - Deduplicates repeated per-frame errors so 60fps loops never spam UI state.
 * - Keeps a capped ring buffer of recent runtime errors for live display inside
 *   `BlueprintJsonHealthSummary`.
 */

export type Webgl3dRuntimeErrorScope =
  | 'material'
  | 'mesh'
  | 'outline'
  | 'render'
  | 'context'
  | 'assetRef';

export interface Webgl3dRuntimeErrorEntry {
  id: number;
  timestamp: number;
  scope: Webgl3dRuntimeErrorScope;
  shotId?: string;
  itemId?: string;
  message: string;
}

const MAX_RUNTIME_ERRORS = 24;
let nextErrorId = 1;
let errorBuffer: Webgl3dRuntimeErrorEntry[] = [];
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Never let a UI subscriber break the render loop.
    }
  });
}

export function recordWebgl3dRuntimeError(input: {
  scope: Webgl3dRuntimeErrorScope;
  shotId?: string;
  itemId?: string;
  error: unknown;
}): Webgl3dRuntimeErrorEntry {
  const rawMsg =
    input.error instanceof Error
      ? input.error.message || input.error.name
      : typeof input.error === 'string'
        ? input.error
        : String(input.error);
  const message = rawMsg.slice(0, 260);
  const now = Date.now();

  // Deduplicate identical errors already present in the buffer (avoids 60fps flooding)
  const existing = errorBuffer.find(
    (e) =>
      e.scope === input.scope &&
      (e.shotId || '') === (input.shotId || '') &&
      (e.itemId || '') === (input.itemId || '') &&
      e.message === message,
  );
  if (existing) {
    existing.timestamp = now;
    return existing;
  }

  const entry: Webgl3dRuntimeErrorEntry = {
    id: nextErrorId++,
    timestamp: now,
    scope: input.scope,
    ...(input.shotId ? { shotId: input.shotId } : {}),
    ...(input.itemId ? { itemId: input.itemId } : {}),
    message,
  };

  errorBuffer = [...errorBuffer.slice(-(MAX_RUNTIME_ERRORS - 1)), entry];
  notifyListeners();
  return entry;
}

export function getWebgl3dRuntimeErrors(): ReadonlyArray<Webgl3dRuntimeErrorEntry> {
  return errorBuffer;
}

export function clearWebgl3dRuntimeErrors(): void {
  if (errorBuffer.length === 0) return;
  errorBuffer = [];
  notifyListeners();
}

export function subscribeWebgl3dRuntimeErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
