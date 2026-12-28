import { drawBlueprint2dScene } from '../../services/blueprint2dSceneEngine';
import {
  validateAndAutoFixBlueprint,
  type BlueprintPreflightReport,
} from '../../services/blueprintSchemaValidator';
import type { BlueprintShotSpec } from '../../services/mp4DirectorService';
import {
  listMp4HistoryProjects,
  loadActiveMp4WorkspaceSnapshot,
} from '../../services/mp4StudioSessionStore';
import { loadWorkspaceFiles } from '../../services/storage';
import { loadWorkspaceFilesFromDb } from '../../services/workspaceDb';
import {
  FramingMode,
  JsonSceneClipData,
  MotionPreset,
  ReelMediaClip,
  TransitionPreset,
} from './types';

export interface WorkspaceJsonSource {
  id: string;
  label: string;
  sourceTag: 'Active MP4 Studio' | 'Workspace File' | 'Saved Project';
  rawJson: string;
  sceneCount: number;
  totalDurationSec: number;
  previewTitles: string[];
}

export interface ParsedJsonSceneResult {
  ok: boolean;
  error?: string;
  blueprintTitle: string;
  scenes: JsonSceneClipData[];
  preflight?: BlueprintPreflightReport;
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function createSyntheticShotFromStoryboardScene(
  sceneObj: Record<string, unknown>,
  idx: number,
  rootObj: Record<string, unknown>,
): {
  shot: BlueprintShotSpec;
  primaryBg: string;
  secondaryBg: string;
  accentColor: string;
  metallicAccent: string;
} {
  const customAnim =
    sceneObj.customAnim && typeof sceneObj.customAnim === 'object'
      ? (sceneObj.customAnim as Record<string, unknown>)
      : null;

  const primaryBg =
    (typeof customAnim?.bgTop === 'string' && customAnim.bgTop) ||
    (typeof sceneObj.bgTop === 'string' && sceneObj.bgTop) ||
    '#0B0620';
  const secondaryBg =
    (typeof customAnim?.bgBottom === 'string' && customAnim.bgBottom) ||
    (typeof sceneObj.bgBottom === 'string' && sceneObj.bgBottom) ||
    '#1E1B4B';
  const accentColor =
    (typeof customAnim?.accent === 'string' && customAnim.accent) ||
    '#F59E0B';
  const metallicAccent =
    (typeof customAnim?.glowColor === 'string' && customAnim.glowColor) ||
    '#FDE68A';

  if (customAnim?.blueprintShot && typeof customAnim.blueprintShot === 'object') {
    const bpShot = customAnim.blueprintShot as BlueprintShotSpec;
    return {
      shot: bpShot,
      primaryBg,
      secondaryBg,
      accentColor,
      metallicAccent,
    };
  }

  const title =
    (typeof sceneObj.title === 'string' && sceneObj.title.trim()) ||
    (typeof sceneObj.visual === 'string' && sceneObj.visual.trim().slice(0, 42)) ||
    (typeof rootObj.title === 'string' && rootObj.title.trim()) ||
    `Scene ${idx + 1}`;

  const caption =
    (typeof sceneObj.caption === 'string' && sceneObj.caption.trim()) ||
    (typeof sceneObj.narration === 'string' && sceneObj.narration.trim()) ||
    title;

  const durationSec = clamp(Number(sceneObj.durationSec ?? sceneObj.duration ?? 4), 1.5, 30);

  const syntheticShot: BlueprintShotSpec = {
    title: title.slice(0, 48),
    badge: `SCENE ${idx + 1}`,
    narration: typeof sceneObj.narration === 'string' ? sceneObj.narration : caption,
    captionText: caption,
    durationSec,
    sceneType: 'custom',
    background: 'blank_canvas',
    canvasGradient: {
      type: 'linear',
      angleDeg: 180,
      stops: [
        { offset: 0, color: primaryBg },
        { offset: 1, color: secondaryBg },
      ],
    },
    backgroundShapes: [
      {
        kind: 'circle',
        cx: 50,
        cy: 42,
        r: 22,
        fill: accentColor,
        opacity: 0.14,
        motion: { type: 'pulse', speed: 1.2, amp: 0.1 },
      },
      {
        kind: 'ring',
        cx: 50,
        cy: 42,
        r: 25,
        stroke: metallicAccent,
        strokeWidth: 2,
        opacity: 0.35,
        motion: { type: 'rotate', speed: 0.12 },
      },
      {
        kind: 'text',
        text: title.slice(0, 48),
        x: 50,
        y: 42,
        fontSize: 28,
        fill: '#FFF8E7',
        strokeColor: '#05030F',
        strokeWidth: 3,
        textOutline: true,
        align: 'center',
      },
    ],
    characters: [],
    props: [],
    cameraKeyframes: [
      { t: 0, x: 50, y: 50, zoom: 1, easing: 'ease_in_out' },
      { t: 1, x: 50, y: 49, zoom: 1.07, easing: 'ease_in_out' },
    ],
  };

  return {
    shot: syntheticShot,
    primaryBg,
    secondaryBg,
    accentColor,
    metallicAccent,
  };
}

export function parseOmniFlowJsonToSceneClips(
  rawJson: string,
  sourceLabel = 'Imported Blueprint',
): ParsedJsonSceneResult {
  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Please paste or select an OmniFlow animation JSON blueprint first.',
      blueprintTitle: sourceLabel,
      scenes: [],
    };
  }

  let parsedObj: unknown;
  try {
    parsedObj = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Invalid JSON syntax. Please check braces/quotes and try again.',
      blueprintTitle: sourceLabel,
      scenes: [],
    };
  }

  if (!parsedObj || typeof parsedObj !== 'object') {
    return {
      ok: false,
      error: 'JSON root must be an OmniFlow blueprint or storyboard object.',
      blueprintTitle: sourceLabel,
      scenes: [],
    };
  }

  const root = parsedObj as Record<string, unknown>;
  const blueprintId = `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  // Case 1: Standard Master Blueprint (`shots[]`)
  if (Array.isArray(root.shots) && root.shots.length > 0) {
    let fixedBlueprint = root;
    let preflightReport: BlueprintPreflightReport | undefined;
    try {
      const validation = validateAndAutoFixBlueprint(trimmed);
      preflightReport = validation.preflight;
      if (
        validation.fixedObject &&
        Array.isArray(validation.fixedObject.shots) &&
        validation.fixedObject.shots.length > 0
      ) {
        fixedBlueprint = validation.fixedObject;
      }
    } catch {
      // Fallback safely to raw parsed shots if validator encounters a partial custom draft
    }

    const shots = Array.isArray(fixedBlueprint.shots)
      ? (fixedBlueprint.shots as BlueprintShotSpec[])
      : [];
    if (shots.length === 0) {
      return {
        ok: false,
        error: 'Blueprint contains no valid shots.',
        blueprintTitle: sourceLabel,
        scenes: [],
      };
    }

    const style = (fixedBlueprint.style && typeof fixedBlueprint.style === 'object'
      ? fixedBlueprint.style
      : {}) as Record<string, unknown>;
    const lighting = (fixedBlueprint.lighting && typeof fixedBlueprint.lighting === 'object'
      ? fixedBlueprint.lighting
      : {}) as Record<string, unknown>;

    const blueprintTitle =
      (typeof fixedBlueprint.presetName === 'string' && fixedBlueprint.presetName.trim()) ||
      (typeof fixedBlueprint.topic === 'string' && fixedBlueprint.topic.trim()) ||
      sourceLabel;

    const primaryBg = (typeof style.primaryBg === 'string' && style.primaryBg) || '#0B0620';
    const secondaryBg = (typeof style.secondaryBg === 'string' && style.secondaryBg) || '#1E1B4B';
    const accentColor = (typeof style.accentGlow === 'string' && style.accentGlow) || '#F59E0B';
    const metallicAccent =
      (typeof style.metallicAccent === 'string' && style.metallicAccent) || '#FDE68A';
    const glowIntensity = clamp(Number(lighting.glowIntensity ?? 0.88), 0.2, 1.5);
    const volumetricLayers = Math.round(clamp(Number(lighting.volumetricLayers ?? 3), 1, 6));
    const brandName = typeof fixedBlueprint.brandName === 'string' ? fixedBlueprint.brandName : '';
    const brandLanguage = typeof fixedBlueprint.language === 'string' ? fixedBlueprint.language : 'hi';
    const visualPreset =
      typeof fixedBlueprint.visualPreset === 'string' ? fixedBlueprint.visualPreset : '';

    const scenes: JsonSceneClipData[] = shots.map((shot, idx) => {
      const durationSec = clamp(Number(shot.durationSec ?? 4), 1.5, 45);
      const narration = typeof shot.narration === 'string' ? shot.narration : '';
      const captionText =
        (typeof shot.captionText === 'string' && shot.captionText.trim()) || narration;

      return {
        blueprintId,
        sourceLabel: blueprintTitle,
        sceneIndex: idx,
        totalScenesInSource: shots.length,
        shot: shot as unknown as Record<string, unknown>,
        primaryBg,
        secondaryBg,
        accentColor,
        metallicAccent,
        glowIntensity,
        volumetricLayers,
        brandName,
        brandLanguage,
        visualPreset,
        narrationText: narration,
        captionText,
        defaultDurationSec: Math.round(durationSec * 10) / 10,
      };
    });

    return {
      ok: true,
      blueprintTitle,
      scenes,
      ...(preflightReport ? { preflight: preflightReport } : {}),
    };
  }

  // Case 2: MP4 Studio Storyboard (`scenes[]`)
  if (Array.isArray(root.scenes) && root.scenes.length > 0) {
    const rawScenes = root.scenes.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
    );
    if (rawScenes.length === 0) {
      return {
        ok: false,
        error: 'Storyboard JSON has no renderable scenes.',
        blueprintTitle: sourceLabel,
        scenes: [],
      };
    }

    const blueprintTitle =
      (typeof root.title === 'string' && root.title.trim()) ||
      (typeof root.topic === 'string' && root.topic.trim()) ||
      sourceLabel;

    const brandName = typeof root.brandName === 'string' ? root.brandName : '';
    const brandLanguage = typeof root.language === 'string' ? root.language : 'hi';

    const scenes: JsonSceneClipData[] = rawScenes.map((sceneObj, idx) => {
      const built = createSyntheticShotFromStoryboardScene(sceneObj, idx, root);
      const durationSec = clamp(
        Number(built.shot.durationSec ?? sceneObj.durationSec ?? 4),
        1.5,
        45,
      );
      const narration =
        (typeof sceneObj.narration === 'string' && sceneObj.narration) ||
        built.shot.narration ||
        '';
      const captionText =
        (typeof sceneObj.caption === 'string' && sceneObj.caption.trim()) ||
        (typeof built.shot.captionText === 'string' && built.shot.captionText.trim()) ||
        narration;

      return {
        blueprintId,
        sourceLabel: blueprintTitle,
        sceneIndex: idx,
        totalScenesInSource: rawScenes.length,
        shot: built.shot as unknown as Record<string, unknown>,
        primaryBg: built.primaryBg,
        secondaryBg: built.secondaryBg,
        accentColor: built.accentColor,
        metallicAccent: built.metallicAccent,
        glowIntensity: 0.88,
        volumetricLayers: 3,
        brandName,
        brandLanguage,
        visualPreset: '',
        narrationText: narration,
        captionText,
        defaultDurationSec: Math.round(durationSec * 10) / 10,
      };
    });

    return { ok: true, blueprintTitle, scenes };
  }

  return {
    ok: false,
    error: 'Unrecognized JSON format. Expected an OmniFlow blueprint with "shots[]" or storyboard with "scenes[]".',
    blueprintTitle: sourceLabel,
    scenes: [],
  };
}

export function generateJsonSceneThumbnailDataUrl(
  sceneData: JsonSceneClipData,
  width = 144,
  height = 256,
): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    drawBlueprint2dScene({
      ctx,
      width,
      height,
      shot: sceneData.shot as unknown as BlueprintShotSpec,
      driverState: {
        mouthOpenness: 0.25,
        blinkAmount: 0,
        headTiltRad: 0.02,
        energyPulse: 0.3,
        gestureBoost: 0.2,
        impactBoost: 0.05,
        customOverlayDraws: [],
      },
      globalSec: 1.2,
      localSec: 1.2,
      sceneProgress: 0.35,
      primaryBg: sceneData.primaryBg,
      secondaryBg: sceneData.secondaryBg,
      accentColor: sceneData.accentColor,
      metallicAccent: sceneData.metallicAccent,
      glowIntensity: sceneData.glowIntensity,
      volumetricLayers: sceneData.volumetricLayers,
      brandName: sceneData.brandName,
      brandLanguage: sceneData.brandLanguage,
      visualPreset: sceneData.visualPreset,
      isClosingShot: sceneData.sceneIndex === sceneData.totalScenesInSource - 1,
    });

    return canvas.toDataURL('image/webp', 0.72);
  } catch {
    return undefined;
  }
}

export function buildJsonReelClipsFromRawJson(
  rawJson: string,
  options: {
    sourceLabel?: string;
    defaultFramingMode: FramingMode;
    defaultTransition: TransitionPreset;
    defaultMotionPreset?: MotionPreset;
  },
): {
  ok: boolean;
  error?: string;
  blueprintTitle: string;
  clips: ReelMediaClip[];
} {
  const parsed = parseOmniFlowJsonToSceneClips(rawJson, options.sourceLabel);
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.error,
      blueprintTitle: parsed.blueprintTitle,
      clips: [],
    };
  }

  const now = Date.now();
  const clips: ReelMediaClip[] = parsed.scenes.map((sceneData, idx) => {
    const thumb = generateJsonSceneThumbnailDataUrl(sceneData);
    const shotTitle =
      typeof sceneData.shot.title === 'string' && sceneData.shot.title.trim()
        ? sceneData.shot.title.trim()
        : `${parsed.blueprintTitle} · Scene ${idx + 1}`;

    return {
      id: `qjson_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      name: shotTitle,
      kind: 'json_scene',
      mimeType: 'application/json',
      objectUrl: thumb || '',
      nativeDurationSec: sceneData.defaultDurationSec,
      durationSec: sceneData.defaultDurationSec,
      framingMode: options.defaultFramingMode,
      motionPreset: options.defaultMotionPreset ?? 'none',
      transitionToNext: options.defaultTransition,
      caption: '',
      cardTitle: shotTitle,
      jsonScene: {
        ...sceneData,
        thumbnailDataUrl: thumb,
      },
    };
  });

  return {
    ok: true,
    blueprintTitle: parsed.blueprintTitle,
    clips,
  };
}

/**
 * Strictly READ-ONLY discovery of any OmniFlow animation JSON blueprints/storyboards
 * currently loaded in MP4 Studio active session, Workspace Files, or Saved MP4 Projects.
 */
export async function discoverAvailableWorkspaceJsonSources(): Promise<WorkspaceJsonSource[]> {
  const results: WorkspaceJsonSource[] = [];
  const seenSignatures = new Set<string>();

  const tryAddSource = (
    id: string,
    label: string,
    sourceTag: WorkspaceJsonSource['sourceTag'],
    rawJson: string | undefined | null,
  ) => {
    if (!rawJson || !rawJson.trim()) return;
    const parsed = parseOmniFlowJsonToSceneClips(rawJson, label);
    if (!parsed.ok || parsed.scenes.length === 0) return;

    const sig = `${parsed.blueprintTitle}::${parsed.scenes.length}`;
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);

    const totalDurationSec = parsed.scenes.reduce((acc, s) => acc + s.defaultDurationSec, 0);
    const previewTitles = parsed.scenes
      .slice(0, 3)
      .map((s, idx) =>
        typeof s.shot.title === 'string' && s.shot.title.trim()
          ? s.shot.title.trim()
          : s.captionText.slice(0, 28) || `Scene ${idx + 1}`,
      );

    results.push({
      id,
      label: parsed.blueprintTitle || label,
      sourceTag,
      rawJson,
      sceneCount: parsed.scenes.length,
      totalDurationSec: Math.round(totalDurationSec * 10) / 10,
      previewTitles,
    });
  };

  // 1. Read active MP4 Studio workspace snapshot (localStorage)
  try {
    const activeSnap = loadActiveMp4WorkspaceSnapshot();
    if (activeSnap?.storyboardJson) {
      tryAddSource(
        `mp4_active_${activeSnap.sessionId}`,
        activeSnap.coverBadgeTitle || activeSnap.topicInput || 'Active MP4 Studio Blueprint',
        'Active MP4 Studio',
        activeSnap.storyboardJson,
      );
    }
  } catch {
    // non-fatal read error
  }

  // 2. Read Workspace virtual files (localStorage + IndexedDB read-only)
  try {
    const localFiles = loadWorkspaceFiles();
    const dbFiles = await loadWorkspaceFilesFromDb();
    const combinedFiles = [...(dbFiles || []), ...localFiles];
    for (const file of combinedFiles) {
      if (!file || typeof file.content !== 'string' || typeof file.path !== 'string') continue;
      if (!file.path.toLowerCase().endsWith('.json') && !file.content.trim().startsWith('{')) {
        continue;
      }
      const fileLabel = file.path.split('/').pop() || file.path;
      tryAddSource(`ws_${file.path}`, fileLabel, 'Workspace File', file.content);
    }
  } catch {
    // non-fatal read error
  }

  // 3. Read recent saved MP4 Studio projects (IndexedDB read-only)
  try {
    const projects = await listMp4HistoryProjects();
    for (const proj of projects.slice(0, 5)) {
      if (proj.workspaceSnapshot?.storyboardJson) {
        tryAddSource(
          `hist_${proj.id}`,
          proj.coverTitle || proj.topicInput || 'Saved Studio Project',
          'Saved Project',
          proj.workspaceSnapshot.storyboardJson,
        );
      }
    }
  } catch {
    // non-fatal read error
  }

  return results;
}

export interface RenderJsonSceneBridgeParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  clip: ReelMediaClip;
  localTimeSec: number;
  progress: number;
  globalTimeSec: number;
  alpha: number;
  slideXNorm: number;
  slideYNorm: number;
  transitionScale: number;
  cssFilter: string;
  hideInternalCaption: boolean;
}

/**
 * Renders a persisted OmniFlow JSON Scene clip onto the Unified Quick Reel Canvas
 * at full 60 FPS, applying Quick Reel transitions, optional extra motion zoom/pan,
 * and visual style filters cleanly without mutating the source shot.
 */
export function renderJsonSceneBridgeFrame({
  ctx,
  width,
  height,
  clip,
  localTimeSec,
  progress,
  globalTimeSec,
  alpha,
  slideXNorm,
  slideYNorm,
  transitionScale,
  cssFilter,
  hideInternalCaption,
}: RenderJsonSceneBridgeParams): void {
  const scene = clip.jsonScene;
  if (!scene) return;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  if (cssFilter && cssFilter !== 'none') {
    ctx.filter = cssFilter;
  }

  const translateX = slideXNorm * width;
  const translateY = slideYNorm * height;

  // Apply optional Quick Reel camera motion on top of transition scale
  let motionZoom = 1;
  let motionPanX = 0;
  const t = clamp(progress, 0, 1);
  if (clip.motionPreset === 'slow_zoom_in') {
    motionZoom = 1 + t * 0.08;
  } else if (clip.motionPreset === 'slow_zoom_out') {
    motionZoom = 1.08 - t * 0.08;
  } else if (clip.motionPreset === 'gentle_pan_left') {
    motionZoom = 1.06;
    motionPanX = (0.5 - t) * width * 0.04;
  } else if (clip.motionPreset === 'gentle_pan_right') {
    motionZoom = 1.06;
    motionPanX = (t - 0.5) * width * 0.04;
  }

  const effectiveScale = clamp(transitionScale * motionZoom, 0.5, 1.5);
  if (translateX !== 0 || translateY !== 0 || effectiveScale !== 1 || motionPanX !== 0) {
    ctx.translate(width / 2 + translateX + motionPanX, height / 2 + translateY);
    ctx.scale(effectiveScale, effectiveScale);
    ctx.translate(-width / 2, -height / 2);
  }

  // Strict frame clip bounds so characters/backgrounds never bleed outside transition viewport
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  const blinkCycle = globalTimeSec % 3.8;
  const blinkAmount = blinkCycle > 3.66 ? Math.sin(((blinkCycle - 3.66) / 0.14) * Math.PI) : 0;
  const pulse = 0.22 + 0.16 * Math.sin(globalTimeSec * 3.1);

  const rawShot = scene.shot as unknown as BlueprintShotSpec;
  const effectiveShot: BlueprintShotSpec = hideInternalCaption
    ? { ...rawShot, hideCaption: true }
    : rawShot;

  try {
    drawBlueprint2dScene({
      ctx,
      width,
      height,
      shot: effectiveShot,
      driverState: {
        mouthOpenness: 0.18 + 0.2 * Math.max(0, Math.sin(globalTimeSec * 7.2)),
        blinkAmount,
        headTiltRad: Math.sin(globalTimeSec * 1.4) * 0.03,
        energyPulse: pulse,
        gestureBoost: 0.18 + 0.12 * Math.sin(globalTimeSec * 2.2),
        impactBoost: 0.08,
        customOverlayDraws: [],
      },
      globalSec: globalTimeSec,
      localSec: localTimeSec,
      sceneProgress: t,
      primaryBg: scene.primaryBg,
      secondaryBg: scene.secondaryBg,
      accentColor: scene.accentColor,
      metallicAccent: scene.metallicAccent,
      glowIntensity: scene.glowIntensity,
      volumetricLayers: scene.volumetricLayers,
      brandName: scene.brandName,
      brandLanguage: scene.brandLanguage,
      visualPreset: scene.visualPreset,
      isClosingShot: scene.sceneIndex === scene.totalScenesInSource - 1,
    });
  } catch {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, scene.primaryBg || '#09090b');
    grad.addColorStop(1, scene.secondaryBg || '#1e1b4b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#fafafa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(Math.min(width, height) * 0.045)}px Inter, system-ui, sans-serif`;
    ctx.fillText(clip.cardTitle || clip.name, width / 2, height / 2);
  }

  ctx.restore();
}
