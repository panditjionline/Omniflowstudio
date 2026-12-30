/**
 * OmniFlow Optional Add-On Safety Gate & Registry (Phase 1)
 *
 * Pure, zero-dependency, backward-compatible safety layer for opt-in
 * JSON primitives (`engineLayer`, `addons`, `colorGrading`, extended
 * `keyframes[]`, `particleEmitters[]`, `camera.shake`, `depthOfField`,
 * and future lazy-loaded `webgl3d` / `scene3d` descriptors).
 *
 * Guarantees:
 * - Zero `three` or heavy renderer imports.
 * - Legacy v4/v5 shots & blueprints pass through untouched (no injected keys).
 * - Errors inside any optional add-on are isolated via `runAddonSafe()`.
 */

export type BlueprintEngineLayer = '2d' | 'webgl_3d';

export interface BlueprintAddonFlags {
  universalKeyframes?: boolean;
  weatherParticles?: boolean;
  cameraLensRig?: boolean;
  colorGrading?: boolean;
  webgl3d?: boolean;
  [key: string]: boolean | undefined;
}

export interface BlueprintAddonColorGrading {
  contrast?: number;
  saturation?: number;
  brightness?: number;
  vignette?: number;
  tintHex?: string;
  tintOpacity?: number;
}

export interface BlueprintAddonCameraShake {
  amp?: number;
  freq?: number;
  startT?: number;
  endT?: number;
}

export interface BlueprintAddonDof {
  focusZ?: number;
  blurPx?: number;
  focalY?: number;
  blurAmount?: number;
}

export interface BlueprintAddonSpringConfig {
  stiffness?: number;
  damping?: number;
  mass?: number;
}

export interface BlueprintAddonWebgl3dConfig {
  resolutionScale?: number;
  volumetricFog?: Record<string, unknown> | boolean;
  hdriSky?: Record<string, unknown> | string;
  planarReflection?: Record<string, unknown> | boolean;
  meshes?: unknown[];
  lights?: unknown[];
  materials?: unknown[];
  [key: string]: unknown;
}

export const OPTIONAL_ROOT_ADDON_KEYS = [
  'engineLayer',
  'addons',
  'colorGrading',
  'webgl3d',
  'scene3d',
] as const;

export type OptionalRootAddonKey = (typeof OPTIONAL_ROOT_ADDON_KEYS)[number];

/** Safe numeric clamping bounds shared across validator & future add-on phases. */
export const OPTIONAL_ADDON_BOUNDS = {
  colorGrading: {
    contrast: { min: 0.2, max: 2.5 },
    saturation: { min: 0, max: 2.5 },
    brightness: { min: 0.2, max: 2.5 },
    vignette: { min: 0, max: 1 },
    tintOpacity: { min: 0, max: 0.6 },
  },
  shake: {
    amp: { min: 0, max: 40 },
    freq: { min: 0, max: 30 },
    startT: { min: 0, max: 1 },
    endT: { min: 0, max: 1 },
  },
  depthOfField: {
    focalY: { min: 0, max: 1 },
    blurAmount: { min: 0, max: 6 },
  },
  particles: {
    turbulence: { min: 0, max: 2 },
    trailLength: { min: 0, max: 80 },
  },
  keyframe: {
    blur: { min: 0, max: 8 },
    strokeWidth: { min: 0, max: 40 },
    clipProgress: { min: 0, max: 1 },
    shadowBlur: { min: 0, max: 18 },
    cubicBezierX: { min: 0, max: 1 },
    cubicBezierY: { min: -2, max: 2 },
    springStiffness: { min: 1, max: 1000 },
    springDamping: { min: 0.1, max: 200 },
    springMass: { min: 0.1, max: 50 },
  },
  webgl3d: {
    resolutionScale: { min: 0.4, max: 1.0 },
  },
} as const;

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;
const EXTENDED_KEYFRAME_PROPS = [
  'blur',
  'fill',
  'strokeWidth',
  'clipProgress',
  'shadowBlur',
  'cubicBezier',
  'spring',
] as const;

const warnedAddons = new Set<string>();

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function clampFinite(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.min(max, Math.max(min, val));
}

function isExtendedKeyframe(kf: unknown): boolean {
  if (!isPlainRecord(kf)) return false;
  for (const prop of EXTENDED_KEYFRAME_PROPS) {
    if (prop === 'spring') {
      if (isPlainRecord(kf.spring)) return true;
      continue;
    }
    if (kf[prop] !== undefined && kf[prop] !== null) return true;
  }
  return false;
}

function listHasExtendedKeyframes(list: unknown, depth = 0): boolean {
  if (!Array.isArray(list) || depth > 4) return false;
  for (const item of list) {
    if (!isPlainRecord(item)) continue;
    if (Array.isArray(item.keyframes) && item.keyframes.some(isExtendedKeyframe)) {
      return true;
    }
    if (Array.isArray(item.customShapes) && listHasExtendedKeyframes(item.customShapes, depth + 1)) {
      return true;
    }
    if (Array.isArray(item.children) && listHasExtendedKeyframes(item.children, depth + 1)) {
      return true;
    }
    if (Array.isArray(item.clipChildren) && listHasExtendedKeyframes(item.clipChildren, depth + 1)) {
      return true;
    }
  }
  return false;
}

function emitterHasAddonFields(emitter: unknown): boolean {
  if (!isPlainRecord(emitter)) return false;
  const shape = typeof emitter.shape === 'string' ? emitter.shape.trim().toLowerCase() : '';
  if (shape === 'line' || shape === 'glow') return true;
  if (typeof emitter.turbulence === 'number' && Number.isFinite(emitter.turbulence)) return true;
  if (typeof emitter.trailLength === 'number' && Number.isFinite(emitter.trailLength)) return true;
  return false;
}

/**
 * Isolated try/catch wrapper so a runtime error in any optional add-on
 * can never break blueprint normalization or crash a render frame.
 */
export function runAddonSafe<T>(name: string, fn: () => T, fallback?: T): T | undefined {
  try {
    return fn();
  } catch (err) {
    if (!warnedAddons.has(name)) {
      warnedAddons.add(name);
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[OmniFlow Addon "${name}"] safely skipped: ${message}`);
    }
    return fallback;
  }
}

/**
 * Fast feature-flag check: returns `true` ONLY when a shot explicitly uses
 * optional add-on primitives. Legacy v4/v5 shots always return `false`.
 */
export function hasAddonData(shot: unknown): boolean {
  if (!isPlainRecord(shot)) return false;
  if (typeof shot.engineLayer === 'string' && shot.engineLayer.trim().toLowerCase() === 'webgl_3d') {
    return true;
  }
  if (isPlainRecord(shot.addons)) {
    for (const val of Object.values(shot.addons)) {
      if (val === true) return true;
    }
  }
  if (isPlainRecord(shot.colorGrading)) return true;
  if (isPlainRecord(shot.webgl3d) || isPlainRecord(shot.scene3d)) return true;
  if (isPlainRecord(shot.shake)) return true;
  if (isPlainRecord(shot.camera) && isPlainRecord(shot.camera.shake)) return true;
  if (isPlainRecord(shot.depthOfField)) {
    if (
      shot.depthOfField.focalY !== undefined ||
      shot.depthOfField.blurAmount !== undefined
    ) {
      return true;
    }
  }
  if (isPlainRecord(shot.camera) && isPlainRecord(shot.camera.depthOfField)) {
    if (
      shot.camera.depthOfField.focalY !== undefined ||
      shot.camera.depthOfField.blurAmount !== undefined
    ) {
      return true;
    }
  }
  if (Array.isArray(shot.particleEmitters) && shot.particleEmitters.some(emitterHasAddonFields)) {
    return true;
  }
  if (
    listHasExtendedKeyframes(shot.backgroundShapes) ||
    listHasExtendedKeyframes(shot.props) ||
    listHasExtendedKeyframes(shot.characters) ||
    listHasExtendedKeyframes(shot.customShapes)
  ) {
    return true;
  }
  return false;
}

function normalizeEngineLayer(val: unknown): BlueprintEngineLayer | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val.trim().toLowerCase();
  if (cleaned === '2d' || cleaned === 'webgl_3d') return cleaned;
  return undefined;
}

function normalizeAddonFlags(raw: unknown): BlueprintAddonFlags | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const out: BlueprintAddonFlags = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'boolean') out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeColorGrading(raw: unknown): BlueprintAddonColorGrading | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const b = OPTIONAL_ADDON_BOUNDS.colorGrading;
  const out: BlueprintAddonColorGrading = { ...raw };
  let touched = false;

  const assignClamped = (key: keyof typeof b) => {
    if (raw[key] === undefined) return;
    const clamped = clampFinite(raw[key], b[key].min, b[key].max);
    if (clamped !== undefined) {
      out[key] = clamped;
      touched = true;
    } else {
      delete out[key];
    }
  };

  assignClamped('contrast');
  assignClamped('saturation');
  assignClamped('brightness');
  assignClamped('vignette');
  assignClamped('tintOpacity');

  if (raw.tintHex !== undefined) {
    if (typeof raw.tintHex === 'string' && HEX_6_RE.test(raw.tintHex.trim())) {
      out.tintHex = raw.tintHex.trim().toUpperCase();
      touched = true;
    } else {
      delete out.tintHex;
    }
  }

  return touched || Object.keys(out).length > 0 ? out : undefined;
}

function normalizeShake(raw: unknown): BlueprintAddonCameraShake | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const b = OPTIONAL_ADDON_BOUNDS.shake;
  const out: BlueprintAddonCameraShake = { ...raw };

  if (raw.amp !== undefined) {
    const c = clampFinite(raw.amp, b.amp.min, b.amp.max);
    if (c !== undefined) out.amp = c;
    else delete out.amp;
  }
  if (raw.freq !== undefined) {
    const c = clampFinite(raw.freq, b.freq.min, b.freq.max);
    if (c !== undefined) out.freq = c;
    else delete out.freq;
  }
  if (raw.startT !== undefined) {
    const c = clampFinite(raw.startT, b.startT.min, b.startT.max);
    if (c !== undefined) out.startT = c;
    else delete out.startT;
  }
  if (raw.endT !== undefined) {
    const c = clampFinite(raw.endT, b.endT.min, b.endT.max);
    if (c !== undefined) out.endT = c;
    else delete out.endT;
  }
  if (typeof out.startT === 'number' && typeof out.endT === 'number' && out.endT < out.startT) {
    out.endT = out.startT;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeDepthOfField(raw: unknown): BlueprintAddonDof | undefined {
  if (!isPlainRecord(raw)) return undefined;
  // Preserve legacy { focusZ, blurPx } untouched; only clamp new optional fields when present.
  const hasNewFields = raw.focalY !== undefined || raw.blurAmount !== undefined;
  if (!hasNewFields) return raw as BlueprintAddonDof;

  const b = OPTIONAL_ADDON_BOUNDS.depthOfField;
  const out: BlueprintAddonDof = { ...raw };
  if (raw.focalY !== undefined) {
    const c = clampFinite(raw.focalY, b.focalY.min, b.focalY.max);
    if (c !== undefined) out.focalY = c;
    else delete out.focalY;
  }
  if (raw.blurAmount !== undefined) {
    const c = clampFinite(raw.blurAmount, b.blurAmount.min, b.blurAmount.max);
    if (c !== undefined) out.blurAmount = c;
    else delete out.blurAmount;
  }
  return out;
}

function normalizeParticleEmitter(emitter: unknown): unknown {
  if (!isPlainRecord(emitter)) return emitter;
  if (!emitterHasAddonFields(emitter)) return emitter;

  const b = OPTIONAL_ADDON_BOUNDS.particles;
  const out: Record<string, unknown> = { ...emitter };
  if (typeof emitter.shape === 'string') {
    const shapeLower = emitter.shape.trim().toLowerCase();
    if (shapeLower === 'line' || shapeLower === 'glow') {
      out.shape = shapeLower;
    }
  }
  if (emitter.turbulence !== undefined) {
    const c = clampFinite(emitter.turbulence, b.turbulence.min, b.turbulence.max);
    if (c !== undefined) out.turbulence = c;
    else delete out.turbulence;
  }
  if (emitter.trailLength !== undefined) {
    const c = clampFinite(emitter.trailLength, b.trailLength.min, b.trailLength.max);
    if (c !== undefined) out.trailLength = c;
    else delete out.trailLength;
  }
  return out;
}

function normalizeKeyframe(kf: unknown): unknown {
  if (!isPlainRecord(kf) || !isExtendedKeyframe(kf)) return kf;
  const b = OPTIONAL_ADDON_BOUNDS.keyframe;
  const out: Record<string, unknown> = { ...kf };

  if (kf.blur !== undefined) {
    const c = clampFinite(kf.blur, b.blur.min, b.blur.max);
    if (c !== undefined) out.blur = c;
    else delete out.blur;
  }
  if (kf.strokeWidth !== undefined) {
    const c = clampFinite(kf.strokeWidth, b.strokeWidth.min, b.strokeWidth.max);
    if (c !== undefined) out.strokeWidth = c;
    else delete out.strokeWidth;
  }
  if (kf.clipProgress !== undefined) {
    const c = clampFinite(kf.clipProgress, b.clipProgress.min, b.clipProgress.max);
    if (c !== undefined) out.clipProgress = c;
    else delete out.clipProgress;
  }
  if (kf.shadowBlur !== undefined) {
    const c = clampFinite(kf.shadowBlur, b.shadowBlur.min, b.shadowBlur.max);
    if (c !== undefined) out.shadowBlur = c;
    else delete out.shadowBlur;
  }
  if (kf.fill !== undefined) {
    if (typeof kf.fill === 'string' && kf.fill.trim().length > 0) {
      out.fill = kf.fill.trim();
    } else {
      delete out.fill;
    }
  }
  if (kf.cubicBezier !== undefined) {
    if (Array.isArray(kf.cubicBezier) && kf.cubicBezier.length === 4) {
      const x1 = clampFinite(kf.cubicBezier[0], b.cubicBezierX.min, b.cubicBezierX.max);
      const y1 = clampFinite(kf.cubicBezier[1], b.cubicBezierY.min, b.cubicBezierY.max);
      const x2 = clampFinite(kf.cubicBezier[2], b.cubicBezierX.min, b.cubicBezierX.max);
      const y2 = clampFinite(kf.cubicBezier[3], b.cubicBezierY.min, b.cubicBezierY.max);
      if (x1 !== undefined && y1 !== undefined && x2 !== undefined && y2 !== undefined) {
        out.cubicBezier = [x1, y1, x2, y2];
      } else {
        delete out.cubicBezier;
      }
    } else {
      delete out.cubicBezier;
    }
  }
  if (isPlainRecord(kf.spring)) {
    const springOut: BlueprintAddonSpringConfig = {};
    if (kf.spring.stiffness !== undefined) {
      const c = clampFinite(kf.spring.stiffness, b.springStiffness.min, b.springStiffness.max);
      if (c !== undefined) springOut.stiffness = c;
    }
    if (kf.spring.damping !== undefined) {
      const c = clampFinite(kf.spring.damping, b.springDamping.min, b.springDamping.max);
      if (c !== undefined) springOut.damping = c;
    }
    if (kf.spring.mass !== undefined) {
      const c = clampFinite(kf.spring.mass, b.springMass.min, b.springMass.max);
      if (c !== undefined) springOut.mass = c;
    }
    if (Object.keys(springOut).length > 0) {
      out.spring = springOut;
    } else {
      delete out.spring;
    }
  }

  return out;
}

function normalizeShapeListAddons(list: unknown, seen: WeakSet<object>, depth = 0): unknown {
  if (!Array.isArray(list) || depth > 5 || seen.has(list)) return list;
  seen.add(list);

  let changed = false;
  const next = list.map((item) => {
    if (!isPlainRecord(item) || seen.has(item)) return item;
    seen.add(item);

    let itemChanged = false;
    let out: Record<string, unknown> | null = null;
    const ensureClone = () => {
      if (!out) out = { ...item };
      itemChanged = true;
      return out;
    };

    if (Array.isArray(item.keyframes) && item.keyframes.some(isExtendedKeyframe)) {
      ensureClone().keyframes = item.keyframes.map(normalizeKeyframe);
    }
    if (Array.isArray(item.customShapes)) {
      const normalized = normalizeShapeListAddons(item.customShapes, seen, depth + 1);
      if (normalized !== item.customShapes) ensureClone().customShapes = normalized;
    }
    if (Array.isArray(item.children)) {
      const normalized = normalizeShapeListAddons(item.children, seen, depth + 1);
      if (normalized !== item.children) ensureClone().children = normalized;
    }
    if (Array.isArray(item.clipChildren)) {
      const normalized = normalizeShapeListAddons(item.clipChildren, seen, depth + 1);
      if (normalized !== item.clipChildren) ensureClone().clipChildren = normalized;
    }

    if (itemChanged && out) {
      changed = true;
      return out;
    }
    return item;
  });

  return changed ? next : list;
}

function normalizeWebgl3d(raw: unknown): BlueprintAddonWebgl3dConfig | undefined {
  if (!isPlainRecord(raw)) return undefined;
  if (raw.resolutionScale === undefined) return raw as BlueprintAddonWebgl3dConfig;

  const b = OPTIONAL_ADDON_BOUNDS.webgl3d.resolutionScale;
  const out: BlueprintAddonWebgl3dConfig = { ...raw };
  const clamped = clampFinite(raw.resolutionScale, b.min, b.max);
  if (clamped !== undefined) {
    out.resolutionScale = clamped;
  } else {
    delete out.resolutionScale;
  }
  return out;
}

function normalizeShotAddons(shot: unknown, seen: WeakSet<object>): unknown {
  if (!isPlainRecord(shot) || seen.has(shot)) return shot;
  seen.add(shot);

  let changed = false;
  let out: Record<string, unknown> | null = null;
  const ensureClone = () => {
    if (!out) out = { ...shot };
    changed = true;
    return out;
  };

  if (shot.engineLayer !== undefined) {
    const normalized = normalizeEngineLayer(shot.engineLayer);
    if (normalized !== undefined) {
      if (normalized !== shot.engineLayer) ensureClone().engineLayer = normalized;
    } else {
      delete ensureClone().engineLayer;
    }
  }
  if (shot.addons !== undefined) {
    const normalized = normalizeAddonFlags(shot.addons);
    if (normalized) {
      ensureClone().addons = normalized;
    } else {
      delete ensureClone().addons;
    }
  }
  if (shot.colorGrading !== undefined) {
    const normalized = normalizeColorGrading(shot.colorGrading);
    if (normalized) {
      ensureClone().colorGrading = normalized;
    } else {
      delete ensureClone().colorGrading;
    }
  }
  if (shot.shake !== undefined) {
    const normalized = normalizeShake(shot.shake);
    if (normalized) {
      ensureClone().shake = normalized;
    } else {
      delete ensureClone().shake;
    }
  }
  if (shot.depthOfField !== undefined) {
    const normalized = normalizeDepthOfField(shot.depthOfField);
    if (normalized !== shot.depthOfField) {
      if (normalized) ensureClone().depthOfField = normalized;
      else delete ensureClone().depthOfField;
    }
  }
  if (isPlainRecord(shot.camera)) {
    const cam = shot.camera;
    let camOut: Record<string, unknown> | null = null;
    if (cam.shake !== undefined) {
      const normalized = normalizeShake(cam.shake);
      camOut = camOut || { ...cam };
      if (normalized) camOut.shake = normalized;
      else delete camOut.shake;
    }
    if (cam.depthOfField !== undefined) {
      const normalized = normalizeDepthOfField(cam.depthOfField);
      if (normalized !== cam.depthOfField) {
        camOut = camOut || { ...cam };
        if (normalized) camOut.depthOfField = normalized;
        else delete camOut.depthOfField;
      }
    }
    if (camOut) {
      ensureClone().camera = camOut;
    }
  }
  if (Array.isArray(shot.particleEmitters) && shot.particleEmitters.some(emitterHasAddonFields)) {
    ensureClone().particleEmitters = shot.particleEmitters.map(normalizeParticleEmitter);
  }
  if (shot.webgl3d !== undefined) {
    const normalized = normalizeWebgl3d(shot.webgl3d);
    if (normalized !== shot.webgl3d) {
      if (normalized) ensureClone().webgl3d = normalized;
      else delete ensureClone().webgl3d;
    }
  }
  if (shot.scene3d !== undefined) {
    const normalized = normalizeWebgl3d(shot.scene3d);
    if (normalized !== shot.scene3d) {
      if (normalized) ensureClone().scene3d = normalized;
      else delete ensureClone().scene3d;
    }
  }

  for (const listKey of ['backgroundShapes', 'props', 'characters', 'customShapes'] as const) {
    if (Array.isArray(shot[listKey])) {
      const normalized = normalizeShapeListAddons(shot[listKey], seen, 0);
      if (normalized !== shot[listKey]) {
        ensureClone()[listKey] = normalized;
      }
    }
  }

  return changed && out ? out : shot;
}

/**
 * Safely normalizes & clamps optional add-on keys at blueprint root and inside
 * `shots[]`, `scenes[]`, `content.shots[]`, and `content.scenes[]`.
 * Never injects default add-on keys or modifies legacy v4/v5 fields.
 */
export function normalizeBlueprintAddons<T = unknown>(bp: T): T {
  const result = runAddonSafe(
    'normalizeBlueprintAddons',
    () => {
      if (!isPlainRecord(bp)) return bp;
      const seen = new WeakSet<object>();
      seen.add(bp);

      let changed = false;
      let out: Record<string, unknown> | null = null;
      const ensureClone = () => {
        if (!out) out = { ...bp };
        changed = true;
        return out;
      };

      if (bp.engineLayer !== undefined) {
        const normalized = normalizeEngineLayer(bp.engineLayer);
        if (normalized !== undefined) {
          if (normalized !== bp.engineLayer) ensureClone().engineLayer = normalized;
        } else {
          delete ensureClone().engineLayer;
        }
      }
      if (bp.addons !== undefined) {
        const normalized = normalizeAddonFlags(bp.addons);
        if (normalized) {
          ensureClone().addons = normalized;
        } else {
          delete ensureClone().addons;
        }
      }
      if (bp.colorGrading !== undefined) {
        const normalized = normalizeColorGrading(bp.colorGrading);
        if (normalized) {
          ensureClone().colorGrading = normalized;
        } else {
          delete ensureClone().colorGrading;
        }
      }
      if (bp.webgl3d !== undefined) {
        const normalized = normalizeWebgl3d(bp.webgl3d);
        if (normalized !== bp.webgl3d) {
          if (normalized) ensureClone().webgl3d = normalized;
          else delete ensureClone().webgl3d;
        }
      }
      if (bp.scene3d !== undefined) {
        const normalized = normalizeWebgl3d(bp.scene3d);
        if (normalized !== bp.scene3d) {
          if (normalized) ensureClone().scene3d = normalized;
          else delete ensureClone().scene3d;
        }
      }

      if (Array.isArray(bp.shots)) {
        let arrChanged = false;
        const nextShots = bp.shots.map((s) => {
          const n = normalizeShotAddons(s, seen);
          if (n !== s) arrChanged = true;
          return n;
        });
        if (arrChanged) ensureClone().shots = nextShots;
      }
      if (Array.isArray(bp.scenes)) {
        let arrChanged = false;
        const nextScenes = bp.scenes.map((s) => {
          const n = normalizeShotAddons(s, seen);
          if (n !== s) arrChanged = true;
          return n;
        });
        if (arrChanged) ensureClone().scenes = nextScenes;
      }

      if (isPlainRecord(bp.content) && !seen.has(bp.content)) {
        seen.add(bp.content);
        let contentOut: Record<string, unknown> | null = null;
        if (Array.isArray(bp.content.shots)) {
          let arrChanged = false;
          const nextShots = bp.content.shots.map((s) => {
            const n = normalizeShotAddons(s, seen);
            if (n !== s) arrChanged = true;
            return n;
          });
          if (arrChanged) {
            contentOut = contentOut || { ...bp.content };
            contentOut.shots = nextShots;
          }
        }
        if (Array.isArray(bp.content.scenes)) {
          let arrChanged = false;
          const nextScenes = bp.content.scenes.map((s) => {
            const n = normalizeShotAddons(s, seen);
            if (n !== s) arrChanged = true;
            return n;
          });
          if (arrChanged) {
            contentOut = contentOut || { ...bp.content };
            contentOut.scenes = nextScenes;
          }
        }
        if (contentOut) {
          ensureClone().content = contentOut;
        }
      }

      return (changed && out ? out : bp) as T;
    },
    bp,
  );
  return (result === undefined ? bp : result) as T;
}

/**
 * Picks only present optional root-level add-on keys for safe pass-through
 * during preset/blueprint export (returns `{}` for legacy storyboards).
 */
export function extractOptionalRootAddonKeys(source: unknown): Record<string, unknown> {
  if (!isPlainRecord(source)) return {};
  const picked: Record<string, unknown> = {};
  for (const key of OPTIONAL_ROOT_ADDON_KEYS) {
    if (source[key] !== undefined) {
      picked[key] = source[key];
    }
  }
  return picked;
}
