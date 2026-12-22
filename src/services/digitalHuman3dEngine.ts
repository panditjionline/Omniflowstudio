/**
 * OmniFlow 4.0 — Mode E: Mobile-Safe Three.js Parametric 3D Digital Human,
 * Dual-Stage Dialogue, Custom .glb Importer, Lip-Sync & Cinematic Camera Engine.
 *
 * Features:
 * - Parametric 3D Character Rig driven by `CharacterDnaProfile`:
 *   5 Style Presets (Sacred Vedic 3D, Stylized Pixar/Toon 3D, Royal Mythological,
 *   Modern Presenter, Divine Golden Aura), custom skin/hair/outfit colors, face/jaw/age proportions,
 *   5 hair styles, 5 beard styles, 4 headwears (Pagdi/Mukut/Circlet), 4 Tilaks, 4 outfits,
 *   Angavastram toggle, and Rudraksha Mala / Gold Haar accessories.
 * - Dual-Stage Two-Character Dialogue (`solo` or `dual_dialogue`):
 *   Capped strictly at max 2 lightweight rigs per scene. Lip-sync animates ONLY the
 *   `activeSpeaker` while the listener performs natural subtle listening nods & blinking.
 * - Mobile-Safe `.glb` Importer (`GLTFLoader`):
 *   Auto-normalizes bounding box to 1.8m centered, auto-binds jaw bone / mouth morph targets,
 *   and reports polygon counts with mobile safety warnings (>35k tris).
 * - Mobile GPU/RAM Guard: single shared offscreen WebGLRenderer, dynamic short-edge cap
 *   (540px on <=4GB RAM or Software GL, 720px on desktop), RoomEnvironment PBR reflections,
 *   zero per-frame GC allocations, full disposal, and automatic 2D Canvas fallback.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CharacterDnaProfile,
  computeCharacterDnaHash,
  DEFAULT_PRIMARY_CHARACTER_ID,
  DEFAULT_SECONDARY_CHARACTER_ID,
  getCachedGlbBuffer,
  getCharacterProfileById,
  ShotCastConfig,
} from './characterDnaStore';
import { LipSyncVisemeSample } from './lipSyncVisemeAnalyzer';

export type AvatarGestureId =
  | 'namaste'
  | 'explaining'
  | 'abhaya_mudra'
  | 'calm_idle'
  | 'head_nod';

export type AvatarEmotionId =
  | 'calm_devotional'
  | 'serious_warning'
  | 'warm_smile'
  | 'inspiring';

export type AvatarCameraPresetId =
  | 'slow_dolly_in'
  | 'medium_waist'
  | 'gentle_orbit'
  | 'closeup_emotion'
  | 'over_shoulder_kundli';

export type AvatarBackdropId =
  | 'temple_courtyard'
  | 'cosmic_nakshatra'
  | 'diya_sanctum'
  | 'ai_backdrop_overlay';

export interface AvatarShotRigSettings {
  gesture: AvatarGestureId;
  emotion: AvatarEmotionId;
  camera: AvatarCameraPresetId;
  backdrop: AvatarBackdropId;
}

export interface GlbValidationReport {
  triangleCount: number;
  meshCount: number;
  hasMorphMouth: boolean;
  hasJawBone: boolean;
  mobileSafety: 'safe' | 'warning' | 'heavy';
  warningMessage: string | null;
}

export const AVATAR_GESTURE_OPTIONS: Array<{ id: AvatarGestureId; label: string }> = [
  { id: 'namaste', label: 'Namaste (हाथ जोड़ना)' },
  { id: 'explaining', label: 'Explaining Hand' },
  { id: 'abhaya_mudra', label: 'Blessing (Abhaya Mudra)' },
  { id: 'calm_idle', label: 'Calm Idle Breathing' },
  { id: 'head_nod', label: 'Head Nod' },
];

export const AVATAR_EMOTION_OPTIONS: Array<{ id: AvatarEmotionId; label: string }> = [
  { id: 'calm_devotional', label: 'Calm Devotional' },
  { id: 'serious_warning', label: 'Serious Warning' },
  { id: 'warm_smile', label: 'Warm Smile' },
  { id: 'inspiring', label: 'Inspiring' },
];

export const AVATAR_CAMERA_OPTIONS: Array<{ id: AvatarCameraPresetId; label: string }> = [
  { id: 'slow_dolly_in', label: 'Slow Dolly In' },
  { id: 'medium_waist', label: 'Medium Waist Shot' },
  { id: 'gentle_orbit', label: 'Gentle Orbit' },
  { id: 'closeup_emotion', label: 'Close-Up Emotion' },
  { id: 'over_shoulder_kundli', label: 'Over-Shoulder Kundli' },
];

export const AVATAR_BACKDROP_OPTIONS: Array<{ id: AvatarBackdropId; label: string }> = [
  { id: 'temple_courtyard', label: 'Ancient Temple Courtyard' },
  { id: 'cosmic_nakshatra', label: 'Cosmic Nakshatra Space' },
  { id: 'diya_sanctum', label: 'Sacred Diya Sanctum' },
  { id: 'ai_backdrop_overlay', label: 'Over Optional AI Scene (Alpha)' },
];

/**
 * Auto-infers respectful, script-matched Mode E gesture, emotion, camera & backdrop
 * from shot index and Hindi/English text when user hasn't manually overridden them.
 */
export function inferAvatarRigSettingsForShot(params: {
  shotIndex: number;
  totalShots: number;
  text: string;
  hasAiBackdrop: boolean;
  override?: Partial<AvatarShotRigSettings>;
}): AvatarShotRigSettings {
  const { shotIndex, totalShots, text, hasAiBackdrop, override } = params;
  const lower = (text || '').toLowerCase();
  const isFirst = shotIndex === 0;
  const isLast = shotIndex === totalShots - 1 && totalShots > 1;

  const isWarning = /दोष|बाधा|रुकावट|नुकसान|सावधान|खर्च|शनि|राहु|केतु|अशुभ|warning|obstacle|block|dosh/i.test(
    lower,
  );
  const isKundli = /कुंडली|कुण्डली|भाव|दशा|लग्न|सप्तम|द्वितीय|एकादश|ग्यारह|kundli|house|dasha/i.test(
    lower,
  );
  const isRemedy = /उपाय|दीपक|दीप|मंत्र|माला|जाप|पूजन|आशीर्वाद|कृपा|लक्ष्मी|remedy|diya|mantra|blessing/i.test(
    lower,
  );
  const isPlanet = /गोचर|ग्रह|शनि|बृहस्पति|शुक्र|सूर्य|नक्षत्र|planet|orbit|transit/i.test(lower);

  let gesture: AvatarGestureId = 'explaining';
  if (isFirst || isLast) gesture = 'namaste';
  else if (isRemedy) gesture = 'abhaya_mudra';
  else if (isWarning) gesture = 'head_nod';
  else if (shotIndex % 4 === 3) gesture = 'calm_idle';

  let emotion: AvatarEmotionId = 'calm_devotional';
  if (isLast) emotion = 'warm_smile';
  else if (isWarning) emotion = 'serious_warning';
  else if (isFirst || isRemedy) emotion = 'inspiring';

  // Cinematic 4-shot Auto-Camera Rhythm so consecutive shots never feel static:
  // Medium Waist -> Over-Shoulder Kundli -> Close-Up Emotion -> Slow Dolly In
  const CAMERA_RHYTHM_CYCLE: readonly AvatarCameraPresetId[] = [
    'medium_waist',
    'over_shoulder_kundli',
    'closeup_emotion',
    'slow_dolly_in',
  ];
  let camera: AvatarCameraPresetId = CAMERA_RHYTHM_CYCLE[Math.abs(shotIndex) % CAMERA_RHYTHM_CYCLE.length];
  // Smart semantic nudges while strictly preventing two consecutive shots from sharing the same camera framing
  const prevCycleCam =
    shotIndex > 0
      ? CAMERA_RHYTHM_CYCLE[Math.abs(shotIndex - 1) % CAMERA_RHYTHM_CYCLE.length]
      : null;
  if (isKundli && prevCycleCam !== 'over_shoulder_kundli') {
    camera = 'over_shoulder_kundli';
  } else if (isWarning && prevCycleCam !== 'closeup_emotion') {
    camera = 'closeup_emotion';
  }

  let backdrop: AvatarBackdropId = hasAiBackdrop ? 'ai_backdrop_overlay' : 'temple_courtyard';
  if (!hasAiBackdrop) {
    if (isPlanet || isKundli) backdrop = 'cosmic_nakshatra';
    else if (isRemedy || isLast) backdrop = 'diya_sanctum';
    else backdrop = 'temple_courtyard';
  }

  return {
    gesture: override?.gesture || gesture,
    emotion: override?.emotion || emotion,
    camera: override?.camera || camera,
    backdrop: override?.backdrop || backdrop,
  };
}

// Pre-allocated math helpers (zero per-frame GC allocations)
const _dummyObj = new THREE.Object3D();
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _bgColor = new THREE.Color();
const SILENT_VISEME: LipSyncVisemeSample = {
  jawOpen: 0,
  lipRound: 0,
  lipWide: 0,
  lipClose: 0.45,
  energy: 0,
};

let cachedIsSoftwareGl: boolean | null = null;
function detectSoftwareWebGl(): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  if (typeof document === 'undefined') {
    cachedIsSoftwareGl = true;
    return true;
  }
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedIsSoftwareGl;
  } catch {
    cachedIsSoftwareGl = true;
    return true;
  }
}

function getMobileSafeShortEdgeCap(isSoftwareGl: boolean): number {
  if (isSoftwareGl) return 480;
  try {
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    if (typeof mem === 'number' && mem <= 4) return 540;
  } catch {
    // ignore
  }
  return 720;
}

function createToonGradientTexture(): THREE.DataTexture {
  const colors = new Uint8Array([92, 165, 255]);
  const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralKundliTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 512);
    g.fillStyle = 'rgba(11, 16, 36, 0.72)';
    g.fillRect(16, 16, 480, 480);
    g.strokeStyle = '#FBBF24';
    g.lineWidth = 6;
    g.strokeRect(20, 20, 472, 472);
    g.beginPath();
    g.moveTo(20, 20);
    g.lineTo(492, 492);
    g.moveTo(492, 20);
    g.lineTo(20, 492);
    g.moveTo(256, 20);
    g.lineTo(492, 256);
    g.lineTo(256, 492);
    g.lineTo(20, 256);
    g.closePath();
    g.stroke();

    g.fillStyle = 'rgba(251, 191, 36, 0.25)';
    g.beginPath();
    g.moveTo(256, 20);
    g.lineTo(374, 138);
    g.lineTo(256, 256);
    g.lineTo(138, 138);
    g.closePath();
    g.fill();

    g.fillStyle = '#FEF3C7';
    g.font = 'bold 28px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const labels: Array<[string, number, number]> = [
      ['1', 256, 140],
      ['2', 142, 74],
      ['3', 76, 142],
      ['4', 140, 256],
      ['5', 76, 370],
      ['6', 142, 438],
      ['7', 256, 372],
      ['8', 370, 438],
      ['9', 436, 370],
      ['10', 372, 256],
      ['11', 436, 142],
      ['12', 370, 74],
    ];
    for (const [txt, x, y] of labels) {
      g.fillText(txt, x, y);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralZariFabricTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, primaryHex);
    grad.addColorStop(0.55, primaryHex);
    grad.addColorStop(1, secondaryHex);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);

    g.strokeStyle = 'rgba(253, 224, 71, 0.22)';
    g.lineWidth = 2;
    for (let y = 0; y < 256; y += 16) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(256, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(251, 191, 36, 0.36)';
    g.fillRect(0, 0, 256, 16);
    g.fillRect(0, 240, 256, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function disposeObject3DDeep(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      try {
        mesh.geometry.dispose();
      } catch {
        // ignore
      }
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      const matAny = m as unknown as Record<string, unknown>;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
        const tex = matAny[key] as { dispose?: () => void } | undefined;
        if (tex && typeof tex.dispose === 'function') {
          try {
            tex.dispose();
          } catch {
            // ignore
          }
        }
      }
      if (typeof m.dispose === 'function') {
        try {
          m.dispose();
        } catch {
          // ignore
        }
      }
    }
  });
}

/**
 * Inspects an uploaded `.glb` Blob for triangle count, mesh count, and mouth morphTarget / jaw bone
 * bindings, returning a mobile safety assessment (`safe` <= 35k tris, `warning` 35k-85k, `heavy` > 85k).
 */
export async function inspectAndValidateGlbBlob(blob: Blob): Promise<GlbValidationReport> {
  const buffer = await blob.arrayBuffer();
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (parsed) => resolve(parsed),
      (err) => reject(err instanceof Error ? err : new Error('Failed to parse .glb model')),
    );
  });

  let triangleCount = 0;
  let meshCount = 0;
  let hasMorphMouth = false;
  let hasJawBone = false;

  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      meshCount += 1;
      const geo = mesh.geometry;
      if (geo.index) {
        triangleCount += Math.floor(geo.index.count / 3);
      } else if (geo.attributes.position) {
        triangleCount += Math.floor(geo.attributes.position.count / 3);
      }
      if (mesh.morphTargetDictionary) {
        const keys = Object.keys(mesh.morphTargetDictionary);
        if (keys.some((k) => /jaw|mouth|open|viseme|mth|aa|oh/i.test(k))) {
          hasMorphMouth = true;
        }
      }
    }
    if ((obj as THREE.Bone).isBone && /jaw|chin|mouth/i.test(obj.name || '')) {
      hasJawBone = true;
    }
  });

  disposeObject3DDeep(gltf.scene);

  const kTris = Math.round(triangleCount / 1000);
  if (triangleCount > 85000) {
    return {
      triangleCount,
      meshCount,
      hasMorphMouth,
      hasJawBone,
      mobileSafety: 'heavy',
      warningMessage: `Heavy model (${kTris}k tris). Recommend <35k tris for smooth Android 1080p export.`,
    };
  }
  if (triangleCount > 35000) {
    return {
      triangleCount,
      meshCount,
      hasMorphMouth,
      hasJawBone,
      mobileSafety: 'warning',
      warningMessage: `Moderate poly count (${kTris}k tris > 35k limit). Desktop smooth; mobile may render slower.`,
    };
  }
  return {
    triangleCount,
    meshCount,
    hasMorphMouth,
    hasJawBone,
    mobileSafety: 'safe',
    warningMessage: null,
  };
}

interface GlbLipSyncBinding {
  morphMeshes: Array<{ mesh: THREE.Mesh; openIdx: number; wideIdx?: number; roundIdx?: number }>;
  jawBone: THREE.Object3D | null;
  jawBaseRotX: number;
  headBone: THREE.Object3D | null;
  headBaseRotY: number;
  headBaseRotX: number;
}

interface CharacterRigInstance {
  dnaHash: string;
  isCustomGlb: boolean;
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftBrow?: THREE.Mesh;
  rightBrow?: THREE.Mesh;
  leftEyelid?: THREE.Mesh;
  rightEyelid?: THREE.Mesh;
  jawGroup?: THREE.Group;
  upperLip?: THREE.Mesh;
  lowerLip?: THREE.Mesh;
  mouthCavity?: THREE.Mesh;
  leftArmPivot?: THREE.Group;
  leftForearmPivot?: THREE.Group;
  leftHandPivot?: THREE.Group;
  rightArmPivot?: THREE.Group;
  rightForearmPivot?: THREE.Group;
  rightHandPivot?: THREE.Group;
  auraHalo?: THREE.Mesh;
  glbBinding?: GlbLipSyncBinding;
  disposables: Array<{ dispose: () => void }>;
  dispose: () => void;
}

interface StageEnvironmentHandles {
  templeGroup: THREE.Group;
  cosmicGroup: THREE.Group;
  diyaGroup: THREE.Group;
  diyaFlame: THREE.Mesh;
  diyaPointLight: THREE.PointLight;
  kundliPlane: THREE.Mesh;
  emberInstanced: THREE.InstancedMesh;
  emberSeeds: Float32Array;
  godRaysGroup: THREE.Group;
  saturnRingGroup: THREE.Group;
}

function makeMaterialForStyle(
  stylePreset: CharacterDnaProfile['stylePreset'],
  toonGrad: THREE.DataTexture,
  opts: {
    color: number | string;
    roughness?: number;
    metalness?: number;
    emissive?: number | string;
    emissiveIntensity?: number;
    map?: THREE.Texture;
  },
): THREE.Material {
  if (stylePreset === 'stylized_toon_3d') {
    return new THREE.MeshToonMaterial({
      color: new THREE.Color(opts.color),
      map: opts.map,
      gradientMap: toonGrad,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : undefined,
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });
  }
  const extraGlow = stylePreset === 'divine_golden_aura' && !opts.emissive;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.color),
    map: opts.map,
    roughness: opts.roughness ?? 0.56,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive
      ? new THREE.Color(opts.emissive)
      : extraGlow
        ? new THREE.Color('#451A03')
        : undefined,
    emissiveIntensity: opts.emissiveIntensity ?? (extraGlow ? 0.14 : 0),
  });
}

function buildProceduralCharacterRig(
  profile: CharacterDnaProfile,
  toonGrad: THREE.DataTexture,
): CharacterRigInstance {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const isModern = profile.outfitStyle === 'modern_blazer' || profile.stylePreset === 'modern_presenter';
  const isDivine = profile.stylePreset === 'divine_golden_aura';
  const isFeminine = profile.archetype === 'devi_narrator' || profile.outfitStyle === 'saree_drape';

  const skinMat = track(
    makeMaterialForStyle(profile.stylePreset, toonGrad, {
      color: profile.skinToneHex || '#F5C7A5',
      roughness: 0.48,
      metalness: 0.01,
    }),
  );
  const hairMat = track(
    makeMaterialForStyle(profile.stylePreset, toonGrad, {
      color: profile.hairColorHex || '#1A1514',
      roughness: 0.78,
      metalness: 0.05,
    }),
  );
  const zariTex = isModern
    ? undefined
    : track(
        createProceduralZariFabricTexture(
          profile.primaryOutfitHex || '#D97706',
          profile.secondaryOutfitHex || '#881337',
        ),
      );
  const outfitMat = track(
    makeMaterialForStyle(profile.stylePreset, toonGrad, {
      color: isModern ? profile.primaryOutfitHex || '#1E293B' : '#FFFFFF',
      map: zariTex,
      roughness: isModern ? 0.78 : 0.58,
      metalness: isModern ? 0.06 : 0.16,
    }),
  );
  const secondaryMat = track(
    makeMaterialForStyle(profile.stylePreset, toonGrad, {
      color: profile.secondaryOutfitHex || '#881337',
      roughness: 0.64,
      metalness: 0.18,
    }),
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.22,
      metalness: 0.9,
      emissive: isDivine ? 0x92400e : 0x000000,
      emissiveIntensity: isDivine ? 0.28 : 0,
    }),
  );
  const tilakYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0x92400e,
      emissiveIntensity: 0.28,
      roughness: 0.42,
    }),
  );
  const tilakRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.28,
      roughness: 0.4,
    }),
  );
  const lipMat = track(
    makeMaterialForStyle(profile.stylePreset, toonGrad, {
      color: isFeminine ? '#B4454B' : '#A65345',
      roughness: 0.42,
      metalness: 0.02,
    }),
  );
  const mouthInnerMat = track(new THREE.MeshBasicMaterial({ color: 0x2b0b0e }));
  const scleraMat = track(new THREE.MeshStandardMaterial({ color: 0xfaf7f2, roughness: 0.16 }));
  const irisMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(profile.eyeColorHex || '#271811'),
      roughness: 0.12,
    }),
  );

  // 1. Torso & Outfit Geometry
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.72, 0);
  root.add(torsoGroup);

  const shoulderWidth = isFeminine ? 0.94 : 1.06;
  const torsoProfile = [
    new THREE.Vector2(0.01, -0.35),
    new THREE.Vector2(isFeminine ? 0.28 : 0.32, -0.34),
    new THREE.Vector2(isFeminine ? 0.23 : 0.28, 0.05),
    new THREE.Vector2(isFeminine ? 0.31 : 0.35, 0.36),
    new THREE.Vector2(isFeminine ? 0.26 : 0.29, 0.46),
    new THREE.Vector2(0.11, 0.51),
    new THREE.Vector2(0.08, 0.54),
  ];
  const torsoGeo = track(new THREE.LatheGeometry(torsoProfile, 24));
  const torsoMesh = new THREE.Mesh(torsoGeo, outfitMat);
  torsoMesh.scale.set(shoulderWidth, 1, 0.66);
  torsoGroup.add(torsoMesh);

  if (isModern) {
    // Crisp inner shirt V-front & tailored blazer lapels
    const shirtGeo = track(new THREE.BoxGeometry(0.14, 0.34, 0.04));
    const shirtMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 }));
    const shirt = new THREE.Mesh(shirtGeo, shirtMat);
    shirt.position.set(0, 0.31, 0.195);
    torsoGroup.add(shirt);

    const tieGeo = track(new THREE.ConeGeometry(0.032, 0.28, 4));
    const tie = new THREE.Mesh(tieGeo, secondaryMat);
    tie.position.set(0, 0.28, 0.22);
    tie.rotation.z = Math.PI;
    torsoGroup.add(tie);

    const lapelGeo = track(new THREE.BoxGeometry(0.07, 0.34, 0.03));
    const lapelL = new THREE.Mesh(lapelGeo, outfitMat);
    lapelL.position.set(-0.095, 0.3, 0.205);
    lapelL.rotation.z = -0.18;
    const lapelR = new THREE.Mesh(lapelGeo, outfitMat);
    lapelR.position.set(0.095, 0.3, 0.205);
    lapelR.rotation.z = 0.18;
    torsoGroup.add(lapelL, lapelR);
  } else {
    // Mandarin Kurta / Royal Silk Golden Collar
    const collarGeo = track(new THREE.TorusGeometry(0.125, 0.022, 12, 24));
    const collar = new THREE.Mesh(collarGeo, goldMat);
    collar.position.set(0, 0.5, 0.015);
    collar.rotation.x = Math.PI * 0.46;
    torsoGroup.add(collar);
  }

  // Draped Angavastram or Saree Pallu
  if (profile.angavastramEnabled || profile.outfitStyle === 'saree_drape') {
    if (profile.outfitStyle === 'saree_drape') {
      const palluCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.24, 0.44, -0.06),
        new THREE.Vector3(-0.22, 0.44, 0.1),
        new THREE.Vector3(0.0, 0.16, 0.23),
        new THREE.Vector3(0.22, -0.22, 0.21),
      ]);
      const palluGeo = track(new THREE.TubeGeometry(palluCurve, 20, 0.074, 10, false));
      const pallu = new THREE.Mesh(palluGeo, secondaryMat);
      pallu.scale.set(1.15, 1, 0.44);
      torsoGroup.add(pallu);
    } else {
      const shawlCurveL = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.24, 0.43, -0.1),
        new THREE.Vector3(-0.25, 0.45, 0.07),
        new THREE.Vector3(-0.18, 0.15, 0.22),
        new THREE.Vector3(-0.14, -0.26, 0.21),
      ]);
      const shawlCurveR = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.24, 0.43, -0.1),
        new THREE.Vector3(0.25, 0.45, 0.07),
        new THREE.Vector3(0.18, 0.15, 0.22),
        new THREE.Vector3(0.14, -0.26, 0.21),
      ]);
      const shawlGeoL = track(new THREE.TubeGeometry(shawlCurveL, 18, 0.068, 10, false));
      const shawlGeoR = track(new THREE.TubeGeometry(shawlCurveR, 18, 0.068, 10, false));
      const shawlL = new THREE.Mesh(shawlGeoL, secondaryMat);
      const shawlR = new THREE.Mesh(shawlGeoR, secondaryMat);
      shawlL.scale.set(1.15, 1, 0.45);
      shawlR.scale.set(1.15, 1, 0.45);
      torsoGroup.add(shawlL, shawlR);
    }
  }

  // Accessories: Rudraksha Mala (InstancedMesh) or Royal Gold Haar
  if (profile.accessory === 'rudraksha_mala') {
    const beadGeo = track(new THREE.SphereGeometry(0.017, 10, 8));
    const beadMat = track(
      new THREE.MeshStandardMaterial({ color: 0x6b3a1e, roughness: 0.72, metalness: 0.08 }),
    );
    const malaCount = 28;
    const malaMesh = track(new THREE.InstancedMesh(beadGeo, beadMat, malaCount));
    for (let i = 0; i < malaCount; i++) {
      const a = (i / malaCount) * Math.PI * 2;
      const mx = Math.sin(a) * 0.165;
      const my = 0.29 + Math.cos(a) * 0.18;
      const mz = 0.205 - Math.abs(Math.sin(a)) * 0.08 + (my > 0.36 ? -0.11 : 0);
      _dummyObj.position.set(mx, my, mz);
      _dummyObj.scale.setScalar(i === 0 ? 1.3 : 1);
      _dummyObj.updateMatrix();
      malaMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    malaMesh.instanceMatrix.needsUpdate = true;
    malaMesh.frustumCulled = false;
    torsoGroup.add(malaMesh);
  } else if (profile.accessory === 'gold_haar') {
    const haarGeo = track(new THREE.TorusGeometry(0.165, 0.018, 10, 28));
    const haar = new THREE.Mesh(haarGeo, goldMat);
    haar.position.set(0, 0.37, 0.11);
    haar.rotation.x = Math.PI * 0.32;
    const pendantGeo = track(new THREE.OctahedronGeometry(0.036, 0));
    const pendant = new THREE.Mesh(pendantGeo, goldMat);
    pendant.position.set(0, 0.22, 0.22);
    pendant.scale.set(1, 1.35, 0.45);
    torsoGroup.add(haar, pendant);
  }

  // 2. Neck & Sculpted Head Group
  const neckGeo = track(new THREE.CylinderGeometry(0.07, 0.084, 0.18, 16));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 0.56, 0.01);
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.76, 0.02);
  torsoGroup.add(headGroup);

  const faceW = Math.max(0.84, Math.min(1.16, profile.faceWidth || 1));
  const jawS = Math.max(0.84, Math.min(1.16, profile.jawStrength || 1));

  // Divine Golden Aura Halo Ring behind Head
  let auraHalo: THREE.Mesh | undefined;
  if (isDivine || profile.stylePreset === 'royal_mythological') {
    const haloGeo = track(new THREE.RingGeometry(0.24, 0.36, 36));
    const haloMat = track(
      new THREE.MeshBasicMaterial({
        color: isDivine ? 0xfde047 : 0xf59e0b,
        transparent: true,
        opacity: isDivine ? 0.34 : 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    auraHalo = new THREE.Mesh(haloGeo, haloMat);
    auraHalo.position.set(0, 0.04, -0.22);
    headGroup.add(auraHalo);
  }

  // Cranium + Cheekbones
  const craniumGeo = track(new THREE.SphereGeometry(0.185, 24, 20));
  const cranium = new THREE.Mesh(craniumGeo, skinMat);
  cranium.scale.set(0.92 * faceW, 1.12, 0.96);
  headGroup.add(cranium);

  // Subtle lower jaw contour scaled by jawStrength
  const chinGeo = track(new THREE.SphereGeometry(0.115, 16, 12));
  const chin = new THREE.Mesh(chinGeo, skinMat);
  chin.position.set(0, -0.105, 0.055);
  chin.scale.set(0.92 * jawS, 0.85, 0.85);
  headGroup.add(chin);

  // Ears (with golden Kundal earrings on Vedic / Royal / Devi archetypes)
  const earGeo = track(new THREE.SphereGeometry(0.036, 12, 10));
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.position.set(-0.168 * faceW, -0.01, -0.01);
  earL.scale.set(0.45, 1.25, 0.72);
  const earR = new THREE.Mesh(earGeo, skinMat);
  earR.position.set(0.168 * faceW, -0.01, -0.01);
  earR.scale.set(0.45, 1.25, 0.72);
  headGroup.add(earL, earR);

  if (isFeminine || profile.stylePreset === 'royal_mythological' || isDivine) {
    const kundalGeo = track(new THREE.TorusGeometry(0.022, 0.0055, 8, 16));
    const kL = new THREE.Mesh(kundalGeo, goldMat);
    kL.position.set(-0.172 * faceW, -0.052, 0.0);
    kL.rotation.y = Math.PI * 0.5;
    const kR = new THREE.Mesh(kundalGeo, goldMat);
    kR.position.set(0.172 * faceW, -0.052, 0.0);
    kR.rotation.y = Math.PI * 0.5;
    headGroup.add(kL, kR);
  }

  // Nose Bridge & Tip
  const noseGeo = track(new THREE.ConeGeometry(0.024, 0.076, 12));
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, -0.01, 0.182);
  nose.rotation.x = Math.PI * 0.12;
  headGroup.add(nose);

  // Hair Style Variations — strictly placed on top crown (y > 0.14) and rear cranium (z < 0.02)
  // so the warm skin face (forehead, eyes, nose, cheeks) stays 100% unobstructed.
  if (profile.hairStyle !== 'bald_shikha') {
    // 1. Top crown hair dome shifted cleanly upward & backward above the forehead hairline
    const hairTopGeo = track(
      new THREE.SphereGeometry(0.186, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.36),
    );
    const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
    hairTop.position.set(0, 0.042, -0.036);
    hairTop.rotation.x = -0.34;
    hairTop.scale.set(0.95 * faceW, 1.03, 0.98);
    headGroup.add(hairTop);

    // 2. Rear cranium hair shell strictly on back hemisphere (phi: 1.05π..1.95π => z <= -0.02)
    const hairBackGeo = track(
      new THREE.SphereGeometry(
        0.189,
        18,
        14,
        Math.PI * 1.05,
        Math.PI * 0.9,
        Math.PI * 0.22,
        Math.PI * 0.56,
      ),
    );
    const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
    hairBack.position.set(0, 0.01, -0.018);
    hairBack.scale.set(0.95 * faceW, 1.08, 1.0);
    headGroup.add(hairBack);

    // 3. Sculpted neat side locks strictly behind the temples (z = -0.045 < 0.02)
    const sideLockGeo = track(new THREE.CapsuleGeometry(0.024, 0.11, 6, 10));
    const sideLockL = new THREE.Mesh(sideLockGeo, hairMat);
    sideLockL.position.set(-0.162 * faceW, 0.048, -0.045);
    sideLockL.rotation.z = 0.08;
    const sideLockR = new THREE.Mesh(sideLockGeo, hairMat);
    sideLockR.position.set(0.162 * faceW, 0.048, -0.045);
    sideLockR.rotation.z = -0.08;
    headGroup.add(sideLockL, sideLockR);
  } else {
    // Sacred Shikha tuft at crown back
    const shikhaGeo = track(new THREE.ConeGeometry(0.042, 0.14, 10));
    const shikha = new THREE.Mesh(shikhaGeo, hairMat);
    shikha.position.set(0, 0.11, -0.17);
    shikha.rotation.x = -Math.PI * 0.38;
    headGroup.add(shikha);
  }

  if (profile.hairStyle === 'long_flowing') {
    // Back-draping long hair strictly behind the shoulders & ears (theta: 0.58π..1.42π => z < 0)
    const drapeGeo = track(
      new THREE.CylinderGeometry(
        0.172 * faceW,
        0.208 * faceW,
        0.44,
        18,
        1,
        true,
        Math.PI * 0.58,
        Math.PI * 0.84,
      ),
    );
    const drapeMat = track(
      makeMaterialForStyle(profile.stylePreset, toonGrad, {
        color: profile.hairColorHex || '#1A1514',
        roughness: 0.72,
      }),
    );
    drapeMat.side = THREE.DoubleSide;
    const drape = new THREE.Mesh(drapeGeo, drapeMat);
    drape.position.set(0, -0.14, -0.042);
    headGroup.add(drape);
  } else if (profile.hairStyle === 'ascetic_jata') {
    const bunGeo = track(new THREE.SphereGeometry(0.092, 16, 12));
    const bun = new THREE.Mesh(bunGeo, hairMat);
    bun.position.set(0, 0.24, -0.045);
    bun.scale.set(1.05, 0.85, 1.0);
    const bunBandGeo = track(new THREE.TorusGeometry(0.084, 0.012, 8, 18));
    const bunBand = new THREE.Mesh(bunBandGeo, goldMat);
    bunBand.position.set(0, 0.198, -0.045);
    bunBand.rotation.x = Math.PI * 0.5;
    headGroup.add(bun, bunBand);
  } else if (profile.hairStyle === 'side_part_modern') {
    const quiffGeo = track(new THREE.SphereGeometry(0.082, 14, 10));
    const quiff = new THREE.Mesh(quiffGeo, hairMat);
    quiff.position.set(-0.036, 0.192, 0.008);
    quiff.scale.set(1.32, 0.48, 0.78);
    headGroup.add(quiff);
  }

  // Headwear: Pagdi / Royal Mukut / Gold Circlet
  if (profile.headwear === 'saffron_pagdi') {
    const pagdiMat = track(
      makeMaterialForStyle(profile.stylePreset, toonGrad, {
        color: profile.primaryOutfitHex || '#EA580C',
        roughness: 0.62,
      }),
    );
    const fold1 = new THREE.Mesh(track(new THREE.TorusGeometry(0.185 * faceW, 0.056, 12, 24)), pagdiMat);
    fold1.position.set(0, 0.145, -0.005);
    fold1.rotation.x = Math.PI * 0.46;
    const fold2 = new THREE.Mesh(track(new THREE.TorusGeometry(0.165 * faceW, 0.052, 12, 24)), pagdiMat);
    fold2.position.set(0, 0.205, -0.015);
    fold2.rotation.x = Math.PI * 0.48;
    const kalgi = new THREE.Mesh(track(new THREE.ConeGeometry(0.032, 0.11, 10)), goldMat);
    kalgi.position.set(0, 0.25, 0.13);
    kalgi.rotation.x = 0.22;
    headGroup.add(fold1, fold2, kalgi);
  } else if (profile.headwear === 'royal_mukut') {
    const baseCrown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.165 * faceW, 0.18 * faceW, 0.11, 20)), goldMat);
    baseCrown.position.set(0, 0.18, 0.0);
    const tier2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11 * faceW, 0.145 * faceW, 0.13, 18)), goldMat);
    tier2.position.set(0, 0.28, -0.005);
    const peak = new THREE.Mesh(track(new THREE.ConeGeometry(0.058, 0.13, 12)), goldMat);
    peak.position.set(0, 0.4, -0.005);
    const ruby = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.032, 0)), tilakRedMat);
    ruby.position.set(0, 0.21, 0.175);
    headGroup.add(baseCrown, tier2, peak, ruby);
  } else if (profile.headwear === 'gold_circlet') {
    const circlet = new THREE.Mesh(track(new THREE.TorusGeometry(0.178 * faceW, 0.012, 10, 28)), goldMat);
    circlet.position.set(0, 0.125, 0.0);
    circlet.rotation.x = Math.PI * 0.46;
    const gem = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.022, 0)), tilakRedMat);
    gem.position.set(0, 0.128, 0.178);
    headGroup.add(circlet, gem);
  }

  // Optional Beard & Mustache — strictly sculpted below the mouth (y < -0.16)
  // so cheeks, mouth, nose, and warm skin tone remain 100% unobstructed.
  if (
    profile.beardStyle === 'short_trimmed' ||
    profile.beardStyle === 'royal_full' ||
    profile.beardStyle === 'sage_long'
  ) {
    // Neat lower-chin cup positioned strictly below the lower lip
    const chinBeardGeo = track(
      new THREE.SphereGeometry(0.086, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    );
    const chinBeard = new THREE.Mesh(chinBeardGeo, hairMat);
    chinBeard.position.set(0, -0.164, 0.056);
    chinBeard.scale.set(
      1.04 * jawS,
      profile.beardStyle === 'royal_full' ? 0.92 : 0.72,
      0.86,
    );
    headGroup.add(chinBeard);

    // Subtle under-jawline trim contours (never covering cheeks or mouth)
    const jawTrimGeo = track(new THREE.CapsuleGeometry(0.018, 0.065, 6, 10));
    const jawTrimL = new THREE.Mesh(jawTrimGeo, hairMat);
    jawTrimL.position.set(-0.078 * jawS, -0.166, 0.034);
    jawTrimL.rotation.z = 0.62;
    jawTrimL.rotation.x = 0.35;
    const jawTrimR = new THREE.Mesh(jawTrimGeo, hairMat);
    jawTrimR.position.set(0.078 * jawS, -0.166, 0.034);
    jawTrimR.rotation.z = -0.62;
    jawTrimR.rotation.x = 0.35;
    headGroup.add(jawTrimL, jawTrimR);

    if (profile.beardStyle === 'sage_long') {
      const longBeardGeo = track(new THREE.ConeGeometry(0.088 * jawS, 0.24, 14));
      const longBeard = new THREE.Mesh(longBeardGeo, hairMat);
      longBeard.position.set(0, -0.275, 0.072);
      longBeard.rotation.x = Math.PI;
      headGroup.add(longBeard);
    }
  }
  if (profile.beardStyle !== 'none') {
    const stacheGeo = track(new THREE.CapsuleGeometry(0.0058, 0.044, 6, 10));
    const stache = new THREE.Mesh(stacheGeo, hairMat);
    stache.rotation.z = Math.PI / 2;
    stache.position.set(0, -0.052, 0.172);
    headGroup.add(stache);
  }

  // Forehead Tilak Variations
  if (profile.tilakStyle === 'tripundra') {
    const tilakBarGeo = track(new THREE.BoxGeometry(0.078, 0.0095, 0.008));
    for (let t = -1; t <= 1; t++) {
      const bar = new THREE.Mesh(tilakBarGeo, tilakYellowMat);
      bar.position.set(0, 0.088 + t * 0.015, 0.162 - Math.abs(t) * 0.004);
      headGroup.add(bar);
    }
    const bindu = new THREE.Mesh(track(new THREE.SphereGeometry(0.012, 12, 10)), tilakRedMat);
    bindu.position.set(0, 0.088, 0.169);
    bindu.scale.set(0.85, 1.3, 0.45);
    headGroup.add(bindu);
  } else if (profile.tilakStyle === 'chandan_tilak') {
    const verticalBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.068, 0.008)), tilakYellowMat);
    verticalBar.position.set(0, 0.092, 0.166);
    const centerDot = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.044, 0.009)), tilakRedMat);
    centerDot.position.set(0, 0.088, 0.17);
    headGroup.add(verticalBar, centerDot);
  } else if (profile.tilakStyle === 'kumkum_bindi') {
    const bindi = new THREE.Mesh(track(new THREE.SphereGeometry(0.015, 12, 10)), tilakRedMat);
    bindi.position.set(0, 0.076, 0.172);
    bindi.scale.set(1, 1.15, 0.4);
    headGroup.add(bindi);
  }

  // Subtle Elder Age-Line Forehead Accents when ageLines > 0.45
  if ((profile.ageLines || 0) > 0.45) {
    const lineMat = track(
      new THREE.MeshBasicMaterial({ color: 0x6b4423, transparent: true, opacity: 0.25 }),
    );
    const creaseGeo = track(new THREE.BoxGeometry(0.09, 0.003, 0.004));
    const c1 = new THREE.Mesh(creaseGeo, lineMat);
    c1.position.set(0, 0.115, 0.158);
    headGroup.add(c1);
  }

  // Eyes & Animated Eyelids
  const eyeGeo = track(new THREE.SphereGeometry(0.024, 14, 12));
  const irisGeo = track(new THREE.SphereGeometry(0.013, 12, 10));
  const lidGeo = track(new THREE.SphereGeometry(0.027, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));

  const eyeX = 0.061 * faceW;
  const eyeL = new THREE.Mesh(eyeGeo, scleraMat);
  eyeL.position.set(-eyeX, 0.022, 0.155);
  const irisL = new THREE.Mesh(irisGeo, irisMat);
  irisL.position.set(-eyeX, 0.022, 0.171);
  const leftEyelid = new THREE.Mesh(lidGeo, skinMat);
  leftEyelid.position.set(-eyeX, 0.024, 0.155);
  leftEyelid.rotation.x = -0.35;

  const eyeR = new THREE.Mesh(eyeGeo, scleraMat);
  eyeR.position.set(eyeX, 0.022, 0.155);
  const irisR = new THREE.Mesh(irisGeo, irisMat);
  irisR.position.set(eyeX, 0.022, 0.171);
  const rightEyelid = new THREE.Mesh(lidGeo, skinMat);
  rightEyelid.position.set(eyeX, 0.024, 0.155);
  rightEyelid.rotation.x = -0.35;
  headGroup.add(eyeL, irisL, leftEyelid, eyeR, irisR, rightEyelid);

  // Eyebrows
  const browGeo = track(new THREE.BoxGeometry(0.056, isFeminine ? 0.0085 : 0.0115, 0.014));
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-eyeX, 0.058, 0.165);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(eyeX, 0.058, 0.165);
  headGroup.add(leftBrow, rightBrow);

  // Articulated Jaw & Lip-Sync Viseme Mouth Rig
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.075, 0.115);
  headGroup.add(jawGroup);

  const mouthCavityGeo = track(new THREE.SphereGeometry(0.032, 12, 10));
  const mouthCavity = new THREE.Mesh(mouthCavityGeo, mouthInnerMat);
  mouthCavity.position.set(0, -0.01, 0.04);
  mouthCavity.scale.set(1.1, 0.25, 0.4);
  jawGroup.add(mouthCavity);

  const lipGeo = track(new THREE.CapsuleGeometry(0.0085, 0.044, 6, 12));
  const upperLip = new THREE.Mesh(lipGeo, lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, -0.07, 0.168);
  headGroup.add(upperLip);

  const lowerLip = new THREE.Mesh(lipGeo, lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.012, 0.053);
  jawGroup.add(lowerLip);

  // 3. Articulated Arms, Tailored Shoulders, Tapered Sleeves & Naturally Tucked Hands
  // Tailored outfit-fabric shoulder deltoid caps + tapered sleeve cylinders eliminate protruding joint spheres.
  const armRadius = isFeminine ? 0.049 : 0.056;
  const shoulderCapGeo = track(new THREE.SphereGeometry(armRadius * 1.16, 16, 12));
  const upperSleeveGeo = track(
    new THREE.CylinderGeometry(armRadius * 0.96, armRadius * 0.82, 0.27, 16),
  );
  const elbowJointGeo = track(new THREE.SphereGeometry(armRadius * 0.81, 14, 10));
  const forearmSleeveGeo = track(
    new THREE.CylinderGeometry(armRadius * 0.8, armRadius * 0.66, 0.24, 16),
  );
  const palmCoreGeo = track(new THREE.SphereGeometry(0.034, 14, 12));
  const fingersMittenGeo = track(new THREE.CapsuleGeometry(0.021, 0.04, 6, 12));
  const thumbTuckGeo = track(new THREE.CapsuleGeometry(0.0095, 0.021, 6, 8));
  const wristBandGeo = track(new THREE.TorusGeometry(armRadius * 0.7, 0.009, 8, 16));

  const buildArm = (side: -1 | 1) => {
    // Seamless static tailored shoulder cap blended flush into the torso shoulder slope
    const shoulderCap = new THREE.Mesh(shoulderCapGeo, outfitMat);
    shoulderCap.position.set(side * (isFeminine ? 0.268 : 0.298), 0.365, 0.005);
    shoulderCap.scale.set(1.06, 0.84, 0.88);
    torsoGroup.add(shoulderCap);

    const armPivot = new THREE.Group();
    armPivot.position.set(side * (isFeminine ? 0.272 : 0.302), 0.36, 0.01);
    torsoGroup.add(armPivot);

    const upperArm = new THREE.Mesh(upperSleeveGeo, outfitMat);
    upperArm.position.set(0, -0.135, 0);
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.27, 0);
    armPivot.add(forearmPivot);

    // Flush outfit-fabric elbow joint tucked inside sleeve width
    const elbowJoint = new THREE.Mesh(elbowJointGeo, outfitMat);
    elbowJoint.scale.set(0.98, 0.96, 0.98);
    forearmPivot.add(elbowJoint);

    const forearm = new THREE.Mesh(forearmSleeveGeo, outfitMat);
    forearm.position.set(0, -0.12, 0);
    forearmPivot.add(forearm);

    const wrist = new THREE.Mesh(wristBandGeo, goldMat);
    wrist.position.set(0, -0.236, 0);
    wrist.rotation.x = Math.PI / 2;
    forearmPivot.add(wrist);

    // Sculpted Hand Group: smooth rounded palm + neatly tucked finger pad + tucked inner thumb
    const handPivot = new THREE.Group();
    handPivot.position.set(0, -0.244, 0);
    forearmPivot.add(handPivot);

    const palmMesh = new THREE.Mesh(palmCoreGeo, skinMat);
    palmMesh.position.set(0, -0.032, 0);
    palmMesh.scale.set(0.86, 1.06, 0.44);
    handPivot.add(palmMesh);

    const fingerCluster = new THREE.Mesh(fingersMittenGeo, skinMat);
    fingerCluster.position.set(0, -0.074, 0.003);
    fingerCluster.scale.set(1.14, 0.92, 0.46);
    handPivot.add(fingerCluster);

    const thumb = new THREE.Mesh(thumbTuckGeo, skinMat);
    thumb.position.set(-side * 0.026, -0.034, 0.01);
    thumb.rotation.z = side * 0.28;
    thumb.rotation.x = 0.14;
    handPivot.add(thumb);

    return { armPivot, forearmPivot, handPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  return {
    dnaHash: computeCharacterDnaHash(profile),
    isCustomGlb: false,
    root,
    torsoGroup,
    headGroup,
    leftBrow,
    rightBrow,
    leftEyelid,
    rightEyelid,
    jawGroup,
    upperLip,
    lowerLip,
    mouthCavity,
    leftArmPivot: leftArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    leftHandPivot: leftArm.handPivot,
    rightArmPivot: rightArm.armPivot,
    rightForearmPivot: rightArm.forearmPivot,
    rightHandPivot: rightArm.handPivot,
    auraHalo,
    disposables,
    dispose: () => {
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      disposables.length = 0;
    },
  };
}

function animateCharacterRig(params: {
  rig: CharacterRigInstance;
  globalSec: number;
  viseme: LipSyncVisemeSample;
  gesture: AvatarGestureId;
  emotion: AvatarEmotionId;
  isListener: boolean;
  phaseOffset: number;
}): void {
  const { rig, globalSec, viseme, gesture, emotion, isListener, phaseOffset } = params;
  const t = globalSec + phaseOffset;
  // Natural physiological chest breathing (~16 breaths/min = ~1.68 rad/s) + subtle secondary sway
  const breathCycle = Math.sin(t * 1.72);
  const chestInhale = (breathCycle + 1) * 0.5; // 0..1 smooth ribcage inhale curve
  // Stressed-word energy detector for organic emphasis head-nods on accented syllables
  const wordStress = isListener ? 0 : Math.max(0, (viseme.energy - 0.34) / 0.66);
  const emphasisNod = wordStress * (0.095 + Math.sin(t * 6.4) * 0.03);

  // Custom .glb avatar animation path (morph targets + jaw/head bone + chest breathing + emphasis nods)
  if (rig.isCustomGlb && rig.glbBinding) {
    rig.torsoGroup.position.y = breathCycle * 0.014;
    rig.torsoGroup.scale.set(
      1 + chestInhale * 0.011,
      1 + chestInhale * 0.008,
      1 + chestInhale * 0.018,
    );
    rig.torsoGroup.rotation.y = Math.sin(t * 0.65) * 0.05;
    const effectiveJaw = isListener
      ? 0
      : Math.max(0, viseme.jawOpen * (1 - viseme.lipClose * 0.72));

    for (const item of rig.glbBinding.morphMeshes) {
      const infl = item.mesh.morphTargetInfluences;
      if (!infl) continue;
      infl[item.openIdx] = effectiveJaw;
      if (item.wideIdx !== undefined) infl[item.wideIdx] = isListener ? 0.1 : viseme.lipWide * 0.7;
      if (item.roundIdx !== undefined) infl[item.roundIdx] = isListener ? 0 : viseme.lipRound * 0.75;
    }
    if (rig.glbBinding.jawBone) {
      rig.glbBinding.jawBone.rotation.x = rig.glbBinding.jawBaseRotX + effectiveJaw * 0.28;
    }
    if (rig.glbBinding.headBone) {
      const nod = isListener
        ? Math.sin(t * 1.45) * 0.055
        : Math.sin(t * 2.1) * 0.025 + emphasisNod;
      rig.glbBinding.headBone.rotation.x = rig.glbBinding.headBaseRotX + nod;
      rig.glbBinding.headBone.rotation.y = rig.glbBinding.headBaseRotY + Math.sin(t * 0.8) * 0.06;
    }
    return;
  }

  // Procedural Parametric Rig Animation: natural chest breathing expansion + subtle shoulder rise
  rig.torsoGroup.position.y = 0.72 + breathCycle * 0.014;
  rig.torsoGroup.scale.set(
    1 + chestInhale * 0.013,
    1 + chestInhale * 0.009,
    1 + chestInhale * 0.022,
  );
  rig.torsoGroup.rotation.y = Math.sin(t * 0.7) * 0.045;

  if (rig.auraHalo) {
    rig.auraHalo.rotation.z = globalSec * 0.22;
    const pulse = 1 + viseme.energy * 0.06 + Math.sin(t * 2.4) * 0.025;
    rig.auraHalo.scale.setScalar(pulse);
  }

  // Natural Blinking
  const blinkCycle = (t + 0.7) % 3.6;
  const blinkClose =
    blinkCycle > 3.42 ? Math.sin(((blinkCycle - 3.42) / 0.18) * Math.PI) : 0;
  const lidRot = -0.36 + blinkClose * 1.38;
  if (rig.leftEyelid) rig.leftEyelid.rotation.x = lidRot;
  if (rig.rightEyelid) rig.rightEyelid.rotation.x = lidRot;

  // Emotion-driven Brows & Posture
  let browY = 0.059;
  let browTilt = 0.05;
  let smileWidth = 1.0;
  let headPitch = 0;

  if (isListener) {
    browY = 0.062;
    browTilt = 0.06;
    smileWidth = 1.06;
    headPitch = 0.01;
  } else if (emotion === 'serious_warning') {
    browY = 0.052;
    browTilt = -0.16;
    smileWidth = 0.88;
    headPitch = 0.05;
  } else if (emotion === 'warm_smile') {
    browY = 0.064;
    browTilt = 0.1;
    smileWidth = 1.18;
    headPitch = -0.02;
  } else if (emotion === 'inspiring') {
    browY = 0.066 + viseme.energy * 0.008;
    browTilt = 0.08;
    smileWidth = 1.08;
    headPitch = -0.04;
  }

  if (rig.leftBrow && rig.rightBrow) {
    const browLift = viseme.energy * 0.004 + wordStress * 0.006;
    rig.leftBrow.position.y = browY + browLift;
    rig.rightBrow.position.y = browY + browLift;
    rig.leftBrow.rotation.z = browTilt;
    rig.rightBrow.rotation.z = -browTilt;
  }

  // Audio-Driven 4-Channel Lip-Sync (strictly closed/calm on listener)
  const effectiveJaw = isListener
    ? 0
    : Math.max(0, viseme.jawOpen * (1 - viseme.lipClose * 0.75));
  if (rig.jawGroup) {
    rig.jawGroup.position.y = -0.075 - effectiveJaw * 0.028;
    rig.jawGroup.rotation.x = effectiveJaw * 0.24;
  }
  const widthScale = isListener
    ? smileWidth
    : Math.max(0.68, Math.min(1.28, smileWidth + viseme.lipWide * 0.26 - viseme.lipRound * 0.3));
  const roundProtrude = isListener ? 0 : viseme.lipRound * 0.012;
  if (rig.upperLip) {
    rig.upperLip.scale.set(1, widthScale, 1 + (isListener ? 0 : viseme.lipRound * 0.35));
    rig.upperLip.position.z = 0.168 + roundProtrude;
  }
  if (rig.lowerLip) {
    rig.lowerLip.scale.set(1, widthScale, 1 + (isListener ? 0 : viseme.lipRound * 0.35));
    rig.lowerLip.position.z = 0.053 + roundProtrude;
  }
  if (rig.mouthCavity) {
    rig.mouthCavity.scale.set(0.95 * widthScale, Math.max(0.1, effectiveJaw * 1.15), 0.4);
  }

  // Head & Arm Gesture Kinematics (with emphasis head-nods on stressed vocal peaks)
  const speechWave = Math.sin(t * 4.2) * (0.12 + viseme.energy * 0.28);
  const headNodAmp = isListener
    ? Math.sin(t * 1.55) * 0.052 // attentive listening nods
    : gesture === 'head_nod'
      ? Math.sin(t * 4.8) * (0.09 + viseme.energy * 0.08) + emphasisNod * 0.75
      : Math.sin(t * 1.9) * 0.024 + emphasisNod;

  rig.headGroup.rotation.x = headPitch + headNodAmp;
  rig.headGroup.rotation.y =
    Math.sin(t * 0.95) * (isListener ? 0.05 : 0.075) +
    (isListener ? 0 : Math.cos(t * 2.8) * wordStress * 0.032);
  rig.headGroup.rotation.z = Math.cos(t * 0.8) * 0.03 + (isListener ? 0 : Math.sin(t * 3.1) * wordStress * 0.024);

  const activeGesture: AvatarGestureId = isListener ? 'calm_idle' : gesture;
  if (
    rig.leftArmPivot &&
    rig.leftForearmPivot &&
    rig.rightArmPivot &&
    rig.rightForearmPivot
  ) {
    if (activeGesture === 'namaste') {
      // Poised, serene Namaste: elbows close to ribs, palms neatly joined at heart center
      const sway = Math.sin(t * 2.0) * 0.022;
      rig.leftArmPivot.rotation.set(-0.46, 0.28, 0.2 + sway);
      rig.leftForearmPivot.rotation.set(-1.38, 0.16, -0.84);
      rig.rightArmPivot.rotation.set(-0.46, -0.28, -0.2 - sway);
      rig.rightForearmPivot.rotation.set(-1.38, -0.16, 0.84);
      rig.leftHandPivot?.rotation.set(0.12, -1.22, -0.14);
      rig.rightHandPivot?.rotation.set(0.12, 1.22, 0.14);
    } else if (activeGesture === 'abhaya_mudra') {
      rig.rightArmPivot.rotation.set(-0.68, -0.14, -0.16);
      rig.rightForearmPivot.rotation.set(-1.58 + Math.sin(t * 2.0) * 0.05, 0.16, 0.12);
      rig.leftArmPivot.rotation.set(-0.2, 0.12, 0.14);
      rig.leftForearmPivot.rotation.set(-0.76, 0, -0.32);
      rig.rightHandPivot?.rotation.set(0.08, 0.12, 0);
      rig.leftHandPivot?.rotation.set(-0.18, -0.45, 0);
    } else if (activeGesture === 'explaining') {
      // Natural conversational presenter gestures: elbows tucked cleanly, palms gently angled inward
      const softWave = speechWave * 0.55;
      rig.leftArmPivot.rotation.set(-0.34 - viseme.energy * 0.14, 0.22, 0.16 + softWave * 0.22);
      rig.leftForearmPivot.rotation.set(-1.02 - softWave * 0.34, 0.12, -0.34);
      rig.rightArmPivot.rotation.set(-0.38 - viseme.energy * 0.16, -0.22, -0.16 - softWave * 0.24);
      rig.rightForearmPivot.rotation.set(-1.08 + softWave * 0.38, -0.12, 0.34);
      rig.leftHandPivot?.rotation.set(-0.18, -0.58, -0.06);
      rig.rightHandPivot?.rotation.set(-0.18, 0.58, 0.06);
    } else {
      rig.leftArmPivot.rotation.set(-0.16, 0.1, 0.11 + breathCycle * 0.02);
      rig.leftForearmPivot.rotation.set(-0.58, 0.06, -0.26);
      rig.rightArmPivot.rotation.set(-0.16, -0.1, -0.11 - breathCycle * 0.02);
      rig.rightForearmPivot.rotation.set(-0.58, -0.06, 0.26);
      rig.leftHandPivot?.rotation.set(-0.1, -0.35, 0);
      rig.rightHandPivot?.rotation.set(-0.1, 0.35, 0);
    }
  }
}

class DigitalHuman3dStage {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private env: StageEnvironmentHandles;
  private toonGrad: THREE.DataTexture;
  private leftSlot = new THREE.Group();
  private rightSlot = new THREE.Group();
  private leftRig: CharacterRigInstance | null = null;
  private rightRig: CharacterRigInstance | null = null;
  private glbLoadingIds = new Set<string>();
  private glbFailedIds = new Set<string>();
  private glbReadyRigs = new Map<string, CharacterRigInstance>();
  private width = 0;
  private height = 0;
  private contextLost = false;
  private disposed = false;
  private isSoftwareGl: boolean;
  private disposables: Array<{ dispose: () => void }> = [];
  private onContextLost: (e: Event) => void;
  private onContextRestored: () => void;

  constructor(initWidth: number, initHeight: number) {
    this.isSoftwareGl = detectSoftwareWebGl();
    const canvas = document.createElement('canvas');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = false;

    this.onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestored = () => {
      this.contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    this.scene = new THREE.Scene();

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Proceed cleanly with 3-point studio lighting
    }

    this.camera = new THREE.PerspectiveCamera(
      34,
      Math.max(0.4, initWidth / Math.max(1, initHeight)),
      0.1,
      60,
    );
    this.camera.position.set(0, 1.48, 2.75);
    this.camera.lookAt(0, 1.38, 0);

    const hemi = new THREE.HemisphereLight(0xc7d2fe, 0x3b1d0a, 1.05);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe4b5, 1.85);
    keyLight.position.set(1.8, 2.6, 2.4);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf59e0b, 1.45);
    rimLight.position.set(-2.0, 2.1, -1.8);
    this.scene.add(rimLight);

    this.toonGrad = this.track(createToonGradientTexture());
    this.scene.add(this.leftSlot, this.rightSlot);
    this.env = this.buildEnvironment();
    this.resize(initWidth, initHeight);
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildEnvironment(): StageEnvironmentHandles {
    const goldMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.24, metalness: 0.88 }),
    );

    // 1. Ancient Temple Courtyard
    const templeGroup = new THREE.Group();
    const stoneMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.85, metalness: 0.08 }),
    );
    const pillarGeo = this.track(new THREE.CylinderGeometry(0.24, 0.28, 4.4, 14));
    const archGeo = this.track(new THREE.TorusGeometry(1.75, 0.16, 10, 28, Math.PI));
    const pL = new THREE.Mesh(pillarGeo, stoneMat);
    pL.position.set(-1.75, 1.4, -1.9);
    const pR = new THREE.Mesh(pillarGeo, stoneMat);
    pR.position.set(1.75, 1.4, -1.9);
    const arch = new THREE.Mesh(archGeo, goldMat);
    arch.position.set(0, 2.05, -1.9);
    const bgWallGeo = this.track(new THREE.PlaneGeometry(9, 9));
    const bgWallMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x170c08, roughness: 0.92 }),
    );
    const bgWall = new THREE.Mesh(bgWallGeo, bgWallMat);
    bgWall.position.set(0, 1.5, -3.2);
    templeGroup.add(pL, pR, arch, bgWall);
    this.scene.add(templeGroup);

    // 2. Cosmic Nakshatra Space + Rotating Saturn Rings
    const cosmicGroup = new THREE.Group();
    const saturnRingGroup = new THREE.Group();
    saturnRingGroup.position.set(0, 1.65, -2.6);
    saturnRingGroup.rotation.set(0.45, 0, -0.22);
    const ringGeo1 = this.track(new THREE.TorusGeometry(1.55, 0.025, 10, 48));
    const ringGeo2 = this.track(new THREE.TorusGeometry(2.05, 0.018, 10, 48));
    const ringMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xb45309,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.85,
      }),
    );
    saturnRingGroup.add(new THREE.Mesh(ringGeo1, ringMat), new THREE.Mesh(ringGeo2, ringMat));
    cosmicGroup.add(saturnRingGroup);
    this.scene.add(cosmicGroup);

    // 3. Sacred Diya Sanctum
    const diyaGroup = new THREE.Group();
    diyaGroup.position.set(0.76, 0.78, 0.42);
    const diyaBaseGeo = this.track(new THREE.CylinderGeometry(0.14, 0.07, 0.07, 16));
    const diyaBase = new THREE.Mesh(diyaBaseGeo, goldMat);
    const flameGeo = this.track(new THREE.ConeGeometry(0.036, 0.13, 12));
    const flameMat = this.track(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const diyaFlame = new THREE.Mesh(flameGeo, flameMat);
    diyaFlame.position.set(0, 0.095, 0);
    const diyaPointLight = new THREE.PointLight(0xff9922, 3.2, 6);
    diyaPointLight.position.set(0, 0.22, 0.1);
    diyaGroup.add(diyaBase, diyaFlame, diyaPointLight);
    this.scene.add(diyaGroup);

    // 4. Floating Translucent 3D Diamond Kundli
    const kundliTex = this.track(createProceduralKundliTexture());
    const kundliGeo = this.track(new THREE.PlaneGeometry(0.95, 0.95));
    const kundliMat = this.track(
      new THREE.MeshBasicMaterial({
        map: kundliTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      }),
    );
    const kundliPlane = new THREE.Mesh(kundliGeo, kundliMat);
    kundliPlane.position.set(0.86, 1.48, 0.15);
    kundliPlane.rotation.y = -0.38;
    kundliPlane.visible = false;
    this.scene.add(kundliPlane);

    // 5. Volumetric Golden God Rays
    const godRaysGroup = new THREE.Group();
    const rayGeo = this.track(new THREE.PlaneGeometry(0.45, 5.2));
    const rayMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    for (let r = 0; r < 4; r++) {
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.position.set(-1.35 + r * 0.9, 2.2, -1.6);
      ray.rotation.z = -0.26 + r * 0.04;
      godRaysGroup.add(ray);
    }
    this.scene.add(godRaysGroup);

    // 6. Floating Golden Sacred Particles
    const emberCount = 40;
    const emberGeo = this.track(new THREE.SphereGeometry(0.014, 6, 6));
    const emberMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const emberInstanced = this.track(new THREE.InstancedMesh(emberGeo, emberMat, emberCount));
    emberInstanced.frustumCulled = false;
    const emberSeeds = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      emberSeeds[i * 3] = ((i * 73.1) % 3.2) - 1.6;
      emberSeeds[i * 3 + 1] = (i * 0.37) % 1;
      emberSeeds[i * 3 + 2] = -1.2 + ((i * 41.7) % 2.2);
    }
    this.scene.add(emberInstanced);

    return {
      templeGroup,
      cosmicGroup,
      diyaGroup,
      diyaFlame,
      diyaPointLight,
      kundliPlane,
      emberInstanced,
      emberSeeds,
      godRaysGroup,
      saturnRingGroup,
    };
  }

  private ensureGlbRigAsync(glbId: string, dnaHash: string): void {
    if (
      this.disposed ||
      this.glbReadyRigs.has(glbId) ||
      this.glbLoadingIds.has(glbId) ||
      this.glbFailedIds.has(glbId)
    ) {
      return;
    }
    const buf = getCachedGlbBuffer(glbId);
    if (!buf || buf.byteLength < 12) {
      this.glbFailedIds.add(glbId);
      return;
    }
    this.glbLoadingIds.add(glbId);

    let settled = false;
    const parseTimeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      this.glbLoadingIds.delete(glbId);
      this.glbFailedIds.add(glbId);
    }, 8000);

    try {
      const loader = new GLTFLoader();
      loader.parse(
        buf.slice(0),
        '',
        (gltf) => {
          window.clearTimeout(parseTimeout);
          if (settled) {
            disposeObject3DDeep(gltf.scene);
            return;
          }
          settled = true;
          this.glbLoadingIds.delete(glbId);
          if (this.disposed) {
            disposeObject3DDeep(gltf.scene);
            return;
          }
          const model = gltf.scene;

          // Auto-normalize bounding box to 1.8m tall centered with feet grounded at y = 0
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const maxDim = Math.max(0.001, size.y || Math.max(size.x, size.z));
          const normScale = 1.8 / maxDim;
          model.scale.setScalar(normScale);
          model.position.set(
            -center.x * normScale,
            -box.min.y * normScale,
            -center.z * normScale,
          );

          const morphMeshes: GlbLipSyncBinding['morphMeshes'] = [];
          let jawBone: THREE.Object3D | null = null;
          let headBone: THREE.Object3D | null = null;

          model.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
              const dict = mesh.morphTargetDictionary;
              const keys = Object.keys(dict);
              const openKey = keys.find((k) => /jawopen|mouthopen|viseme_aa|mth_a|open/i.test(k));
              if (openKey !== undefined) {
                const wideKey = keys.find((k) => /smile|wide|viseme_e|viseme_i/i.test(k));
                const roundKey = keys.find((k) => /funnel|pucker|round|viseme_o|viseme_u/i.test(k));
                morphMeshes.push({
                  mesh,
                  openIdx: dict[openKey],
                  wideIdx: wideKey !== undefined ? dict[wideKey] : undefined,
                  roundIdx: roundKey !== undefined ? dict[roundKey] : undefined,
                });
              }
            }
            if (!jawBone && /jaw|chin/i.test(child.name || '')) {
              jawBone = child;
            }
            if (!headBone && /^head$|mixamorighead/i.test((child.name || '').replace(/[^a-z0-9]/gi, ''))) {
              headBone = child;
            }
          });

          const root = new THREE.Group();
          const torsoGroup = new THREE.Group();
          torsoGroup.add(model);
          root.add(torsoGroup);

          const rig: CharacterRigInstance = {
            dnaHash,
            isCustomGlb: true,
            root,
            torsoGroup,
            headGroup: torsoGroup,
            glbBinding: {
              morphMeshes,
              jawBone,
              jawBaseRotX: jawBone ? (jawBone as THREE.Object3D).rotation.x : 0,
              headBone,
              headBaseRotX: headBone ? (headBone as THREE.Object3D).rotation.x : 0,
              headBaseRotY: headBone ? (headBone as THREE.Object3D).rotation.y : 0,
            },
            disposables: [],
            dispose: () => disposeObject3DDeep(model),
          };
          this.glbReadyRigs.set(glbId, rig);
        },
        () => {
          window.clearTimeout(parseTimeout);
          settled = true;
          this.glbLoadingIds.delete(glbId);
          this.glbFailedIds.add(glbId);
        },
      );
    } catch {
      window.clearTimeout(parseTimeout);
      settled = true;
      this.glbLoadingIds.delete(glbId);
      this.glbFailedIds.add(glbId);
    }
  }

  private syncSlotRig(
    slot: THREE.Group,
    current: CharacterRigInstance | null,
    profile: CharacterDnaProfile,
  ): CharacterRigInstance {
    const hash = computeCharacterDnaHash(profile);

    // If character uses a custom .glb avatar and it's parsed in memory, mount it!
    if (profile.customGlbId) {
      const readyGlb = this.glbReadyRigs.get(profile.customGlbId);
      if (readyGlb) {
        if (current !== readyGlb) {
          if (current && !current.isCustomGlb) {
            slot.remove(current.root);
            current.dispose();
          } else if (current) {
            slot.remove(current.root);
          }
          slot.add(readyGlb.root);
        }
        return readyGlb;
      }
      this.ensureGlbRigAsync(profile.customGlbId, hash);
    }

    if (current && !current.isCustomGlb && current.dnaHash === hash) {
      return current;
    }

    if (current) {
      slot.remove(current.root);
      if (!current.isCustomGlb) current.dispose();
    }

    const built = buildProceduralCharacterRig(profile, this.toonGrad);
    slot.add(built.root);
    return built;
  }

  public isContextLost(): boolean {
    return this.contextLost;
  }

  public resize(targetW: number, targetH: number): void {
    const maxShort = getMobileSafeShortEdgeCap(this.isSoftwareGl);
    const shortEdge = Math.min(targetW, targetH);
    const scale = shortEdge > maxShort ? maxShort / shortEdge : 1;
    const nextW = Math.max(64, Math.round(targetW * scale));
    const nextH = Math.max(64, Math.round(targetH * scale));
    if (nextW === this.width && nextH === this.height) return;
    this.width = nextW;
    this.height = nextH;
    this.renderer.setSize(nextW, nextH, false);
    this.camera.aspect = nextW / Math.max(1, nextH);
    this.camera.updateProjectionMatrix();
  }

  public renderFrame(params: {
    globalSec: number;
    localSec: number;
    sceneProgress: number;
    viseme: LipSyncVisemeSample;
    settings: AvatarShotRigSettings;
    primaryProfile: CharacterDnaProfile;
    secondaryProfile?: CharacterDnaProfile | null;
    activeSpeaker?: 'left' | 'right';
    previewYawOffset?: number;
  }): HTMLCanvasElement {
    const {
      globalSec,
      localSec,
      sceneProgress,
      viseme,
      settings,
      primaryProfile,
      secondaryProfile,
      activeSpeaker = 'left',
      previewYawOffset = 0,
    } = params;
    const { env } = this;
    const isDual = Boolean(secondaryProfile);

    const isPortrait = this.height > this.width * 1.05;

    // 1. Sync 1 or 2 Character Rigs (strictly capped at max 2 rigs on stage)
    this.leftRig = this.syncSlotRig(this.leftSlot, this.leftRig, primaryProfile);
    this.leftSlot.visible = true;

    if (isDual && secondaryProfile) {
      this.rightRig = this.syncSlotRig(this.rightSlot, this.rightRig, secondaryProfile);
      this.rightSlot.visible = true;
      const dualSpacing = isPortrait ? 0.46 : 0.62;
      this.leftSlot.position.set(-dualSpacing, 0, 0.04);
      this.leftSlot.rotation.y = (isPortrait ? 0.22 : 0.28) + previewYawOffset;
      this.rightSlot.position.set(dualSpacing, 0, 0.04);
      this.rightSlot.rotation.y = (isPortrait ? -0.22 : -0.28) + previewYawOffset;
    } else {
      this.rightSlot.visible = false;
      this.leftSlot.position.set(0, 0, 0);
      this.leftSlot.rotation.y = previewYawOffset;
    }

    // 2. Backdrop Visibility & Clear Color
    const isOverlay = settings.backdrop === 'ai_backdrop_overlay';
    if (isOverlay) {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else if (settings.backdrop === 'cosmic_nakshatra') {
      _bgColor.setHex(0x070a1c);
      this.scene.background = _bgColor;
      this.renderer.setClearColor(0x070a1c, 1);
    } else if (settings.backdrop === 'diya_sanctum') {
      _bgColor.setHex(0x160a06);
      this.scene.background = _bgColor;
      this.renderer.setClearColor(0x160a06, 1);
    } else {
      _bgColor.setHex(0x130c09);
      this.scene.background = _bgColor;
      this.renderer.setClearColor(0x130c09, 1);
    }

    env.templeGroup.visible = settings.backdrop === 'temple_courtyard';
    env.cosmicGroup.visible = settings.backdrop === 'cosmic_nakshatra';
    env.diyaGroup.visible =
      settings.backdrop === 'diya_sanctum' || settings.backdrop === 'temple_courtyard';
    env.godRaysGroup.visible = !isOverlay;
    // Split-screen 3D Kundli on the right is strictly reserved for 16:9 landscape (!isPortrait)
    env.kundliPlane.visible =
      !isPortrait && settings.camera === 'over_shoulder_kundli' && !isDual;

    env.saturnRingGroup.rotation.z = -0.22 + globalSec * 0.25;
    env.saturnRingGroup.rotation.y = globalSec * 0.18;
    const flicker = 1 + Math.sin(globalSec * 19.3) * 0.12 + Math.cos(globalSec * 29.7) * 0.08;
    env.diyaFlame.scale.set(1, flicker, 1);
    env.diyaFlame.rotation.z = Math.sin(globalSec * 9.5) * 0.12;
    env.diyaPointLight.intensity = 2.8 + flicker * 0.8 + viseme.energy * 0.5;
    env.kundliPlane.position.y = 1.48 + Math.sin(globalSec * 1.8) * 0.035;

    // 3. Animate Rig(s): Active speaker gets real lip-sync viseme, listener nods naturally
    const leftIsListener = isDual && activeSpeaker === 'right';
    animateCharacterRig({
      rig: this.leftRig,
      globalSec,
      viseme: leftIsListener ? SILENT_VISEME : viseme,
      gesture: settings.gesture,
      emotion: settings.emotion,
      isListener: leftIsListener,
      phaseOffset: 0,
    });

    if (isDual && this.rightRig && secondaryProfile) {
      const rightIsListener = activeSpeaker === 'left';
      animateCharacterRig({
        rig: this.rightRig,
        globalSec,
        viseme: rightIsListener ? SILENT_VISEME : viseme,
        gesture: rightIsListener ? 'calm_idle' : settings.gesture,
        emotion: rightIsListener ? 'calm_devotional' : settings.emotion,
        isListener: rightIsListener,
        phaseOffset: 1.7,
      });
    }

    // 4. Floating Golden Embers
    const count = env.emberInstanced.count;
    for (let i = 0; i < count; i++) {
      const sx = env.emberSeeds[i * 3];
      const phase = (env.emberSeeds[i * 3 + 1] + globalSec * (0.09 + (i % 4) * 0.02)) % 1;
      const sz = env.emberSeeds[i * 3 + 2];
      _dummyObj.position.set(
        sx + Math.sin(globalSec * 1.4 + i) * 0.12,
        0.35 + phase * 2.4,
        sz,
      );
      const s = Math.sin(phase * Math.PI) * (0.65 + (i % 3) * 0.35);
      _dummyObj.scale.setScalar(Math.max(0.01, s));
      _dummyObj.updateMatrix();
      env.emberInstanced.setMatrixAt(i, _dummyObj.matrix);
    }
    env.emberInstanced.instanceMatrix.needsUpdate = true;

    // 5. Responsive Cinematic Camera Director:
    // - 9:16 Portrait Reels: character stays cleanly centered (x = 0) at medium waist-up distance
    //   so shoulders, hands, and temple aura never clip on left/right edges.
    // - 16:9 Landscape: supports full split-screen (Character Left + 3D Kundli Right).
    const t = Math.max(0, Math.min(1, sceneProgress));
    const easeT = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    if (isPortrait) {
      const portraitDualPullback = isDual ? 1.15 : 0;
      const portraitFocusX = isDual ? (activeSpeaker === 'left' ? -0.1 : 0.1) : 0;
      if (settings.camera === 'slow_dolly_in') {
        _camPos.set(
          portraitFocusX + Math.sin(localSec * 0.35) * 0.035,
          1.34,
          3.72 + portraitDualPullback - easeT * 0.38,
        );
        _camLook.set(portraitFocusX * 0.4, 1.24, 0);
      } else if (settings.camera === 'closeup_emotion') {
        _camPos.set(
          isDual ? (activeSpeaker === 'left' ? -0.44 : 0.44) : Math.sin(localSec * 0.4) * 0.025,
          1.44,
          (isDual ? 3.15 : 2.86) - easeT * 0.16,
        );
        _camLook.set(isDual ? (activeSpeaker === 'left' ? -0.44 : 0.44) : 0, 1.38, 0);
      } else if (settings.camera === 'gentle_orbit') {
        const ang = -0.14 + easeT * 0.28;
        const dist = 3.58 + portraitDualPullback;
        _camPos.set(
          Math.sin(ang) * dist,
          1.34 + Math.sin(localSec * 0.55) * 0.03,
          Math.cos(ang) * dist,
        );
        _camLook.set(portraitFocusX * 0.3, 1.24, 0);
      } else {
        // Centered medium waist-up framing (also overrides over_shoulder_kundli in 9:16 portrait!)
        _camPos.set(
          portraitFocusX + Math.sin(localSec * 0.32) * 0.03,
          1.32,
          3.56 + portraitDualPullback - easeT * 0.18,
        );
        _camLook.set(portraitFocusX * 0.4, 1.22, 0);
      }
    } else {
      const dualPullback = isDual ? 0.88 : 0;
      const speakerFocusX = isDual ? (activeSpeaker === 'left' ? -0.14 : 0.14) : 0;

      if (settings.camera === 'slow_dolly_in') {
        _camPos.set(
          speakerFocusX + Math.sin(localSec * 0.4) * 0.08,
          1.42,
          2.72 + dualPullback - easeT * 0.46,
        );
        _camLook.set(speakerFocusX * 0.5, 1.38, 0);
      } else if (settings.camera === 'closeup_emotion') {
        _camPos.set(
          isDual ? (activeSpeaker === 'left' ? -0.58 : 0.58) : Math.sin(localSec * 0.45) * 0.06,
          1.5,
          (isDual ? 1.88 : 1.62) - easeT * 0.14,
        );
        _camLook.set(isDual ? (activeSpeaker === 'left' ? -0.6 : 0.6) : 0, 1.48, 0);
      } else if (settings.camera === 'gentle_orbit') {
        const ang = -0.24 + easeT * 0.48;
        const dist = 2.45 + dualPullback;
        _camPos.set(
          Math.sin(ang) * dist,
          1.44 + Math.sin(localSec * 0.6) * 0.04,
          Math.cos(ang) * dist,
        );
        _camLook.set(speakerFocusX * 0.4, 1.36, 0);
      } else if (settings.camera === 'over_shoulder_kundli' && !isDual) {
        _camPos.set(-0.34 + easeT * 0.14, 1.48, 2.42 - easeT * 0.22);
        _camLook.set(0.28, 1.42, 0.05);
      } else {
        _camPos.set(
          speakerFocusX + Math.sin(localSec * 0.35) * 0.06,
          1.34,
          2.58 + dualPullback - easeT * 0.16,
        );
        _camLook.set(speakerFocusX * 0.5, 1.28, 0);
      }
    }

    this.camera.position.copy(_camPos);
    this.camera.lookAt(_camLook);
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  public dispose(): void {
    this.disposed = true;
    try {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    } catch {
      // ignore
    }
    if (this.leftRig && !this.leftRig.isCustomGlb) this.leftRig.dispose();
    if (this.rightRig && !this.rightRig.isCustomGlb) this.rightRig.dispose();
    this.glbReadyRigs.forEach((r) => r.dispose());
    this.glbReadyRigs.clear();
    this.glbLoadingIds.clear();
    this.glbFailedIds.clear();
    this.leftRig = null;
    this.rightRig = null;

    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // ignore
      }
    }
    this.disposables = [];
    try {
      this.envRenderTarget?.dispose();
      this.envRenderTarget = null;
    } catch {
      // ignore
    }
    try {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.width = 0;
      this.renderer.domElement.height = 0;
    } catch {
      // ignore
    }
  }
}

let sharedStage: DigitalHuman3dStage | null = null;
let webglUnavailable = false;

/**
 * Renders a deterministic 3D Digital Human frame (Solo or Dual-Stage Dialogue) onto the master 2D canvas.
 * Automatically falls back to a dignified 2D Canvas character portrait with the exact same DNA colors,
 * headwear, tilak, and viseme lip-sync if WebGL is unavailable on the device.
 */
export function compositeDigitalHuman3dOntoCanvas(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  localSec: number;
  sceneProgress: number;
  viseme: LipSyncVisemeSample;
  settings: AvatarShotRigSettings;
  cast?: ShotCastConfig;
  primaryProfileOverride?: CharacterDnaProfile;
  previewYawOffset?: number;
}): boolean {
  const {
    ctx,
    width,
    height,
    globalSec,
    localSec,
    sceneProgress,
    viseme,
    settings,
    cast,
    primaryProfileOverride,
    previewYawOffset = 0,
  } = params;

  const primaryProfile =
    primaryProfileOverride ||
    getCharacterProfileById(cast?.primaryCharacterId || DEFAULT_PRIMARY_CHARACTER_ID);
  const isDual = !primaryProfileOverride && cast?.mode === 'dual_dialogue';
  const secondaryProfile = isDual
    ? getCharacterProfileById(cast?.secondaryCharacterId || DEFAULT_SECONDARY_CHARACTER_ID)
    : null;
  const activeSpeaker = cast?.activeSpeaker || 'left';

  if (!webglUnavailable && width > 0 && height > 0) {
    try {
      if (!sharedStage || sharedStage.isContextLost()) {
        sharedStage?.dispose();
        sharedStage = new DigitalHuman3dStage(width, height);
      }
      sharedStage.resize(width, height);
      const glCanvas = sharedStage.renderFrame({
        globalSec,
        localSec,
        sceneProgress,
        viseme,
        settings,
        primaryProfile,
        secondaryProfile,
        activeSpeaker,
        previewYawOffset,
      });
      if (glCanvas && glCanvas.width > 0 && glCanvas.height > 0) {
        ctx.save();
        ctx.drawImage(glCanvas, 0, 0, width, height);
        ctx.restore();
        return true;
      }
    } catch {
      webglUnavailable = true;
      if (sharedStage) {
        sharedStage.dispose();
        sharedStage = null;
      }
    }
  }

  // Graceful Automatic 2D Canvas Fallback (respects Character DNA + Dual Stage!)
  drawDigitalHuman2dFallback({
    ctx,
    width,
    height,
    globalSec,
    sceneProgress,
    viseme,
    settings,
    primaryProfile,
    secondaryProfile,
    activeSpeaker,
  });
  return false;
}

/**
 * Helper for the interactive live 3D preview canvas inside Character DNA Studio modal.
 */
export function renderCharacterDnaPreviewFrame(params: {
  canvas: HTMLCanvasElement;
  profile: CharacterDnaProfile;
  globalSec: number;
  viseme: LipSyncVisemeSample;
  gesture: AvatarGestureId;
  emotion: AvatarEmotionId;
  backdrop: AvatarBackdropId;
  yawOffset?: number;
}): void {
  const { canvas, profile, globalSec, viseme, gesture, emotion, backdrop, yawOffset = 0 } = params;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  compositeDigitalHuman3dOntoCanvas({
    ctx,
    width: canvas.width,
    height: canvas.height,
    globalSec,
    localSec: globalSec,
    sceneProgress: 0.35,
    viseme,
    settings: {
      gesture,
      emotion,
      camera: 'medium_waist',
      backdrop,
    },
    primaryProfileOverride: profile,
    previewYawOffset: yawOffset,
  });
}

/**
 * Cleanly frees GPU VRAM, geometries, materials, textures, and WebGL context after MP4 export.
 */
export function disposeDigitalHuman3dRenderer(): void {
  if (sharedStage) {
    sharedStage.dispose();
    sharedStage = null;
  }
  webglUnavailable = false;
}

function drawSingle2dFallbackActor(params: {
  ctx: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  scale: number;
  globalSec: number;
  viseme: LipSyncVisemeSample;
  gesture: AvatarGestureId;
  profile: CharacterDnaProfile;
  isListener: boolean;
}): void {
  const { ctx, cx, cy, scale, globalSec, viseme, gesture, profile, isListener } = params;
  const breath = Math.sin(globalSec * 2.2) * (scale * 0.015);

  ctx.save();
  ctx.translate(cx, cy + breath);

  // Warm Halo
  const halo = ctx.createRadialGradient(0, -scale * 0.18, scale * 0.08, 0, -scale * 0.18, scale * 0.72);
  halo.addColorStop(
    0,
    `rgba(251, 191, 36, ${(0.28 + (isListener ? 0 : viseme.energy * 0.18)).toFixed(2)})`,
  );
  halo.addColorStop(1, 'transparent');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -scale * 0.18, scale * 0.72, 0, Math.PI * 2);
  ctx.fill();

  // Outfit Shoulders
  ctx.fillStyle = profile.primaryOutfitHex || '#D97706';
  ctx.beginPath();
  ctx.ellipse(0, scale * 0.42, scale * 0.48, scale * 0.42, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(scale * 0.48, scale * 0.76);
  ctx.lineTo(-scale * 0.48, scale * 0.76);
  ctx.closePath();
  ctx.fill();

  if (profile.angavastramEnabled) {
    ctx.fillStyle = profile.secondaryOutfitHex || '#881337';
    ctx.fillRect(-scale * 0.32, scale * 0.12, scale * 0.12, scale * 0.62);
    ctx.fillRect(scale * 0.2, scale * 0.12, scale * 0.12, scale * 0.62);
  }

  // Neck & Head
  ctx.fillStyle = profile.skinToneHex || '#F5C7A5';
  ctx.fillRect(-scale * 0.09, -scale * 0.04, scale * 0.18, scale * 0.22);
  ctx.beginPath();
  ctx.ellipse(0, -scale * 0.2, scale * 0.24 * (profile.faceWidth || 1), scale * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair (strictly top crown above forehead)
  if (profile.hairStyle !== 'bald_shikha') {
    ctx.fillStyle = profile.hairColorHex || '#1C1917';
    ctx.beginPath();
    ctx.ellipse(0, -scale * 0.4, scale * 0.24 * (profile.faceWidth || 1), scale * 0.13, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Optional neat lower-chin beard (strictly below mouth)
  if (
    profile.beardStyle === 'short_trimmed' ||
    profile.beardStyle === 'royal_full' ||
    profile.beardStyle === 'sage_long'
  ) {
    ctx.fillStyle = profile.hairColorHex || '#1C1917';
    ctx.beginPath();
    ctx.ellipse(
      0,
      scale * 0.04,
      scale * 0.15 * (profile.jawStrength || 1),
      scale * (profile.beardStyle === 'sage_long' ? 0.16 : 0.075),
      0,
      0,
      Math.PI,
    );
    ctx.fill();
  }

  // Headwear (Mukut / Pagdi)
  if (profile.headwear === 'royal_mukut') {
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.moveTo(-scale * 0.2, -scale * 0.42);
    ctx.lineTo(0, -scale * 0.68);
    ctx.lineTo(scale * 0.2, -scale * 0.42);
    ctx.closePath();
    ctx.fill();
  } else if (profile.headwear === 'saffron_pagdi') {
    ctx.fillStyle = profile.primaryOutfitHex || '#EA580C';
    ctx.beginPath();
    ctx.ellipse(0, -scale * 0.46, scale * 0.27, scale * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tilak
  if (profile.tilakStyle === 'tripundra') {
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(-scale * 0.07, -scale * 0.34, scale * 0.14, scale * 0.015);
    ctx.fillRect(-scale * 0.06, -scale * 0.31, scale * 0.12, scale * 0.015);
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(0, -scale * 0.32, scale * 0.022, 0, Math.PI * 2);
    ctx.fill();
  } else if (profile.tilakStyle === 'chandan_tilak') {
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(-scale * 0.016, -scale * 0.37, scale * 0.032, scale * 0.09);
  } else if (profile.tilakStyle === 'kumkum_bindi') {
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(0, -scale * 0.3, scale * 0.024, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blinking Eyes
  const blink = (globalSec + 0.5) % 3.6 > 3.45 ? 0.15 : 1;
  ctx.fillStyle = profile.eyeColorHex || '#1C1917';
  ctx.beginPath();
  ctx.ellipse(-scale * 0.085, -scale * 0.22, scale * 0.026, scale * 0.02 * blink, 0, 0, Math.PI * 2);
  ctx.ellipse(scale * 0.085, -scale * 0.22, scale * 0.026, scale * 0.02 * blink, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mouth
  const effViseme = isListener ? SILENT_VISEME : viseme;
  const mouthOpen = Math.max(0.014, effViseme.jawOpen * (1 - effViseme.lipClose * 0.7) * 0.085) * scale;
  const mouthW = (0.065 + effViseme.lipWide * 0.025 - effViseme.lipRound * 0.02) * scale;
  ctx.fillStyle = '#3F0E14';
  ctx.beginPath();
  ctx.ellipse(0, -scale * 0.075, mouthW, mouthOpen, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9F4A3B';
  ctx.lineWidth = Math.max(2, scale * 0.012);
  ctx.stroke();

  if (!isListener && gesture === 'namaste') {
    ctx.fillStyle = profile.skinToneHex || '#F5C7A5';
    ctx.beginPath();
    ctx.moveTo(0, scale * 0.12);
    ctx.lineTo(scale * 0.075, scale * 0.34);
    ctx.lineTo(-scale * 0.075, scale * 0.34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawDigitalHuman2dFallback(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  sceneProgress: number;
  viseme: LipSyncVisemeSample;
  settings: AvatarShotRigSettings;
  primaryProfile: CharacterDnaProfile;
  secondaryProfile: CharacterDnaProfile | null;
  activeSpeaker: 'left' | 'right';
}): void {
  const {
    ctx,
    width,
    height,
    globalSec,
    sceneProgress,
    viseme,
    settings,
    primaryProfile,
    secondaryProfile,
    activeSpeaker,
  } = params;
  const cx = width * 0.5;
  const cy = height * 0.45;
  const isDual = Boolean(secondaryProfile);
  const scale =
    Math.min(width, height) *
    (isDual ? 0.3 : settings.camera === 'closeup_emotion' ? 0.52 : 0.42);
  const zoom = settings.camera === 'slow_dolly_in' ? 1 + sceneProgress * 0.07 : 1;

  ctx.save();
  if (settings.backdrop !== 'ai_backdrop_overlay') {
    const bg = ctx.createRadialGradient(cx, cy * 0.85, scale * 0.1, cx, cy, Math.max(width, height) * 0.8);
    bg.addColorStop(0, settings.backdrop === 'cosmic_nakshatra' ? '#1e1b4b' : '#451a03');
    bg.addColorStop(1, '#09090b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.translate(cx, cy);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);

  if (isDual && secondaryProfile) {
    drawSingle2dFallbackActor({
      ctx,
      cx: width * 0.3,
      cy,
      scale,
      globalSec,
      viseme,
      gesture: settings.gesture,
      profile: primaryProfile,
      isListener: activeSpeaker === 'right',
    });
    drawSingle2dFallbackActor({
      ctx,
      cx: width * 0.7,
      cy,
      scale,
      globalSec: globalSec + 1.4,
      viseme,
      gesture: settings.gesture,
      profile: secondaryProfile,
      isListener: activeSpeaker === 'left',
    });
  } else {
    drawSingle2dFallbackActor({
      ctx,
      cx,
      cy,
      scale,
      globalSec,
      viseme,
      gesture: settings.gesture,
      profile: primaryProfile,
      isListener: false,
    });
  }
  ctx.restore();
}
