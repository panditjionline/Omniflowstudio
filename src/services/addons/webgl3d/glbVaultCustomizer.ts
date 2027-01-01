/**
 * OmniFlow Batch 8 Pure-TS Helper: Generic `.GLB` / `vaultAssetId` Customizer
 *
 * - ZERO runtime `three` imports (type-safe & directly testable in Node).
 * - Strictly opt-in: untouched meshes incur zero overhead.
 * - Supports:
 *   - `animationClip` (slow-mo, fast-forward, negative `timeScale` reverse playback, windowing, loop/hold, crossFadeSec)
 *   - `boneOverrides` (post-mixer scale/rotationDeg overrides)
 *   - `morphOverrides` (static sliders, keyframes, and Batch 5 scrub-deterministic `audioDrive` voice lip-sync)
 *   - `materialOverrides` (recolor, clearcoat, glow, opacity, or `canvasMap` descriptor by material/node name)
 *   - `hideNodes` (hide named sub-meshes/accessories)
 *   - `attachToBone` (attach existing `meshId` or another `vaultAssetId` prop to a named bone)
 *   - `nodeEffects` (per-node `clothWave` attachment descriptor)
 *   - `instances` guard (`GLB_INSTANCE_MAX_TRIS = 3000`) for GPU-instanced `.glb` scattering
 */

import {
  AUDIO_DRIVE_SAMPLE_HZ,
  evaluateAudioDriveValue,
  normalizeWebgl3dAudioDrive,
  sampleAudioDriveAtSec,
  type AudioDriveEnvelopes,
  type NormalizedAudioDrive,
  type Webgl3dAudioDriveSpec,
} from './audioDriveHelper';

export const GLB_INSTANCE_MAX_TRIS = 3000;
export const GLB_MAX_ATTACHMENTS = 16;
export const GLB_MAX_BONE_OVERRIDES = 32;
export const GLB_MAX_MORPH_OVERRIDES = 32;
export const GLB_MAX_HIDE_NODES = 64;

export interface GlbAnimationClipSpec {
  name: string;
  timeScale?: number;
  startTime?: number;
  endTime?: number;
  loop?: boolean;
  crossFadeSec?: number;
}

export interface NormalizedGlbAnimationClipSpec {
  name: string;
  timeScale: number;
  startTime: number;
  endTime: number | null;
  loop: boolean;
  crossFadeSec: number;
}

export interface GlbBoneOverrideSpec {
  scale?: [number, number, number];
  rotationDeg?: [number, number, number];
}

export interface GlbMorphKeyframe {
  t?: number;
  atSec?: number;
  value: number;
}

export interface GlbMorphTrackSpec {
  keyframes?: GlbMorphKeyframe[];
  audioDrive?: Webgl3dAudioDriveSpec;
}

export type GlbMorphOverrideInput = number | GlbMorphTrackSpec;

export interface GlbAttachToBoneSpec {
  boneName: string;
  meshId?: string;
  vaultAssetId?: string;
  offset?: [number, number, number];
  rotationDeg?: [number, number, number];
  scale?: number | [number, number, number];
}

export interface NormalizedGlbAttachToBoneSpec {
  boneName: string;
  meshId?: string;
  vaultAssetId?: string;
  offset: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
}

export interface GlbNodeEffectSpec {
  clothWave?: boolean | Record<string, unknown>;
}

export interface GlbVaultCustomizationsSpec {
  animationClip?: GlbAnimationClipSpec;
  boneOverrides?: Record<string, GlbBoneOverrideSpec>;
  morphOverrides?: Record<string, GlbMorphOverrideInput>;
  materialOverrides?: Record<string, Record<string, unknown>>;
  hideNodes?: string[];
  attachToBone?: GlbAttachToBoneSpec[];
  nodeEffects?: Record<string, GlbNodeEffectSpec>;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function toFiniteVec3(raw: unknown, fallback: [number, number, number]): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    const z = Number(raw[2]);
    return [
      Number.isFinite(x) ? x : fallback[0],
      Number.isFinite(y) ? y : fallback[1],
      Number.isFinite(z) ? z : fallback[2],
    ];
  }
  if (isPlainObject(raw)) {
    const x = Number(raw.x);
    const y = Number(raw.y);
    const z = Number(raw.z);
    return [
      Number.isFinite(x) ? x : fallback[0],
      Number.isFinite(y) ? y : fallback[1],
      Number.isFinite(z) ? z : fallback[2],
    ];
  }
  return [fallback[0], fallback[1], fallback[2]];
}

function toScaleVec3(raw: unknown): [number, number, number] {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const s = clamp(raw, 0.001, 100);
    return [s, s, s];
  }
  const v = toFiniteVec3(raw, [1, 1, 1]);
  return [
    Math.abs(v[0]) > 1e-4 ? clamp(v[0], -100, 100) : 1,
    Math.abs(v[1]) > 1e-4 ? clamp(v[1], -100, 100) : 1,
    Math.abs(v[2]) > 1e-4 ? clamp(v[2], -100, 100) : 1,
  ];
}

export function normalizeGlbAnimationClip(
  raw: unknown,
): NormalizedGlbAnimationClipSpec | null {
  if (!isPlainObject(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;
  const rawScale = typeof raw.timeScale === 'number' && Number.isFinite(raw.timeScale) ? raw.timeScale : 1;
  const timeScale = clamp(rawScale, -8, 8);
  const startTime =
    typeof raw.startTime === 'number' && Number.isFinite(raw.startTime) && raw.startTime >= 0
      ? raw.startTime
      : 0;
  const endTime =
    typeof raw.endTime === 'number' && Number.isFinite(raw.endTime) && raw.endTime > startTime
      ? raw.endTime
      : null;
  const loop = raw.loop !== false;
  const crossFadeSec =
    typeof raw.crossFadeSec === 'number' && Number.isFinite(raw.crossFadeSec)
      ? clamp(raw.crossFadeSec, 0, 5)
      : 0;
  return { name, timeScale, startTime, endTime, loop, crossFadeSec };
}

/**
 * Pure seek-deterministic clip time evaluator.
 * Supports:
 * - Slow-mo (`0 < timeScale < 1`)
 * - Fast-forward (`timeScale > 1`)
 * - Reverse playback (`timeScale < 0`, e.g. `enter_car` -> `exit_car`)
 * - Pose hold (`timeScale === 0` or `loop: false` clamped at boundary)
 * - Windowed sub-clip `[startTime, endTime]`
 */
export function evaluateGlbClipTimeSec(
  spec: NormalizedGlbAnimationClipSpec,
  shotTimeSec: number,
  clipDurationSec: number,
): { localTimeSec: number; crossFadeWeight: number } {
  const safeDur = Math.max(0.001, Number.isFinite(clipDurationSec) ? clipDurationSec : 1);
  const winStart = clamp(spec.startTime, 0, Math.max(0, safeDur - 0.001));
  const winEnd = spec.endTime !== null ? clamp(spec.endTime, winStart + 0.001, safeDur) : safeDur;
  const span = Math.max(0.001, winEnd - winStart);
  const t = Math.max(0, Number.isFinite(shotTimeSec) ? shotTimeSec : 0);
  const crossFadeWeight =
    spec.crossFadeSec > 0 ? clamp(t / spec.crossFadeSec, 0, 1) : 1;

  if (spec.timeScale === 0) {
    return { localTimeSec: winStart, crossFadeWeight };
  }

  const scaled = t * spec.timeScale;
  if (spec.timeScale > 0) {
    if (spec.loop) {
      const wrapped = ((scaled % span) + span) % span;
      return { localTimeSec: winStart + wrapped, crossFadeWeight };
    }
    return { localTimeSec: Math.min(winEnd, winStart + scaled), crossFadeWeight };
  }

  // Reverse playback (`timeScale < 0`): starts at winEnd and runs back toward winStart
  const mag = Math.abs(scaled);
  if (spec.loop) {
    const wrapped = ((mag % span) + span) % span;
    const rev = winEnd - wrapped;
    return { localTimeSec: rev < winStart ? winEnd : rev, crossFadeWeight };
  }
  return { localTimeSec: Math.max(winStart, winEnd - mag), crossFadeWeight };
}

export function normalizeGlbBoneOverrides(
  raw: unknown,
): Record<string, { scale?: [number, number, number]; rotationDeg?: [number, number, number] }> {
  const out: Record<string, { scale?: [number, number, number]; rotationDeg?: [number, number, number] }> = {};
  if (!isPlainObject(raw)) return out;
  const entries = Object.entries(raw).slice(0, GLB_MAX_BONE_OVERRIDES);
  for (const [boneName, val] of entries) {
    const key = boneName.trim();
    if (!key || !isPlainObject(val)) continue;
    const rec: { scale?: [number, number, number]; rotationDeg?: [number, number, number] } = {};
    if (val.scale !== undefined) rec.scale = toScaleVec3(val.scale);
    if (val.rotationDeg !== undefined) rec.rotationDeg = toFiniteVec3(val.rotationDeg, [0, 0, 0]);
    if (rec.scale || rec.rotationDeg) out[key] = rec;
  }
  return out;
}

export interface NormalizedMorphOverrideEntry {
  morphName: string;
  staticValue: number | null;
  keyframes: Array<{ t: number | null; atSec: number | null; value: number }>;
  audioDrive: NormalizedAudioDrive | null;
}

export function normalizeGlbMorphOverrides(raw: unknown): NormalizedMorphOverrideEntry[] {
  if (!isPlainObject(raw)) return [];
  const out: NormalizedMorphOverrideEntry[] = [];
  for (const [name, val] of Object.entries(raw).slice(0, GLB_MAX_MORPH_OVERRIDES)) {
    const morphName = name.trim();
    if (!morphName) continue;
    if (typeof val === 'number' && Number.isFinite(val)) {
      out.push({
        morphName,
        staticValue: clamp(val, 0, 1),
        keyframes: [],
        audioDrive: null,
      });
    } else if (isPlainObject(val)) {
      const kfs: Array<{ t: number | null; atSec: number | null; value: number }> = [];
      if (Array.isArray(val.keyframes)) {
        for (const k of val.keyframes) {
          if (!isPlainObject(k) || typeof k.value !== 'number' || !Number.isFinite(k.value)) continue;
          kfs.push({
            t: typeof k.t === 'number' && Number.isFinite(k.t) ? clamp(k.t, 0, 1) : null,
            atSec: typeof k.atSec === 'number' && Number.isFinite(k.atSec) ? Math.max(0, k.atSec) : null,
            value: clamp(k.value, 0, 1),
          });
        }
      }
      const tracks = normalizeWebgl3dAudioDrive(val.audioDrive as Webgl3dAudioDriveSpec | undefined);
      out.push({
        morphName,
        staticValue: null,
        keyframes: kfs,
        audioDrive: tracks.length > 0 ? tracks[0] : null,
      });
    }
  }
  return out;
}

/**
 * Pure deterministic evaluator for morphTarget weight (`0..1`) combining static sliders,
 * keyframe interpolation, and Batch 5 scrub-deterministic `audioDrive` voice lip-sync.
 */
export function evaluateGlbMorphOverrideWeight(
  entry: NormalizedMorphOverrideEntry,
  shotTimeSec: number,
  shotProgress: number,
  durationSec: number,
  audioDriveEnvelopes?: AudioDriveEnvelopes | null,
): number {
  let base = entry.staticValue !== null ? entry.staticValue : 0;

  if (entry.keyframes.length > 0) {
    const safeDur = Math.max(0.001, durationSec || 4.5);
    const pts = entry.keyframes
      .map((kf) => ({
        sec: kf.atSec !== null ? kf.atSec : (kf.t ?? 0) * safeDur,
        val: kf.value,
      }))
      .sort((a, b) => a.sec - b.sec);
    if (shotTimeSec <= pts[0].sec) {
      base = pts[0].val;
    } else if (shotTimeSec >= pts[pts.length - 1].sec) {
      base = pts[pts.length - 1].val;
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (shotTimeSec >= a.sec && shotTimeSec <= b.sec) {
          const u = b.sec > a.sec ? (shotTimeSec - a.sec) / (b.sec - a.sec) : 0;
          base = a.val + (b.val - a.val) * u;
          break;
        }
      }
    }
  }

  if (entry.audioDrive) {
    const hz = audioDriveEnvelopes?.sampleRateHz ?? AUDIO_DRIVE_SAMPLE_HZ;
    const rawEnv =
      entry.audioDrive.source === 'bgm'
        ? audioDriveEnvelopes?.bgm
        : audioDriveEnvelopes?.voice;
    const rawAmp = sampleAudioDriveAtSec(rawEnv, shotTimeSec, hz);
    const driven = evaluateAudioDriveValue(entry.audioDrive, rawAmp);
    // If no keyframes/static value set, audioDrive owns the morph weight directly
    base = entry.keyframes.length === 0 && entry.staticValue === null ? driven : Math.max(base, driven);
  }

  void shotProgress;
  return clamp(base, 0, 1);
}

export function normalizeGlbAttachToBone(raw: unknown): NormalizedGlbAttachToBoneSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: NormalizedGlbAttachToBoneSpec[] = [];
  for (const item of raw.slice(0, GLB_MAX_ATTACHMENTS)) {
    if (!isPlainObject(item)) continue;
    const boneName = typeof item.boneName === 'string' ? item.boneName.trim() : '';
    const meshId = typeof item.meshId === 'string' && item.meshId.trim() ? item.meshId.trim() : undefined;
    const vaultAssetId =
      typeof item.vaultAssetId === 'string' && item.vaultAssetId.trim()
        ? item.vaultAssetId.trim()
        : undefined;
    if (!boneName || (!meshId && !vaultAssetId)) continue;
    out.push({
      boneName,
      ...(meshId ? { meshId } : {}),
      ...(vaultAssetId ? { vaultAssetId } : {}),
      offset: toFiniteVec3(item.offset, [0, 0, 0]),
      rotationDeg: toFiniteVec3(item.rotationDeg, [0, 0, 0]),
      scale: toScaleVec3(item.scale),
    });
  }
  return out;
}

export function normalizeGlbHideNodes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim())
    .slice(0, GLB_MAX_HIDE_NODES);
}

/**
 * Guard for GPU-instanced lightweight `.glb` Vault assets (`<= 3,000` tris).
 */
export function checkGlbInstancingTriangleGuard(triangleCount: number): {
  allowed: boolean;
  reason?: string;
} {
  const tris = Math.max(0, Number.isFinite(triangleCount) ? triangleCount : 0);
  if (tris > GLB_INSTANCE_MAX_TRIS) {
    return {
      allowed: false,
      reason: `GLB has ${tris.toLocaleString()} tris, exceeding the ${GLB_INSTANCE_MAX_TRIS.toLocaleString()}-tri guard for GPU instancing.`,
    };
  }
  return { allowed: true };
}

export interface GlbRuntimeObjectLike {
  name?: string;
  visible?: boolean;
  scale?: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => unknown };
  rotation?: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => unknown };
  position?: { set: (x: number, y: number, z: number) => unknown };
  morphTargetDictionary?: Record<string, number>;
  morphTargetInfluences?: number[];
  material?: Record<string, unknown> | Array<Record<string, unknown>>;
  traverse?: (cb: (child: GlbRuntimeObjectLike) => void) => void;
  add?: (child: GlbRuntimeObjectLike) => unknown;
}

export interface GlbRuntimeRigState {
  root: GlbRuntimeObjectLike;
  nodeMap: Map<string, GlbRuntimeObjectLike>;
  boneMap: Map<string, GlbRuntimeObjectLike>;
  morphMeshes: Array<{ dict: Record<string, number>; influences: number[] }>;
  animationSpec: NormalizedGlbAnimationClipSpec | null;
  clipDurationSec: number;
  mixerSetTime?: (localTimeSec: number, weight: number) => void;
  boneOverrides: Record<string, { scale?: [number, number, number]; rotationDeg?: [number, number, number] }>;
  morphOverrides: NormalizedMorphOverrideEntry[];
  hideNodes: Set<string>;
}

/**
 * Applies `.GLB` runtime customizations deterministically for the given frame:
 * 1) `animationClip` seek-exact local time (slow-mo / fast-forward / reverse / hold)
 * 2) `hideNodes` visibility
 * 3) `boneOverrides` applied strictly AFTER animation mixer update
 * 4) `morphOverrides` (static sliders, keyframes, and Batch 5 `audioDrive` voice lip-sync)
 */
export function applyGlbCustomizationsAtTime(
  rig: GlbRuntimeRigState,
  shotTimeSec: number,
  shotProgress: number,
  durationSec: number,
  audioDriveEnvelopes?: AudioDriveEnvelopes | null,
): { localClipTimeSec: number; appliedBones: number; appliedMorphs: number; hiddenCount: number } {
  let localClipTimeSec = shotTimeSec;
  if (rig.animationSpec && rig.mixerSetTime) {
    const ev = evaluateGlbClipTimeSec(rig.animationSpec, shotTimeSec, rig.clipDurationSec);
    localClipTimeSec = ev.localTimeSec;
    rig.mixerSetTime(ev.localTimeSec, ev.crossFadeWeight);
  }

  let hiddenCount = 0;
  for (const name of rig.hideNodes) {
    const node = rig.nodeMap.get(name) || rig.boneMap.get(name);
    if (node) {
      node.visible = false;
      hiddenCount += 1;
    }
  }

  let appliedBones = 0;
  const DEG2RAD = Math.PI / 180;
  for (const [bName, ov] of Object.entries(rig.boneOverrides)) {
    const bone = rig.boneMap.get(bName) || rig.nodeMap.get(bName);
    if (!bone) continue;
    if (ov.scale && bone.scale) {
      bone.scale.set(ov.scale[0], ov.scale[1], ov.scale[2]);
    }
    if (ov.rotationDeg && bone.rotation) {
      bone.rotation.set(
        ov.rotationDeg[0] * DEG2RAD,
        ov.rotationDeg[1] * DEG2RAD,
        ov.rotationDeg[2] * DEG2RAD,
      );
    }
    appliedBones += 1;
  }

  let appliedMorphs = 0;
  for (const entry of rig.morphOverrides) {
    const w = evaluateGlbMorphOverrideWeight(
      entry,
      shotTimeSec,
      shotProgress,
      durationSec,
      audioDriveEnvelopes,
    );
    let hit = false;
    for (const mm of rig.morphMeshes) {
      const idx = mm.dict[entry.morphName];
      if (typeof idx === 'number' && idx >= 0 && idx < mm.influences.length) {
        mm.influences[idx] = w;
        hit = true;
      }
    }
    if (hit) appliedMorphs += 1;
  }

  return { localClipTimeSec, appliedBones, appliedMorphs, hiddenCount };
}

/**
 * Applies partial `materialOverrides` (recolor, roughness, metalness, clearcoat, emissive/glow, opacity)
 * onto matching named meshes or materials inside a loaded `.glb` scene graph.
 */
export function applyGlbMaterialOverrides(
  root: GlbRuntimeObjectLike,
  materialOverrides: Record<string, Record<string, unknown>> | undefined,
): number {
  if (!materialOverrides || !root.traverse) return 0;
  const keys = Object.keys(materialOverrides);
  if (keys.length === 0) return 0;
  let applied = 0;
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;

  root.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || typeof mat !== 'object') continue;
      const matName = typeof mat.name === 'string' ? mat.name : '';
      const patch =
        (matName && materialOverrides[matName]) ||
        (obj.name && materialOverrides[obj.name]) ||
        null;
      if (!patch) continue;

      if (typeof patch.color === 'string' && HEX_RE.test(patch.color)) {
        const c = mat.color as { set?: (hex: string) => void } | undefined;
        if (c?.set) c.set(patch.color);
      }
      if (typeof patch.emissive === 'string' && HEX_RE.test(patch.emissive)) {
        const em = mat.emissive as { set?: (hex: string) => void } | undefined;
        if (em?.set) em.set(patch.emissive);
      }
      if (typeof patch.emissiveIntensity === 'number' && Number.isFinite(patch.emissiveIntensity)) {
        mat.emissiveIntensity = clamp(patch.emissiveIntensity, 0, 8);
      }
      if (typeof patch.roughness === 'number' && Number.isFinite(patch.roughness)) {
        mat.roughness = clamp(patch.roughness, 0.04, 1);
      }
      if (typeof patch.metalness === 'number' && Number.isFinite(patch.metalness)) {
        mat.metalness = clamp(patch.metalness, 0, 1);
      }
      if (typeof patch.clearcoat === 'number' && Number.isFinite(patch.clearcoat)) {
        mat.clearcoat = clamp(patch.clearcoat, 0, 1);
      }
      if (typeof patch.opacity === 'number' && Number.isFinite(patch.opacity)) {
        const nextOpacity = clamp(patch.opacity, 0, 1);
        mat.opacity = nextOpacity;
        mat.transparent = nextOpacity < 0.999;
      }
      if (patch.needsUpdate !== undefined) {
        mat.needsUpdate = true;
      }
      applied += 1;
    }
  });
  return applied;
}
