/**
 * Future-Ready Pluggable Animation Driver Registry (60fps Canvas Pipeline)
 *
 * Allows modular animation drivers to plug directly into the 60fps canvas timeline
 * & WebCodecs MP4 exporter without rewriting motionThemes.ts or browserNativeMp4Engine.ts.
 *
 * Future plug-ins supported cleanly by this contract:
 *  - Phoneme Lip-Sync Driver (viseme timeline -> exact mouth shapes)
 *  - Eye-Blink & Facial Expression Driver (emotion keyframes)
 *  - Lottie / JSON Rig Importer Driver
 *  - External AI Video / Frame Synthesis Driver
 *
 * Shipped Built-In Drivers (Active Today):
 *  1. `audio_amplitude_sync` — Real-time Audio-Amplitude Mouth/Pulse Sync (from 60Hz Voice Envelope)
 *  2. `procedural_auto_blink` — Natural periodic eye-blink & subtle breathing cadence
 */

export type AnimationDriverCategory =
  | 'audio_sync'
  | 'facial_expression'
  | 'rig_import'
  | 'external_video'
  | 'custom';

export interface DriverFrameInput {
  /** Global timeline timestamp in seconds */
  globalSec: number;
  /** Time within the current scene in seconds */
  localSec: number;
  /** Normalized progress within current scene (0..1) */
  sceneProgress: number;
  /** Instantaneous normalized voice audio amplitude (0..1) from 60Hz RMS envelope or AnalyserNode */
  audioEnergy: number;
  /** Whether voice narration is actively present on the timeline */
  hasVoiceAudio: boolean;
  /** Active shot index (0-based) */
  sceneIndex: number;
  /** Optional scene text for future phoneme / emotion drivers */
  sceneText?: string;
  /** Optional active spoken word for future viseme lip-sync drivers */
  activeWord?: string;
  /** Optional active browser motion theme (e.g. 'anime-dramatic') */
  motionTheme?: string;
  /** Canvas width & height */
  width: number;
  height: number;
}

export interface DriverFrameOutput {
  /** Mouth articulation openness (0 = closed, 1 = wide open syllable) */
  mouthOpenness: number;
  /** Optional viseme shape hint for future phoneme drivers */
  viseme?: 'rest' | 'aa' | 'ee' | 'oo' | 'fv' | 'mbp';
  /** Eye-blink closure (0 = open, 1 = fully blinked) */
  blinkAmount: number;
  /** Subtle head tilt in radians */
  headTiltRad: number;
  /** Audio-reactive energy pulse (0..1) for glowing aura, gesture emphasis, and props */
  energyPulse: number;
  /** Extra expressive gesture boost (0..1) during vocal peaks */
  gestureBoost: number;
  /** Extra dramatic rim-light / speed-line impact intensity (0..1) for Dramatic 2D mode */
  impactBoost: number;
  /** Optional custom overlay hook rendered over the character stage by external plugins */
  customOverlayDraws: Array<
    (ctx: CanvasRenderingContext2D, stageRect: { x: number; y: number; w: number; h: number }) => void
  >;
}

export interface AnimationDriver {
  id: string;
  name: string;
  description: string;
  category: AnimationDriverCategory;
  /** Lower priority runs earlier; higher priority can override/blend outputs */
  priority: number;
  enabled: boolean;
  computeFrameState: (
    input: DriverFrameInput,
    current: DriverFrameOutput,
  ) => Partial<DriverFrameOutput> | void;
}

const driverRegistry = new Map<string, AnimationDriver>();

/**
 * Built-In Driver #1: Real-Time Audio-Amplitude Mouth & Pulse Sync
 * Maps the 60Hz RMS voice amplitude envelope directly to smooth syllable-shaped
 * mouth articulation, gesture emphasis, and luminous aura pulse.
 */
export const AUDIO_AMPLITUDE_SYNC_DRIVER: AnimationDriver = {
  id: 'audio_amplitude_sync',
  name: 'Audio-Amplitude Mouth & Pulse Sync',
  description: 'Drives 60fps mouth articulation, gesture emphasis & aura pulse from real voice energy.',
  category: 'audio_sync',
  priority: 10,
  enabled: true,
  computeFrameState(input) {
    const rawEnergy = Math.max(0, Math.min(1, Number.isFinite(input.audioEnergy) ? input.audioEnergy : 0));

    // When real voice audio is present, modulate mouth articulation cleanly from amplitude + natural syllable ripple
    let mouthOpenness = 0;
    let energyPulse = rawEnergy;
    let gestureBoost = 0;
    let viseme: DriverFrameOutput['viseme'] = 'rest';

    if (input.hasVoiceAudio) {
      const syllableWave = 0.72 + 0.28 * Math.sin(input.globalSec * 24 + input.sceneIndex * 1.3);
      mouthOpenness = rawEnergy > 0.04 ? Math.min(1, Math.pow(rawEnergy, 0.78) * 1.25 * syllableWave) : 0;
      gestureBoost = Math.min(1, rawEnergy * 1.15);
      if (mouthOpenness > 0.62) viseme = 'aa';
      else if (mouthOpenness > 0.34) viseme = 'ee';
      else if (mouthOpenness > 0.14) viseme = 'oo';
      else viseme = 'rest';
    } else if (input.activeWord && input.activeWord.trim().length > 0) {
      // Caption-timed narration fallback so 2D characters still animate expressively even without uploaded voice
      const cadence = Math.max(0, Math.sin(input.globalSec * 14.5) * 0.5 + 0.5);
      const breath = 0.55 + 0.45 * Math.sin(input.globalSec * 4.2);
      mouthOpenness = Math.min(0.85, cadence * breath * 0.78);
      energyPulse = Math.max(rawEnergy, mouthOpenness * 0.45);
      gestureBoost = mouthOpenness * 0.55;
      viseme = mouthOpenness > 0.48 ? 'aa' : mouthOpenness > 0.2 ? 'ee' : 'rest';
    }

    return {
      mouthOpenness,
      viseme,
      energyPulse,
      gestureBoost,
    };
  },
};

/**
 * Built-In Driver #2: Procedural Auto-Blink & Natural Breathing Head Cadence
 * Keeps 2D articulated characters looking alive with subtle realistic blinks (~every 3.4s)
 * and gentle conversational head nods synced to vocal peaks.
 */
export const PROCEDURAL_AUTO_BLINK_DRIVER: AnimationDriver = {
  id: 'procedural_auto_blink',
  name: 'Natural Eye-Blink & Head Cadence',
  description: 'Adds natural 60fps blink cycles and subtle conversational head movement.',
  category: 'facial_expression',
  priority: 20,
  enabled: true,
  computeFrameState(input, current) {
    // Periodic natural blink every ~3.4 seconds lasting ~0.16s
    const blinkCycle = (input.globalSec + input.sceneIndex * 0.9) % 3.4;
    let blinkAmount = 0;
    if (blinkCycle > 3.24) {
      const norm = (blinkCycle - 3.24) / 0.16;
      blinkAmount = Math.sin(norm * Math.PI);
    }

    const breathingTilt = Math.sin(input.globalSec * 1.85) * 0.032;
    const speakNod = Math.sin(input.globalSec * 6.4) * 0.042 * current.energyPulse;

    return {
      blinkAmount: Math.max(0, Math.min(1, blinkAmount)),
      headTiltRad: breathingTilt + speakNod,
    };
  },
};

/**
 * Built-In Driver #3: Dramatic 2D Impact & Rim-Glow Pulse
 * Activates automatically in "Anime / Dramatic 2D" theme to accentuate scene entries
 * and vocal peaks with punchy 2D rim-light & gesture energy (pure 60fps canvas FX).
 */
export const DRAMATIC_IMPACT_PULSE_DRIVER: AnimationDriver = {
  id: 'dramatic_impact_pulse',
  name: 'Dramatic 2D Impact & Rim-Glow',
  description: 'Boosts rim-light aura, speed-line intensity & punchy gestures in Anime / Dramatic 2D mode.',
  category: 'custom',
  priority: 30,
  enabled: true,
  computeFrameState(input, current) {
    if (input.motionTheme !== 'anime-dramatic') return;
    const entryPunch = input.localSec < 0.42 ? Math.pow(1 - input.localSec / 0.42, 2) * 0.55 : 0;
    const beatWave = (Math.sin(input.globalSec * 7.5) * 0.5 + 0.5) * 0.16;
    const impactBoost = Math.max(
      0,
      Math.min(1, entryPunch + current.energyPulse * 0.65 + beatWave),
    );
    return {
      energyPulse: Math.min(1, Math.max(current.energyPulse, impactBoost * 0.85)),
      gestureBoost: Math.min(1, current.gestureBoost + impactBoost * 0.35),
      impactBoost,
    };
  },
};

// Register default built-in drivers on module load
driverRegistry.set(AUDIO_AMPLITUDE_SYNC_DRIVER.id, AUDIO_AMPLITUDE_SYNC_DRIVER);
driverRegistry.set(PROCEDURAL_AUTO_BLINK_DRIVER.id, PROCEDURAL_AUTO_BLINK_DRIVER);
driverRegistry.set(DRAMATIC_IMPACT_PULSE_DRIVER.id, DRAMATIC_IMPACT_PULSE_DRIVER);

export function registerAnimationDriver(driver: AnimationDriver): void {
  driverRegistry.set(driver.id, driver);
}

export function unregisterAnimationDriver(driverId: string): void {
  driverRegistry.delete(driverId);
}

export function setAnimationDriverEnabled(driverId: string, enabled: boolean): void {
  const existing = driverRegistry.get(driverId);
  if (existing) {
    driverRegistry.set(driverId, { ...existing, enabled });
  }
}

export function listAnimationDrivers(): AnimationDriver[] {
  return Array.from(driverRegistry.values()).sort((a, b) => a.priority - b.priority);
}

/**
 * Evaluates all enabled AnimationDrivers in priority order for the current 60fps frame.
 */
export function evaluateAnimationDrivers(input: DriverFrameInput): DriverFrameOutput {
  const state: DriverFrameOutput = {
    mouthOpenness: 0,
    viseme: 'rest',
    blinkAmount: 0,
    headTiltRad: 0,
    energyPulse: Math.max(0, Math.min(1, input.audioEnergy || 0)),
    gestureBoost: 0,
    impactBoost: 0,
    customOverlayDraws: [],
  };

  const ordered = listAnimationDrivers();
  for (const driver of ordered) {
    if (!driver.enabled) continue;
    try {
      const patch = driver.computeFrameState(input, state);
      if (!patch) continue;
      if (typeof patch.mouthOpenness === 'number') state.mouthOpenness = patch.mouthOpenness;
      if (patch.viseme) state.viseme = patch.viseme;
      if (typeof patch.blinkAmount === 'number') state.blinkAmount = patch.blinkAmount;
      if (typeof patch.headTiltRad === 'number') state.headTiltRad = patch.headTiltRad;
      if (typeof patch.energyPulse === 'number') state.energyPulse = patch.energyPulse;
      if (typeof patch.gestureBoost === 'number') state.gestureBoost = patch.gestureBoost;
      if (typeof patch.impactBoost === 'number') state.impactBoost = patch.impactBoost;
      if (Array.isArray(patch.customOverlayDraws) && patch.customOverlayDraws.length > 0) {
        state.customOverlayDraws.push(...patch.customOverlayDraws);
      }
    } catch {
      // Never allow a third-party/future animation driver to crash the 60fps render loop
    }
  }

  return state;
}
