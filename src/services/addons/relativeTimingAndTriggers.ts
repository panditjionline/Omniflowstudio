/**
 * OmniFlow Phase 5A Pure-TypeScript Relative Timing & Word-Level Action Triggers.
 *
 * Features:
 * 1. Declarative anchor-based `relativeTiming` resolver:
 *    - `"after:<id>"`
 *    - `"after:<id> + <sec>s"` / `"after:<id> - <sec>s"` (optional `s` suffix)
 *    - `"with:<id>"` (same start as `<id>`, optional `± <sec>s`)
 *    - `"end:<id>"` (aligns end with `<id>.end`, optional `± <sec>s`)
 *    - Cycle & missing-ref detection with deterministic sequential fallback + warnings.
 * 2. Opt-in structured `atWord` target (`{ turnId?, wordIndex?, matchText?, offsetSec? }`)
 *    while preserving plain string `atWord` 100% identically.
 *    Unicode-safe normalization supports Hindi/Devanagari matras (`\p{M}`) & Hinglish.
 * 3. Shot-level `wordTriggers[]` (max `16`/shot) returning deterministic trigger
 *    activations for characters (expressions/gestures), camera punch, particles, sfx,
 *    and 3D mesh pulse scaling — zero per-frame heap allocations in evaluator.
 *
 * STRICT RULES:
 * - ZERO `three` runtime or type imports.
 * - Strict 6-digit `#RRGGBB` hex colors with separate numeric `opacity` (`0..1`).
 * - 100% opt-in: omitting `start`/`end`/`wordTriggers` leaves legacy scenes untouched.
 */

import { clampNumeric, isFiniteNumber, sanitizeStrictHex6 } from './webgl3d/overrideResolver';

export const OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT = 16;

// ============================================================================
// 1. Relative / Anchor-Based Timing Resolver
// ============================================================================

export type RelativeAnchorOp = 'after' | 'with' | 'end';

export interface ParsedRelativeAnchor {
  op: RelativeAnchorOp;
  targetId: string;
  offsetSec: number;
}

export interface RelativeTimingInputItem {
  id?: string;
  durationSec?: number;
  start?: string | number;
  end?: string | number;
}

export interface ResolvedRelativeTimingItem {
  index: number;
  id: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  usedFallback: boolean;
}

export interface RelativeTimingWarning {
  index: number;
  id: string;
  field: 'start' | 'end';
  expression: string;
  reason: 'missing_ref' | 'cycle' | 'invalid_syntax';
  message: string;
}

export interface RelativeTimingResolution {
  items: ResolvedRelativeTimingItem[];
  warnings: RelativeTimingWarning[];
  totalDurationSec: number;
}

const ANCHOR_EXPR_RE = /^(after|with|end)\s*:\s*([A-Za-z0-9_.\-]+)(?:\s*([+-])\s*(\d+(?:\.\d+)?)\s*s?)?$/i;

export function parseRelativeAnchorExpression(raw: unknown): ParsedRelativeAnchor | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = ANCHOR_EXPR_RE.exec(trimmed);
  if (!match) return null;
  const op = match[1].toLowerCase() as RelativeAnchorOp;
  const targetId = match[2];
  let offsetSec = 0;
  if (match[3] && match[4]) {
    const mag = parseFloat(match[4]);
    if (Number.isFinite(mag)) {
      offsetSec = match[3] === '-' ? -mag : mag;
    }
  }
  return {
    op,
    targetId,
    offsetSec: clampNumeric(offsetSec, -60, 600),
  };
}

function getSafeDuration(raw: unknown): number {
  return isFiniteNumber(raw) && raw > 0 ? clampNumeric(raw, 0.05, 600) : 3.0;
}

/**
 * Resolves a list of timeline items (shots, cues, or dialogue segments) with optional
 * declarative anchor expressions (`start` / `end`).
 *
 * Guarantees:
 * - Never throws on cycles, self-references, or dangling IDs.
 * - Items without anchor expressions resolve identically to sequential placement.
 * - Always produces `startSec >= 0` and `endSec >= startSec + 0.05`.
 */
export function resolveRelativeTimeline(
  inputs: readonly RelativeTimingInputItem[],
): RelativeTimingResolution {
  const warnings: RelativeTimingWarning[] = [];
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return { items: [], warnings, totalDurationSec: 0 };
  }

  const ids: string[] = inputs.map((item, idx) =>
    typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `item_${idx}`,
  );
  const idToIndex = new Map<string, number>();
  for (let i = 0; i < ids.length; i++) {
    if (!idToIndex.has(ids[i])) {
      idToIndex.set(ids[i], i);
    }
  }

  // Sequential baseline guarantees deterministic fallback for every item.
  const seqStarts: number[] = new Array(inputs.length);
  const seqEnds: number[] = new Array(inputs.length);
  let cursor = 0;
  for (let i = 0; i < inputs.length; i++) {
    const dur = getSafeDuration(inputs[i]?.durationSec);
    seqStarts[i] = cursor;
    seqEnds[i] = cursor + dur;
    cursor = seqEnds[i];
  }

  const resolvedStart = new Array<number>(inputs.length).fill(0);
  const resolvedEnd = new Array<number>(inputs.length).fill(0);
  const usedFallback = new Array<boolean>(inputs.length).fill(false);
  // 0 = unvisited, 1 = visiting, 2 = resolved
  const visitState = new Uint8Array(inputs.length);
  const warnedKeys = new Set<string>();

  const pushWarningOnce = (w: RelativeTimingWarning) => {
    const k = `${w.index}:${w.field}:${w.reason}:${w.expression}`;
    if (!warnedKeys.has(k)) {
      warnedKeys.add(k);
      warnings.push(w);
    }
  };

  const resolveItem = (idx: number): void => {
    if (visitState[idx] === 2) return;
    if (visitState[idx] === 1) return;
    visitState[idx] = 1;

    const item = inputs[idx];
    const id = ids[idx];
    const baseDur = getSafeDuration(item?.durationSec);
    let startSec = seqStarts[idx];
    let hasExplicitStart = false;
    let fallbackHit = false;

    // 1. Resolve `start`
    if (isFiniteNumber(item?.start)) {
      startSec = Math.max(0, item.start);
      hasExplicitStart = true;
    } else if (typeof item?.start === 'string' && item.start.trim()) {
      const expr = item.start.trim();
      const parsed = parseRelativeAnchorExpression(expr);
      if (!parsed) {
        fallbackHit = true;
        pushWarningOnce({
          index: idx,
          id,
          field: 'start',
          expression: expr,
          reason: 'invalid_syntax',
          message: `Invalid relative timing expression "${expr}" on "${id}.start"; fell back to sequential start (${seqStarts[idx].toFixed(2)}s).`,
        });
      } else {
        const refIdx = idToIndex.get(parsed.targetId);
        if (refIdx === undefined) {
          fallbackHit = true;
          pushWarningOnce({
            index: idx,
            id,
            field: 'start',
            expression: expr,
            reason: 'missing_ref',
            message: `Missing anchor "${parsed.targetId}" on "${id}.start"; fell back to sequential start (${seqStarts[idx].toFixed(2)}s).`,
          });
        } else if (refIdx === idx || visitState[refIdx] === 1) {
          fallbackHit = true;
          pushWarningOnce({
            index: idx,
            id,
            field: 'start',
            expression: expr,
            reason: 'cycle',
            message: `Cyclic timing reference "${parsed.targetId}" on "${id}.start"; fell back to sequential start (${seqStarts[idx].toFixed(2)}s).`,
          });
        } else {
          resolveItem(refIdx);
          if (parsed.op === 'after') {
            startSec = Math.max(0, resolvedEnd[refIdx] + parsed.offsetSec);
          } else if (parsed.op === 'with') {
            startSec = Math.max(0, resolvedStart[refIdx] + parsed.offsetSec);
          } else {
            // `end:<id>` on `start` places start relative to reference end
            startSec = Math.max(0, resolvedEnd[refIdx] + parsed.offsetSec);
          }
          hasExplicitStart = true;
        }
      }
    }

    // 2. Resolve `end`
    let endSec = startSec + baseDur;
    if (isFiniteNumber(item?.end)) {
      endSec = Math.max(startSec + 0.05, item.end);
    } else if (typeof item?.end === 'string' && item.end.trim()) {
      const expr = item.end.trim();
      const parsed = parseRelativeAnchorExpression(expr);
      if (!parsed) {
        fallbackHit = true;
        pushWarningOnce({
          index: idx,
          id,
          field: 'end',
          expression: expr,
          reason: 'invalid_syntax',
          message: `Invalid relative timing expression "${expr}" on "${id}.end"; fell back to duration (${baseDur.toFixed(2)}s).`,
        });
      } else {
        const refIdx = idToIndex.get(parsed.targetId);
        if (refIdx === undefined) {
          fallbackHit = true;
          pushWarningOnce({
            index: idx,
            id,
            field: 'end',
            expression: expr,
            reason: 'missing_ref',
            message: `Missing anchor "${parsed.targetId}" on "${id}.end"; fell back to duration (${baseDur.toFixed(2)}s).`,
          });
        } else if (refIdx === idx || visitState[refIdx] === 1) {
          fallbackHit = true;
          pushWarningOnce({
            index: idx,
            id,
            field: 'end',
            expression: expr,
            reason: 'cycle',
            message: `Cyclic timing reference "${parsed.targetId}" on "${id}.end"; fell back to duration (${baseDur.toFixed(2)}s).`,
          });
        } else {
          resolveItem(refIdx);
          const anchorTime =
            parsed.op === 'with'
              ? resolvedStart[refIdx] + parsed.offsetSec
              : resolvedEnd[refIdx] + parsed.offsetSec;
          const targetEnd = Math.max(0.05, anchorTime);
          if (hasExplicitStart) {
            endSec = Math.max(startSec + 0.05, targetEnd);
          } else {
            endSec = Math.max(0.05, targetEnd);
            startSec = Math.max(0, endSec - baseDur);
            if (endSec < startSec + 0.05) {
              endSec = startSec + 0.05;
            }
          }
        }
      }
    }

    resolvedStart[idx] = startSec;
    resolvedEnd[idx] = Math.max(startSec + 0.05, endSec);
    usedFallback[idx] = fallbackHit;
    visitState[idx] = 2;
  };

  for (let i = 0; i < inputs.length; i++) {
    resolveItem(i);
  }

  let totalDurationSec = 0;
  const items: ResolvedRelativeTimingItem[] = inputs.map((_, idx) => {
    if (resolvedEnd[idx] > totalDurationSec) totalDurationSec = resolvedEnd[idx];
    return {
      index: idx,
      id: ids[idx],
      startSec: resolvedStart[idx],
      endSec: resolvedEnd[idx],
      durationSec: resolvedEnd[idx] - resolvedStart[idx],
      usedFallback: usedFallback[idx],
    };
  });

  return { items, warnings, totalDurationSec };
}

// ============================================================================
// 2. Structured `atWord` & Word-Level Action Triggers (`wordTriggers[]`)
// ============================================================================

export interface StructuredAtWordSpec {
  turnId?: string;
  wordIndex?: number;
  matchText?: string;
  offsetSec?: number;
}

export type AtWordSpec = string | StructuredAtWordSpec;

export interface WordTimestampLike {
  word?: string;
  text?: string;
  startSec?: number;
  startNorm?: number;
  t?: number;
  turnId?: string;
}

export interface DialogueTurnTimingLike {
  id?: string;
  turnId?: string;
  text?: string;
  startSec?: number;
  durationSec?: number;
}

export interface StructuredWordTriggerContext {
  narration?: string;
  durationSec?: number;
  wordTimestamps?: readonly WordTimestampLike[];
  dialogueTurns?: readonly DialogueTurnTimingLike[];
}

export type WordTriggerTargetType = 'character' | 'camera' | 'particles' | 'sfx' | 'mesh';

export interface WordTriggerActionSpec {
  expression?: string;
  gesture?: string;
  cameraPunch?: number;
  particleBurst?: boolean;
  pulseScale?: number;
  durationSec?: number;
  opacity?: number;
  color?: string;
  sfx?: string;
}

export interface WordTriggerSpec {
  id?: string;
  atWord: AtWordSpec;
  target: WordTriggerTargetType;
  targetId?: string;
  action: WordTriggerActionSpec;
}

export interface NormalizedWordTrigger {
  id: string;
  atWord: AtWordSpec;
  resolvedT: number;
  durationSec: number;
  target: WordTriggerTargetType;
  targetId: string | null;
  expression: string | null;
  gesture: string | null;
  cameraPunch: number;
  particleBurst: boolean;
  pulseScale: number;
  opacity: number | null;
  color: string | null;
  sfx: string | null;
}

/**
 * Unicode-safe token normalizer supporting Hindi/Devanagari matras (`\p{M}`) and Hinglish.
 */
export function normalizeUnicodeWordToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
}

function getSafeDurationSec(ctx?: StructuredWordTriggerContext): number {
  return isFiniteNumber(ctx?.durationSec) && ctx!.durationSec! > 0
    ? Math.max(0.25, ctx!.durationSec!)
    : 4;
}

function entryToNormalizedT(entry: WordTimestampLike, durationSec: number): number | null {
  if (isFiniteNumber(entry.startNorm)) {
    return clampNumeric(entry.startNorm, 0, 1);
  }
  if (isFiniteNumber(entry.t)) {
    const val = entry.t > 1 && entry.t <= 100 ? entry.t / 100 : entry.t;
    return clampNumeric(val, 0, 1);
  }
  if (isFiniteNumber(entry.startSec)) {
    return clampNumeric(entry.startSec / durationSec, 0, 1);
  }
  return null;
}

/**
 * Resolves a string OR structured `{ turnId?, wordIndex?, matchText?, offsetSec? }` `atWord`
 * specification into normalized shot progress `t` (`0..1`).
 * Never throws; gracefully returns `0` when unmatched.
 */
export function resolveStructuredAtWordNormalizedT(
  atWord: AtWordSpec | undefined,
  ctx?: StructuredWordTriggerContext,
): number {
  if (atWord === undefined || atWord === null) return 0;

  const durationSec = getSafeDurationSec(ctx);

  // Convert string form to normalized structured lookup (identical semantics to legacy string atWord)
  const spec: StructuredAtWordSpec =
    typeof atWord === 'string'
      ? { matchText: atWord }
      : typeof atWord === 'object'
        ? atWord
        : {};

  const turnId = typeof spec.turnId === 'string' && spec.turnId.trim() ? spec.turnId.trim() : null;
  const offsetSec = isFiniteNumber(spec.offsetSec) ? clampNumeric(spec.offsetSec, -10, 30) : 0;
  const offsetNorm = offsetSec / durationSec;
  const hasWordIndex = isFiniteNumber(spec.wordIndex) && spec.wordIndex >= 0;
  const targetIdx = hasWordIndex ? Math.floor(spec.wordIndex!) : -1;

  const matchTextRaw = typeof spec.matchText === 'string' ? spec.matchText.trim() : '';
  const targetTokens = matchTextRaw
    ? matchTextRaw.split(/\s+/).map(normalizeUnicodeWordToken).filter(Boolean)
    : [];

  let baseT: number | null = null;

  // 1. Check exact wordTimestamps[] (scoped by turnId when provided and tagged)
  if (Array.isArray(ctx?.wordTimestamps) && ctx!.wordTimestamps!.length > 0) {
    const allEntries = ctx!.wordTimestamps!;
    const hasTurnTags = turnId
      ? allEntries.some((e) => typeof e?.turnId === 'string' && e.turnId.trim() === turnId)
      : false;
    const entries =
      turnId && hasTurnTags
        ? allEntries.filter((e) => typeof e?.turnId === 'string' && e.turnId.trim() === turnId)
        : allEntries;

    if (targetTokens.length > 0) {
      const normEntries = entries.map((e) =>
        normalizeUnicodeWordToken(String(e?.word ?? e?.text ?? '')),
      );
      for (let i = 0; i <= normEntries.length - targetTokens.length; i++) {
        let matched = true;
        for (let k = 0; k < targetTokens.length; k++) {
          if (normEntries[i + k] !== targetTokens[k]) {
            matched = false;
            break;
          }
        }
        if (matched) {
          baseT = entryToNormalizedT(entries[i], durationSec);
          break;
        }
      }
    } else if (hasWordIndex && targetIdx < entries.length) {
      baseT = entryToNormalizedT(entries[targetIdx], durationSec);
    }
  }

  // 2. Check dialogueTurns[] if turnId was specified and timestamp lookup did not resolve
  if (baseT === null && turnId && Array.isArray(ctx?.dialogueTurns) && ctx!.dialogueTurns!.length > 0) {
    let accSec = 0;
    const totalTurns = ctx!.dialogueTurns!.length;
    for (let ti = 0; ti < totalTurns; ti++) {
      const turn = ctx!.dialogueTurns![ti];
      const tid = String(turn?.id ?? turn?.turnId ?? '').trim();
      const turnDur = isFiniteNumber(turn?.durationSec) && turn!.durationSec! > 0
        ? turn!.durationSec!
        : durationSec / totalTurns;
      const turnStart = isFiniteNumber(turn?.startSec) ? turn!.startSec! : accSec;
      if (tid === turnId) {
        const turnTokens = String(turn?.text ?? '')
          .replace(/<[^>]*>/g, ' ')
          .split(/\s+/)
          .map(normalizeUnicodeWordToken)
          .filter(Boolean);
        let localFrac = 0;
        if (targetTokens.length > 0 && turnTokens.length > 0) {
          for (let i = 0; i <= turnTokens.length - targetTokens.length; i++) {
            let matched = true;
            for (let k = 0; k < targetTokens.length; k++) {
              if (turnTokens[i + k] !== targetTokens[k]) {
                matched = false;
                break;
              }
            }
            if (matched) {
              localFrac = turnTokens.length <= 1 ? 0 : i / turnTokens.length;
              break;
            }
          }
        } else if (hasWordIndex && turnTokens.length > 0) {
          const clampedIdx = Math.min(targetIdx, turnTokens.length - 1);
          localFrac = turnTokens.length <= 1 ? 0 : clampedIdx / turnTokens.length;
        }
        baseT = clampNumeric((turnStart + localFrac * turnDur) / durationSec, 0, 1);
        break;
      }
      accSec = turnStart + turnDur;
    }
  }

  // 3. Fallback to shot narration token index
  if (baseT === null) {
    const narration = typeof ctx?.narration === 'string' ? ctx.narration : '';
    const narTokens = narration
      .replace(/<[^>]*>/g, ' ')
      .split(/\s+/)
      .map(normalizeUnicodeWordToken)
      .filter(Boolean);

    if (narTokens.length > 0) {
      if (targetTokens.length > 0) {
        for (let i = 0; i <= narTokens.length - targetTokens.length; i++) {
          let matched = true;
          for (let k = 0; k < targetTokens.length; k++) {
            if (narTokens[i + k] !== targetTokens[k]) {
              matched = false;
              break;
            }
          }
          if (matched) {
            baseT = narTokens.length <= 1 ? 0 : clampNumeric(i / narTokens.length, 0, 1);
            break;
          }
        }
      } else if (hasWordIndex) {
        const clampedIdx = Math.min(targetIdx, narTokens.length - 1);
        baseT = narTokens.length <= 1 ? 0 : clampNumeric(clampedIdx / narTokens.length, 0, 1);
      }
    }
  }

  if (baseT === null) {
    return 0;
  }

  return clampNumeric(baseT + offsetNorm, 0, 1);
}

const VALID_TRIGGER_TARGETS = new Set<WordTriggerTargetType>([
  'character',
  'camera',
  'particles',
  'sfx',
  'mesh',
]);

/**
 * Normalizes and caps shot-level `wordTriggers[]` (max `16`/shot).
 * Enforces strict 6-digit `#RRGGBB` hex colors and separate numeric `opacity` (`0..1`).
 */
export function normalizeWordTriggers(
  raw: unknown,
  ctx?: StructuredWordTriggerContext,
): NormalizedWordTrigger[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: NormalizedWordTrigger[] = [];

  for (let i = 0; i < raw.length && out.length < OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<WordTriggerSpec>;
    const rawTarget = typeof rec.target === 'string' ? rec.target.trim().toLowerCase() : '';
    if (!VALID_TRIGGER_TARGETS.has(rawTarget as WordTriggerTargetType)) continue;
    const target = rawTarget as WordTriggerTargetType;

    const action = rec.action && typeof rec.action === 'object' ? rec.action : {};
    const atWord = rec.atWord;
    if (
      typeof atWord !== 'string' &&
      (!atWord || typeof atWord !== 'object' || Array.isArray(atWord))
    ) {
      continue;
    }

    const durationSec = clampNumeric(
      isFiniteNumber(action.durationSec) ? action.durationSec : 0.45,
      0.1,
      2.0,
    );
    const resolvedT = resolveStructuredAtWordNormalizedT(atWord, ctx);

    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `trigger_${i}`,
      atWord,
      resolvedT,
      durationSec,
      target,
      targetId:
        typeof rec.targetId === 'string' && rec.targetId.trim() ? rec.targetId.trim() : null,
      expression:
        typeof action.expression === 'string' && action.expression.trim()
          ? action.expression.trim()
          : null,
      gesture:
        typeof action.gesture === 'string' && action.gesture.trim()
          ? action.gesture.trim()
          : null,
      cameraPunch: clampNumeric(
        isFiniteNumber(action.cameraPunch) ? action.cameraPunch : 0,
        0,
        0.4,
      ),
      particleBurst: action.particleBurst === true,
      pulseScale: clampNumeric(
        isFiniteNumber(action.pulseScale) ? action.pulseScale : 1,
        0.5,
        2.0,
      ),
      opacity: isFiniteNumber(action.opacity) ? clampNumeric(action.opacity, 0, 1) : null,
      color:
        typeof action.color === 'string' ? sanitizeStrictHex6(action.color, '#FFFFFF') : null,
      sfx: typeof action.sfx === 'string' && action.sfx.trim() ? action.sfx.trim() : null,
    });
  }

  return out;
}

export interface WordTriggerEvalStateOut {
  cameraPunchAdd: number;
  particleBurstActive: boolean;
  meshPulseScale: number;
  activeExpression: string | null;
  activeGesture: string | null;
  activeSfx: string | null;
}

/**
 * Zero-allocation evaluator for normalized `wordTriggers[]` at shot progress `progress` (`0..1`).
 * Writes combined punch/burst/scale/expression/gesture state into `out`.
 */
export function evaluateWordTriggersInto(
  triggers: readonly NormalizedWordTrigger[],
  progress: number,
  durationSec: number,
  out: WordTriggerEvalStateOut,
  targetFilter?: { target?: WordTriggerTargetType; targetId?: string | null },
): WordTriggerEvalStateOut {
  out.cameraPunchAdd = 0;
  out.particleBurstActive = false;
  out.meshPulseScale = 1;
  out.activeExpression = null;
  out.activeGesture = null;
  out.activeSfx = null;

  if (!Array.isArray(triggers) || triggers.length === 0) return out;
  const p = isFiniteNumber(progress) ? clampNumeric(progress, 0, 1) : 0;
  const safeDur = isFiniteNumber(durationSec) && durationSec > 0 ? Math.max(0.25, durationSec) : 4;

  for (let i = 0; i < triggers.length; i++) {
    const tr = triggers[i];
    if (targetFilter?.target && tr.target !== targetFilter.target) continue;
    if (
      targetFilter?.targetId !== undefined &&
      targetFilter.targetId !== null &&
      tr.targetId !== null &&
      tr.targetId !== targetFilter.targetId
    ) {
      continue;
    }

    const spanNorm = Math.min(1, Math.max(0.01, tr.durationSec / safeDur));
    const elapsed = p - tr.resolvedT;
    if (elapsed < 0 || elapsed > spanNorm) continue;

    // Smooth attack-decay envelope (0 -> 1 -> 0)
    const u = elapsed / spanNorm;
    const env = Math.sin(u * Math.PI);

    if (tr.target === 'camera' && tr.cameraPunch > 0) {
      const punch = tr.cameraPunch * env;
      if (punch > out.cameraPunchAdd) out.cameraPunchAdd = punch;
    }
    if (tr.target === 'particles' && tr.particleBurst) {
      out.particleBurstActive = true;
    }
    if (tr.target === 'mesh' && tr.pulseScale !== 1) {
      out.meshPulseScale *= 1 + (tr.pulseScale - 1) * env;
    }
    if (tr.target === 'character') {
      if (tr.expression) out.activeExpression = tr.expression;
      if (tr.gesture) out.activeGesture = tr.gesture;
    }
    if (tr.target === 'sfx' && tr.sfx) {
      out.activeSfx = tr.sfx;
    }
  }

  return out;
}
