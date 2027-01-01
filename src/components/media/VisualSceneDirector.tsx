import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CopyPlus,
  Film,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { VisualPresetId } from '../../data/creatorPresets';
import { BrowserMotionThemeId } from '../../services/browserNativeMp4Engine';
import { generateShotImageWaterfall } from '../../services/imageService';
import {
  BlueprintCharacterAction,
  BlueprintCharacterSpec,
  BlueprintShotSpec,
  BlueprintTransitionType,
  getV3SceneStyleLabel,
  inferAccentKeyword,
  RenderAspectRatio,
  SceneLayoutMode,
  StoryboardSceneItem,
  stripSsmlBreakTags,
  V3_CAMERA_MOVE_META,
  V3_CAMERA_MOVES,
  V3_SCENE_STYLE_META,
  V3_SCENE_TYPES,
  V3_UNIVERSAL_SCENE_ORDER,
  V3CameraMove,
  V3SceneType,
} from '../../services/mp4DirectorService';
import {
  buildCohesiveVideoStyleAnchor,
  VideoStyleVariant,
} from '../../services/videoStyleVariantService';
import {
  loadSelfCodedAnimations,
  SELF_CODED_ANIMATIONS_CHANGED_EVENT,
  SelfCodedAnimationPreset,
} from '../../services/selfCodingCanvasEngine';
import {
  CINEMA_STYLES_CHANGED_EVENT,
  CinemaVisualStylePreset,
  getAllCinemaStyles,
} from '../../services/cinemaStyleStore';
import { ApiKeyEntry, KeyHealthStatus } from '../../types/studio';

interface VisualSceneDirectorProps {
  scenes: StoryboardSceneItem[];
  visualPreset: VisualPresetId;
  isHindi: boolean;
  topicHint: string;
  onChangeScenes: (nextScenes: StoryboardSceneItem[]) => void;
  apiKeys?: ApiKeyEntry[];
  aspectRatio?: RenderAspectRatio;
  motionTheme?: BrowserMotionThemeId;
  styleVariant?: VideoStyleVariant;
  globalCinemaStyleId?: string;
  onOverrideShotStyle?: (shotIndex: number, styleOverrideId: string | null) => void;
  onRegenerateShotVisual?: (shotIndex: number) => void;
  highlightedShotIndices?: number[];
  onAiPatchShot?: (shotIndex: number, instruction: string) => Promise<void> | void;
  aiPatchBusyShotIndex?: number | null;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}

const DURATION_PRESETS = [3.0, 4.0, 5.0, 6.0] as const;
const SHOT_RATE_LIMIT_SPACER_MS = 1500;

const BLUEPRINT_TRANSITION_OPTIONS: Array<{ id: BlueprintTransitionType; label: string }> = [
  { id: 'cut', label: 'Hard Cut (Crisp)' },
  { id: 'smooth_fade', label: 'Smooth Fade' },
  { id: 'slide_left', label: 'Slide Left' },
  { id: 'wipe_right', label: 'Wipe Right' },
  { id: 'wipe_up', label: 'Wipe Up' },
  { id: 'iris_circle', label: 'Iris Circle' },
  { id: 'zoom_through', label: 'Zoom Through' },
  { id: 'blur_dissolve', label: 'Blur Dissolve' },
  { id: 'whip_pan', label: 'Whip Pan' },
  { id: 'glitch_cut', label: 'Glitch Cut' },
  { id: 'flash_impact', label: 'Flash Impact' },
  { id: 'light_leak', label: 'Light Leak' },
  { id: 'zoom_blur', label: 'Zoom Blur' },
];

const BLUEPRINT_ACTION_OPTIONS: Array<{ id: BlueprintCharacterAction; label: string }> = [
  { id: 'speaking', label: 'Speaking' },
  { id: 'explaining', label: 'Explaining' },
  { id: 'pointing', label: 'Pointing' },
  { id: 'walking', label: 'Walking' },
  { id: 'flying', label: 'Flying (Sky Lane)' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'waving', label: 'Waving' },
  { id: 'celebrating', label: 'Celebrating' },
  { id: 'meditating', label: 'Meditating' },
  { id: 'action_pose', label: 'Action Pose' },
  { id: 'reading', label: 'Reading' },
  { id: 'working_laptop', label: 'Working Laptop' },
  { id: 'driving', label: 'Driving' },
  { id: 'idle', label: 'Idle' },
];

function parseHousesInput(raw: string): number[] {
  const matches = raw.match(/\d+/g) || [];
  const valid = matches
    .map((token) => Number(token))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
  return Array.from(new Set(valid));
}

function buildUpdatedSsmlFromNarration(
  nextNarration: string,
  prevSsml: string,
): string {
  const clean = stripSsmlBreakTags(nextNarration);
  if (!clean) return '';
  const hadLeadingBreak = /^\s*<break\b/i.test(prevSsml);
  if (hadLeadingBreak) {
    return `<break time="0.5s" /> ${clean}`;
  }
  return clean;
}

function pickNextNonRepeatingStyle(prev?: V3SceneType): V3SceneType {
  if (!prev) return 'cosmic_hook';
  const idx = V3_SCENE_TYPES.indexOf(prev);
  return V3_SCENE_TYPES[(idx + 1) % V3_SCENE_TYPES.length];
}

function pickNextNonRepeatingCamera(prev?: V3CameraMove): V3CameraMove {
  if (!prev) return 'zoom_in';
  const idx = V3_CAMERA_MOVES.indexOf(prev);
  return V3_CAMERA_MOVES[(idx + 1) % V3_CAMERA_MOVES.length];
}

function buildShotArtPrompt(params: {
  scene: StoryboardSceneItem;
  topicHint: string;
  visualPreset: VisualPresetId;
  motionTheme?: BrowserMotionThemeId;
}): string {
  const { scene, topicHint, visualPreset, motionTheme } = params;
  if (scene.imagePrompt && scene.imagePrompt.trim().length > 16) {
    return `${scene.imagePrompt.trim()}, cinematic atmospheric scene, zero text, zero letters, zero watermark`;
  }

  const isVedic = visualPreset === 'vedic_astrology';
  const contextText = `${scene.kicker} ${scene.caption} ${scene.narration}`.toLowerCase();

  let subjectCue = '';
  if (isVedic) {
    if (/(दीप प्रज्वलन|दीपक|दिया|पीपल|काले तिल|तिल|दान|बृहस्पति|गुरु|उपाय|पूजा|पार्वती|कात्यायनी|मंत्र|remedy|upay|diya|daan|peepal)/.test(contextText)) {
      subjectCue =
        'serene brass Vedic diya flame burning beneath a sacred peepal tree and golden sandstone temple sanctuary, rising warm embers and incense light rays';
    } else if (/(बाधा|बाधाएं|व्यापार|संघर्ष|रास्ता|आगे बढ़|रुकावट|यात्रा|obstacle|struggle|journey|path)/.test(contextText) && !/(कुंडली|गोचर|शनि दोष|अशुभ ग्रह|kundali)/.test(contextText)) {
      subjectCue =
        'dignified golden-rim silhouette of a solitary Vedic seeker walking forward along a glowing dawn temple pathway through mist toward radiant light';
    } else if (/(विवाह|जीवनसाथी|रिश्ता|मिलान|शादी|marriage|vivah)/.test(contextText)) {
      subjectCue =
        'sacred Indian Vedic wedding mandala, glowing golden lotus petals, warm temple oil lamps and marigolds, divine saffron twilight atmosphere';
    } else if (/(कुंडली|सप्तम|भाव|ग्रह|दोष|मंगल|शनि|राहु|केतु|गोचर|kundali|graha|dosh)/.test(contextText)) {
      subjectCue =
        'ancient mystical golden Indian celestial astrology chart glowing in deep cosmic twilight, sacred constellations, radiant temple candlelight';
    } else {
      subjectCue =
        'ethereal Indian Vedic cosmic temple sanctuary at golden hour, sacred geometry light rays, peaceful spiritual depth';
    }
  } else {
    const cleanCue = [topicHint, scene.caption, scene.kicker]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .join(' — ');
    subjectCue = `cinematic visual metaphor for ${cleanCue || 'modern documentary story'}`;
  }

  const themeCue =
    motionTheme === 'anime-dramatic'
      ? 'high-contrast dramatic 2D stylized night-storm lighting, electric crimson and cyan rim highlights, deep indigo shadows'
      : motionTheme === 'inside-out'
        ? 'deep cyber obsidian atmosphere with crisp cyan and emerald volumetric rim lighting'
        : motionTheme === 'paper-atlas'
          ? 'royal maroon and deep indigo illuminated manuscript lighting, rich antique gold highlights, heritage cinematic atmosphere'
          : 'warm editorial sunlit studio lighting, tactile cream paper craft aesthetic, clean center framing';

  return `${subjectCue}, ${themeCue}, clean atmospheric composition with safe dark lower third for captions, strictly no text, no letters, no watermark`;
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function VisualSceneDirector({
  scenes,
  visualPreset,
  isHindi,
  topicHint,
  onChangeScenes,
  apiKeys = [],
  aspectRatio = '9:16',
  motionTheme = 'inside-out',
  styleVariant,
  globalCinemaStyleId,
  onOverrideShotStyle,
  onRegenerateShotVisual,
  highlightedShotIndices = [],
  onAiPatchShot,
  aiPatchBusyShotIndex = null,
  onKeyHealthUpdate,
}: VisualSceneDirectorProps) {
  const isVedicTheme = visualPreset === 'vedic_astrology';
  const orderedStyleIds = isVedicTheme ? V3_SCENE_TYPES : V3_UNIVERSAL_SCENE_ORDER;
  const [focusedIdx, setFocusedIdx] = useState<number>(0);
  const [paletteAction, setPaletteAction] = useState<'apply' | 'add'>('apply');
  const [housesDraft, setHousesDraft] = useState<{ idx: number; value: string } | null>(null);
  const [inlinePatchShotIdx, setInlinePatchShotIdx] = useState<number | null>(null);
  const [inlinePatchText, setInlinePatchText] = useState('');
  const [selectedCharByShot, setSelectedCharByShot] = useState<Record<number, number>>({});

  // Per-shot & Batch AI Visual generation state (Upgrade 5)
  const [batchRunning, setBatchRunning] = useState(false);
  const [activeShotGenIdx, setActiveShotGenIdx] = useState<number | null>(null);
  const [batchProgressText, setBatchProgressText] = useState<string | null>(null);
  const [batchSummaryNotice, setBatchSummaryNotice] = useState<string | null>(null);
  const [selfCodedAnimations, setSelfCodedAnimations] = useState<SelfCodedAnimationPreset[]>(() =>
    loadSelfCodedAnimations(),
  );
  const [cinemaStyles, setCinemaStyles] = useState<CinemaVisualStylePreset[]>(() =>
    getAllCinemaStyles(),
  );
  const abortRef = useRef<AbortController | null>(null);
  const scenesRef = useRef<StoryboardSceneItem[]>(scenes);
  scenesRef.current = scenes;

  useEffect(() => {
    const refreshSelfCoded = () => setSelfCodedAnimations(loadSelfCodedAnimations());
    const refreshCinemaStyles = () => setCinemaStyles(getAllCinemaStyles());
    window.addEventListener(SELF_CODED_ANIMATIONS_CHANGED_EVENT, refreshSelfCoded);
    window.addEventListener(CINEMA_STYLES_CHANGED_EVENT, refreshCinemaStyles);
    return () => {
      window.removeEventListener(SELF_CODED_ANIMATIONS_CHANGED_EVENT, refreshSelfCoded);
      window.removeEventListener(CINEMA_STYLES_CHANGED_EVENT, refreshCinemaStyles);
      abortRef.current?.abort();
    };
  }, []);

  const safeFocusedIdx = scenes.length > 0 ? Math.min(focusedIdx, scenes.length - 1) : 0;

  useEffect(() => {
    if (focusedIdx !== safeFocusedIdx) {
      setFocusedIdx(safeFocusedIdx);
    }
  }, [focusedIdx, safeFocusedIdx]);

  const timecodes = useMemo(() => {
    let cursor = 0;
    return scenes.map((sc) => {
      const dur = Number.isFinite(sc.durationSec) && sc.durationSec > 0 ? sc.durationSec : 4.0;
      const start = cursor;
      cursor = Number((cursor + dur).toFixed(1));
      return { start, end: cursor, dur };
    });
  }, [scenes]);

  const totalSec = timecodes.length > 0 ? timecodes[timecodes.length - 1].end : 0;
  const focusedScene = scenes[safeFocusedIdx];
  const generatedArtCount = useMemo(
    () => scenes.filter((s) => Boolean(s.imageUrl && s.imageUrl.trim())).length,
    [scenes],
  );

  const updateShot = (idx: number, patch: Partial<StoryboardSceneItem>) => {
    const next = scenesRef.current.map((scene, i) => {
      if (i !== idx) return scene;
      const updated: StoryboardSceneItem = { ...scene, ...patch };
      if (patch.scene_type) {
        updated.visual = patch.scene_type;
      }
      if (typeof patch.durationSec === 'number') {
        updated.duration_sec = patch.durationSec;
      } else if (typeof patch.duration_sec === 'number') {
        updated.durationSec = patch.duration_sec;
      }
      if (typeof patch.narration === 'string') {
        updated.narration = stripSsmlBreakTags(patch.narration);
        updated.elevenlabs_script = buildUpdatedSsmlFromNarration(
          updated.narration,
          scene.elevenlabs_script,
        );
        updated.accent_keyword = inferAccentKeyword(
          `${updated.kicker} ${updated.narration} ${topicHint}`,
        );
      }
      if (typeof patch.caption === 'string') {
        updated.caption = stripSsmlBreakTags(patch.caption);
      }
      if (updated.customAnim?.blueprintShot) {
        updated.customAnim = {
          ...updated.customAnim,
          blueprintShot: {
            ...updated.customAnim.blueprintShot,
            narration: updated.narration,
            captionText: updated.caption,
            durationSec: updated.durationSec,
          },
        };
      }
      return updated;
    });
    scenesRef.current = next;
    onChangeScenes(next);
  };

  const updateBlueprintShot = (
    idx: number,
    updater: (prev: BlueprintShotSpec, scene: StoryboardSceneItem) => BlueprintShotSpec,
  ) => {
    const target = scenesRef.current[idx];
    if (!target) return;
    const baseBp: BlueprintShotSpec = target.customAnim?.blueprintShot || {
      narration: target.narration || target.caption,
      captionText: target.caption,
      durationSec: target.durationSec || 4.0,
      sceneType: 'cartoon_story',
      transition: 'cut',
      characters: [],
    };
    const nextBp = updater(baseBp, target);
    updateShot(idx, {
      customAnim: {
        ...(target.customAnim || {}),
        blueprintShot: nextBp,
      },
    });
  };

  const updateBlueprintCharacter = (
    idx: number,
    charIdx: number,
    patch: Partial<BlueprintCharacterSpec>,
  ) => {
    updateBlueprintShot(idx, (prev) => {
      const chars = Array.isArray(prev.characters) ? [...prev.characters] : [];
      if (charIdx < 0 || charIdx >= chars.length) return prev;
      const cur = chars[charIdx];
      const nextChar: BlueprintCharacterSpec = { ...cur, ...patch };
      // If user switches action to flying, nudge Y into the upper sky corridor cleanly
      if (patch.action === 'flying' && (typeof nextChar.y !== 'number' || nextChar.y > 0.42)) {
        nextChar.y = 0.28;
      }
      chars[charIdx] = nextChar;
      return { ...prev, characters: chars };
    });
  };

  const handleCancelAiVisuals = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBatchRunning(false);
    setActiveShotGenIdx(null);
    setBatchProgressText(null);
  };

  const handleGenerateSingleShotVisual = async (idx: number) => {
    if (batchRunning || activeShotGenIdx !== null) return;
    const targetScene = scenesRef.current[idx];
    if (!targetScene) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setActiveShotGenIdx(idx);
    setBatchSummaryNotice(null);
    setBatchProgressText(`Generating Shot #${idx + 1} visual...`);

    try {
      const prompt = buildShotArtPrompt({
        scene: targetScene,
        topicHint,
        visualPreset,
        motionTheme,
      });
      const styleAnchor = buildCohesiveVideoStyleAnchor({
        visualPreset,
        motionTheme,
        topicHint,
        styleVariant,
      });
      const res = await generateShotImageWaterfall({
        prompt,
        styleAnchor,
        aspect: aspectRatio === '4:5' ? '9:16' : aspectRatio,
        apiKeys,
        onKeyHealthUpdate,
        onStatus: (engine) => setBatchProgressText(`Shot #${idx + 1} · ${engine}...`),
        signal: controller.signal,
      });
      updateShot(idx, { imageUrl: res.dataUrl, imagePrompt: prompt });
      setBatchSummaryNotice(`Shot #${idx + 1} visual ready via ${res.providerLabel}.`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setBatchSummaryNotice(
        `Shot #${idx + 1}: ${err instanceof Error ? err.message : 'AI visual unavailable — 60fps procedural vectors will render cleanly.'}`,
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setActiveShotGenIdx(null);
      setBatchProgressText(null);
    }
  };

  const handleAutoGenerateAllShotVisuals = async () => {
    if (batchRunning || activeShotGenIdx !== null || scenesRef.current.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setBatchRunning(true);
    setBatchSummaryNotice(null);

    const snapshot = [...scenesRef.current];
    const missingIndices = snapshot
      .map((s, i) => (!s.imageUrl ? i : -1))
      .filter((i) => i >= 0);
    // If every shot already has an image, refresh all shots; otherwise fill missing shots first
    const indicesToGenerate =
      missingIndices.length > 0 ? missingIndices : snapshot.map((_, i) => i);

    let succeeded = 0;
    let vectorFallbacks = 0;
    let lastProvider = '';

    try {
      for (let step = 0; step < indicesToGenerate.length; step++) {
        if (controller.signal.aborted) break;
        const shotIdx = indicesToGenerate[step];
        const sc = scenesRef.current[shotIdx];
        if (!sc) continue;

        setActiveShotGenIdx(shotIdx);
        setBatchProgressText(
          `Generating Shot #${shotIdx + 1} (${step + 1}/${indicesToGenerate.length})...`,
        );

        try {
          const prompt = buildShotArtPrompt({
            scene: sc,
            topicHint,
            visualPreset,
            motionTheme,
          });
          const styleAnchor = buildCohesiveVideoStyleAnchor({
            visualPreset,
            motionTheme,
            topicHint,
            styleVariant,
          });
          const res = await generateShotImageWaterfall({
            prompt,
            styleAnchor,
            aspect: aspectRatio === '4:5' ? '9:16' : aspectRatio,
            apiKeys,
            onKeyHealthUpdate,
            onStatus: (engine) =>
              setBatchProgressText(
                `Shot #${shotIdx + 1} (${step + 1}/${indicesToGenerate.length}) · ${engine}...`,
              ),
            signal: controller.signal,
          });
          updateShot(shotIdx, { imageUrl: res.dataUrl, imagePrompt: prompt });
          succeeded += 1;
          lastProvider = res.providerLabel;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            throw err;
          }
          // Gracefully leave shot without imageUrl so 60fps procedural vectors render cleanly
          vectorFallbacks += 1;
        }

        // 1.5s rate-limit spacer between shots to protect free HF/Gemini API quotas
        if (step < indicesToGenerate.length - 1 && !controller.signal.aborted) {
          await sleepAbortable(SHOT_RATE_LIMIT_SPACER_MS, controller.signal);
        }
      }

      if (!controller.signal.aborted) {
        setBatchSummaryNotice(
          vectorFallbacks > 0
            ? `Generated ${succeeded}/${indicesToGenerate.length} AI shot visuals${lastProvider ? ` (${lastProvider})` : ''}. ${vectorFallbacks} shot(s) will use crisp 60fps procedural vectors.`
            : `All ${succeeded} AI shot visuals ready${lastProvider ? ` via ${lastProvider}` : ''} with 2.5D Ken Burns + particle motion!`,
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setBatchSummaryNotice(`Cancelled after ${succeeded} generated shot visual(s).`);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBatchRunning(false);
      setActiveShotGenIdx(null);
      setBatchProgressText(null);
    }
  };

  const handleClearAllShotVisuals = () => {
    const cleared = scenesRef.current.map((s) => ({
      ...s,
      imageUrl: undefined,
    }));
    scenesRef.current = cleared;
    onChangeScenes(cleared);
    setBatchSummaryNotice('Cleared per-shot AI images — using pure 60fps procedural vectors.');
  };

  const createNewShot = (preferredStyle?: V3SceneType): StoryboardSceneItem => {
    const last = scenes[scenes.length - 1];
    const sceneType = preferredStyle || pickNextNonRepeatingStyle(last?.scene_type);
    const cameraMove = pickNextNonRepeatingCamera(last?.camera_move);
    const meta = V3_SCENE_STYLE_META[sceneType];
    const kicker = isHindi ? meta.defaultKickerHi : meta.defaultKickerEn;
    const caption = isHindi ? meta.defaultCaptionHi : meta.defaultCaptionEn;
    const narration = isHindi
      ? `${caption} — इस महत्वपूर्ण संकेत को ध्यान से समझें।`
      : `${caption} — notice how this subtle detail changes the outcome.`;

    return {
      scene_type: sceneType,
      camera_move: cameraMove,
      duration_sec: 5.0,
      kicker,
      title: kicker,
      caption,
      narration,
      elevenlabs_script: narration,
      houses: isVedicTheme && sceneType === 'kundali_zoom' ? [2, 10, 11] : [],
      accent_keyword: inferAccentKeyword(`${topicHint} ${kicker} ${narration}`),
      durationSec: 5.0,
      visual: sceneType,
      slices: [],
    };
  };

  const handleAddShot = (preferredStyle?: V3SceneType) => {
    const newShot = createNewShot(preferredStyle);
    const next = [...scenes, newShot];
    setHousesDraft(null);
    onChangeScenes(next);
    setFocusedIdx(next.length - 1);
  };

  const handleDuplicateShot = (idx: number) => {
    const source = scenes[idx];
    if (!source) return;
    const copy: StoryboardSceneItem = {
      ...source,
      houses: [...source.houses],
      slices: source.slices.map((s) => ({ ...s })),
      camera_move: pickNextNonRepeatingCamera(source.camera_move),
    };
    const next = [...scenes.slice(0, idx + 1), copy, ...scenes.slice(idx + 1)];
    setHousesDraft(null);
    onChangeScenes(next);
    setFocusedIdx(idx + 1);
  };

  const handleMoveShot = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= scenes.length) return;
    const next = [...scenes];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setHousesDraft(null);
    onChangeScenes(next);
    setFocusedIdx(target);
  };

  const handleDeleteShot = (idx: number) => {
    if (scenes.length <= 1) return;
    const next = scenes.filter((_, i) => i !== idx);
    setHousesDraft(null);
    onChangeScenes(next);
    setFocusedIdx(Math.min(idx, next.length - 1));
  };

  const handlePaletteClick = (styleId: V3SceneType) => {
    if (paletteAction === 'add' || scenes.length === 0) {
      handleAddShot(styleId);
      return;
    }
    updateShot(safeFocusedIdx, { scene_type: styleId, visual: styleId });
  };

  return (
    <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
      {/* Quick 12-Style Palette Bar */}
      <div className="space-y-2 border-b border-zinc-800/80 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Film className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-semibold text-white">
              {isVedicTheme ? '12-Style Vedic Palette' : '12-Style Universal 3D Palette'}
            </span>
            <span className="text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              {scenes.length} shots / {totalSec.toFixed(1)}s
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Palette click action"
              className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => setPaletteAction('apply')}
                className={`min-h-[28px] whitespace-nowrap rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                  paletteAction === 'apply'
                    ? 'bg-sky-500/20 text-sky-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Apply to Shot #{safeFocusedIdx + 1}
              </button>
              <button
                type="button"
                onClick={() => setPaletteAction('add')}
                className={`min-h-[28px] whitespace-nowrap rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                  paletteAction === 'add'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                + Add 5.0s Shot
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleAddShot()}
              className="inline-flex min-h-[30px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Shot</span>
            </button>
          </div>
        </div>

        {/* Horizontal Scrollable 12-Style Bar */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
          role="toolbar"
          aria-label={isVedicTheme ? '12 Vedic visual scene styles' : '12 Universal 3D scene styles'}
        >
          {orderedStyleIds.map((styleId) => {
            const meta = V3_SCENE_STYLE_META[styleId];
            const displayLabel = getV3SceneStyleLabel(styleId, visualPreset);
            const isSelectedOnFocused =
              paletteAction === 'apply' && focusedScene?.scene_type === styleId;
            return (
              <button
                key={styleId}
                type="button"
                onClick={() => handlePaletteClick(styleId)}
                title={
                  paletteAction === 'apply'
                    ? `Set Shot #${safeFocusedIdx + 1} visual to ${displayLabel} (${styleId})`
                    : `Append a new 5.0s ${displayLabel} (${styleId}) shot`
                }
                className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  isSelectedOnFocused
                    ? 'border-sky-400/70 bg-sky-500/15 text-white'
                    : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-600 hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-sm"
                  style={{ backgroundColor: meta.accentHex }}
                />
                <span>{displayLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Upgrade 5: 1-Click Multi-Provider AI Visuals Waterfall Bar */}
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2 text-[11px]">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <span className="font-semibold text-amber-100">
                2.5D AI Scene Visuals ({generatedArtCount}/{scenes.length})
              </span>
              <span className="ml-1.5 text-zinc-400">
                HF FLUX → Gemini/Imagen → Pollinations (1.5s safe spacer)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {batchRunning || activeShotGenIdx !== null ? (
              <button
                type="button"
                onClick={handleCancelAiVisuals}
                className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Square className="h-3 w-3" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={scenes.length === 0}
                onClick={() => void handleAutoGenerateAllShotVisuals()}
                className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-[11px] font-bold text-zinc-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {generatedArtCount > 0 && generatedArtCount < scenes.length
                    ? `Generate Remaining (${scenes.length - generatedArtCount})`
                    : 'Auto-Generate AI Visuals for All Shots'}
                </span>
              </button>
            )}

            {generatedArtCount > 0 && !batchRunning && (
              <button
                type="button"
                onClick={handleClearAllShotVisuals}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-[10.5px] font-medium text-zinc-300 hover:border-rose-500/40 hover:text-rose-200"
              >
                <X className="h-3 w-3" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        {batchProgressText && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
            <span>{batchProgressText}</span>
          </div>
        )}
        {batchSummaryNotice && !batchProgressText && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{batchSummaryNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setBatchSummaryNotice(null)}
              className="text-emerald-300 hover:text-white"
              aria-label="Dismiss visual status"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Shot Cards List */}
      <div className="max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
        {scenes.map((scene, idx) => {
          const isFocused = idx === safeFocusedIdx;
          const isHighlighted = highlightedShotIndices.includes(idx);
          const isGeneratingThis = activeShotGenIdx === idx;
          const isPatchingThis = aiPatchBusyShotIndex === idx;
          const bpShot = scene.customAnim?.blueprintShot;
          const styleMeta = V3_SCENE_STYLE_META[scene.scene_type] || V3_SCENE_STYLE_META.cosmic_hook;
          const styleDisplayLabel = getV3SceneStyleLabel(scene.scene_type, visualPreset);
          const timing = timecodes[idx] || { start: 0, end: 5.0, dur: 5.0 };
          const housesValue =
            housesDraft && housesDraft.idx === idx
              ? housesDraft.value
              : scene.houses.join(', ');

          return (
            <div
              key={`shot_${idx}`}
              onClick={() => setFocusedIdx(idx)}
              onFocusCapture={() => setFocusedIdx(idx)}
              className={`space-y-2.5 rounded-xl border p-3 transition-all ${
                isHighlighted
                  ? 'border-emerald-400/85 bg-emerald-950/25 ring-1 ring-emerald-400/40'
                  : isFocused
                    ? 'border-sky-500/60 bg-zinc-900/95'
                    : 'border-zinc-800/90 bg-zinc-900/45 hover:border-zinc-700'
              }`}
            >
              {/* Shot Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-white">
                    Shot #{idx + 1}
                  </span>
                  {isHighlighted && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>AI Patched</span>
                    </span>
                  )}
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                    {timing.start.toFixed(1)}s–{timing.end.toFixed(1)}s
                  </span>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[11px] text-zinc-300">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-sm"
                      style={{ backgroundColor: styleMeta.accentHex }}
                    />
                    <span className="truncate">{styleDisplayLabel}</span>
                  </span>
                  {bpShot && (
                    <span className="truncate rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                      2D: {bpShot.sceneType || 'cartoon_story'}
                      {bpShot.background ? ` · ${bpShot.background}` : ''}
                      {bpShot.characters?.[0]
                        ? ` · ${bpShot.characters[0].style || 'cartoon'} ${bpShot.characters[0].action || 'speaking'}`
                        : ''}
                      {bpShot.props?.[0] ? ` · ${bpShot.props[0].type}` : ''}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {onAiPatchShot && (
                    <button
                      type="button"
                      disabled={isPatchingThis}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (inlinePatchShotIdx === idx) {
                          setInlinePatchShotIdx(null);
                        } else {
                          setInlinePatchShotIdx(idx);
                          setInlinePatchText('');
                        }
                      }}
                      title={`Surgically AI-edit only Shot #${idx + 1} (keeps voiceover & all other shots untouched)`}
                      className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[10.5px] font-semibold transition-colors disabled:opacity-45 ${
                        inlinePatchShotIdx === idx
                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                          : 'border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
                      }`}
                    >
                      {isPatchingThis ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      <span className="hidden sm:inline">
                        {isPatchingThis ? 'Patching...' : 'AI Patch'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={batchRunning || activeShotGenIdx !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleGenerateSingleShotVisual(idx);
                    }}
                    title="Generate or refresh AI 2.5D visual for this shot"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 text-[10.5px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-45"
                  >
                    {isGeneratingThis ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : scene.imageUrl ? (
                      <RefreshCw className="h-3 w-3" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    <span className="hidden sm:inline">
                      {isGeneratingThis ? 'Generating...' : scene.imageUrl ? 'Regen Art' : 'AI Visual'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMoveShot(idx, -1);
                    }}
                    title="Move shot up"
                    aria-label={`Move Shot #${idx + 1} up`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === scenes.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMoveShot(idx, 1);
                    }}
                    title="Move shot down"
                    aria-label={`Move Shot #${idx + 1} down`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDuplicateShot(idx);
                    }}
                    title="Duplicate shot"
                    aria-label={`Duplicate Shot #${idx + 1}`}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-sky-500/50 hover:text-white"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Duplicate</span>
                  </button>
                  <button
                    type="button"
                    disabled={scenes.length <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteShot(idx);
                    }}
                    title={scenes.length <= 1 ? 'At least 1 shot is required' : 'Delete shot'}
                    aria-label={`Delete Shot #${idx + 1}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 text-zinc-400 transition-colors hover:border-rose-500/50 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline Surgical AI Patch Bar for ONLY this Shot */}
              {onAiPatchShot && inlinePatchShotIdx === idx && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-col gap-2 rounded-lg border border-sky-500/40 bg-sky-950/30 p-2.5 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    value={inlinePatchText}
                    onChange={(e) => setInlinePatchText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && inlinePatchText.trim() && !isPatchingThis) {
                        e.preventDefault();
                        void Promise.resolve(onAiPatchShot(idx, inlinePatchText.trim())).then(() => {
                          setInlinePatchShotIdx(null);
                          setInlinePatchText('');
                        });
                      }
                    }}
                    placeholder={`Edit ONLY Shot #${idx + 1} (e.g. stickman pointing at chart in study room, zoom_out)...`}
                    className="min-h-[34px] flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 text-[11.5px] text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isPatchingThis || !inlinePatchText.trim()}
                      onClick={() => {
                        if (!inlinePatchText.trim()) return;
                        void Promise.resolve(onAiPatchShot(idx, inlinePatchText.trim())).then(() => {
                          setInlinePatchShotIdx(null);
                          setInlinePatchText('');
                        });
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-sky-500 px-3 text-[11px] font-semibold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
                    >
                      {isPatchingThis ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      <span>Patch Shot #{idx + 1}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlinePatchShotIdx(null)}
                      className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white"
                      aria-label="Close shot AI patch"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Per-Shot AI Artwork Preview Strip (if attached) */}
              {scene.imageUrl && (
                <div className="flex items-center justify-between gap-2.5 rounded-lg border border-amber-500/25 bg-zinc-950/80 p-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={scene.imageUrl}
                      alt={`Shot #${idx + 1} AI artwork`}
                      className="h-12 w-12 shrink-0 rounded-md border border-zinc-700 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-amber-200">
                        2.5D AI Visual Attached
                      </div>
                      <p className="truncate text-[10px] text-zinc-400">
                        Smooth Ken Burns camera float, particles &amp; caption scrim active
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateShot(idx, { imageUrl: undefined });
                    }}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-[10px] font-medium text-zinc-300 hover:border-rose-500/45 hover:text-rose-200"
                  >
                    <X className="h-3 w-3" />
                    <span>Use Vector</span>
                  </button>
                </div>
              )}

              {/* Cinema 60fps Per-Shot Style Override + Regenerate Shot Visual */}
              {(onOverrideShotStyle || onRegenerateShotVisual) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-2">
                  <div className="min-w-0 text-[11px]">
                    <span className="font-semibold text-emerald-200">
                      🎬 60fps Cinema Scene:{' '}
                      {scene.customAnim?.customShotLabel || 'Auto-Matched Cinema Canvas'}
                    </span>
                    {scene.customAnim?.styleOverrideId && (
                      <span className="ml-2 text-[10px] text-amber-300">
                        (Shot Override Active)
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOverrideShotStyle && (
                      <select
                        value={scene.customAnim?.styleOverrideId || ''}
                        onChange={(e) =>
                          onOverrideShotStyle(idx, e.target.value ? e.target.value : null)
                        }
                        title="Override visual style for this shot only"
                        className="min-h-[32px] rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="">
                          Use Global Style (
                          {cinemaStyles.find((s) => s.id === globalCinemaStyleId)?.shortLabel ||
                            'Auto'}
                          )
                        </option>
                        {cinemaStyles
                          .filter((s) => !s.isAutoMatch)
                          .map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.emoji} {st.name}
                            </option>
                          ))}
                      </select>
                    )}
                    {onRegenerateShotVisual && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRegenerateShotVisual(idx);
                        }}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>↻ Regenerate Shot Visual</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Row 1: Visual Style + Dynamic Scene Layout + Camera Move */}
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
                <label className="block space-y-1 lg:col-span-4">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Visual Style (scene_type)
                  </span>
                  <select
                    value={
                      scene.customAnim?.selfCodedAnimationId
                        ? `self_coded:${scene.customAnim.selfCodedAnimationId}`
                        : scene.scene_type
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('self_coded:')) {
                        const presetId = val.slice('self_coded:'.length);
                        const found = selfCodedAnimations.find((a) => a.id === presetId);
                        updateShot(idx, {
                          customAnim: {
                            ...(scene.customAnim || {}),
                            selfCodedAnimationId: presetId,
                            summaryLabel: found ? `AI 3D: ${found.name}` : 'AI Self-Coded 3D',
                          },
                        });
                      } else {
                        const nextStyle = val as V3SceneType;
                        const cleanedAnim = scene.customAnim
                          ? { ...scene.customAnim, selfCodedAnimationId: undefined }
                          : undefined;
                        updateShot(idx, {
                          scene_type: nextStyle,
                          visual: nextStyle,
                          customAnim: cleanedAnim,
                        });
                      }
                    }}
                    className="min-h-[36px] w-full rounded-lg border border-zinc-700/90 bg-zinc-950 px-2.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    <optgroup label="Built-in 12 Visual Styles">
                      {orderedStyleIds.map((st) => (
                        <option key={st} value={st}>
                          {getV3SceneStyleLabel(st, visualPreset)} ({st})
                        </option>
                      ))}
                    </optgroup>
                    {!orderedStyleIds.includes(scene.scene_type) && (
                      <optgroup label="Active Blueprint Scene Type">
                        <option value={scene.scene_type}>
                          {String(scene.scene_type) === 'custom'
                            ? 'Custom 2D Scene (custom)'
                            : String(scene.scene_type) === 'concept'
                              ? 'Custom 2D Concept Scene (concept)'
                              : `Custom Scene (${String(scene.scene_type)})`}
                        </option>
                      </optgroup>
                    )}
                    {selfCodedAnimations.length > 0 && (
                      <optgroup label="✨ AI Self-Coded 3D Animations">
                        {selfCodedAnimations.map((anim) => (
                          <option key={anim.id} value={`self_coded:${anim.id}`}>
                            ✨ {anim.name} (AI 3D)
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>

                <label className="block space-y-1 lg:col-span-3">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Scene Layout
                  </span>
                  <select
                    value={scene.layoutMode || 'standard_emblem'}
                    onChange={(e) =>
                      updateShot(idx, { layoutMode: e.target.value as SceneLayoutMode })
                    }
                    className="min-h-[36px] w-full rounded-lg border border-zinc-700/90 bg-zinc-950 px-2.5 text-xs text-amber-100 focus:border-amber-400 focus:outline-none"
                  >
                    <option value="standard_emblem">Standard Emblem / Silhouette</option>
                    <option value="split_compare">Split Compare (✕ vs ✓)</option>
                    <option value="bullet_list_123">1-2-3 Animated Bullet Cards</option>
                  </select>
                </label>

                <div className="space-y-1 lg:col-span-5">
                  <span className="block text-[11px] font-medium text-zinc-400">
                    Camera Move (camera_move)
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {V3_CAMERA_MOVES.map((move) => {
                      const active = scene.camera_move === move;
                      return (
                        <button
                          key={move}
                          type="button"
                          onClick={() => updateShot(idx, { camera_move: move })}
                          className={`min-h-[36px] flex-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                          }`}
                        >
                          {V3_CAMERA_MOVE_META[move].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Row 2: Duration Quick Stepper + Fine Sec + Houses + On-Screen Caption */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="space-y-1 sm:col-span-5">
                  <span className="block text-[11px] font-medium text-zinc-400">
                    Duration (sec)
                  </span>
                  <div className="flex items-center gap-1">
                    <div className="grid flex-1 grid-cols-4 gap-1">
                      {DURATION_PRESETS.map((durOpt) => {
                        const active = Math.abs((scene.durationSec || 4.0) - durOpt) < 0.05;
                        return (
                          <button
                            key={durOpt}
                            type="button"
                            onClick={() => updateShot(idx, { durationSec: durOpt })}
                            className={`min-h-[36px] rounded-lg border font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                              active
                                ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-100'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
                            }`}
                          >
                            {durOpt.toFixed(1)}s
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      min={1.5}
                      max={45}
                      step={0.1}
                      value={Number((scene.durationSec || 4.0).toFixed(1))}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          const clamped = Math.max(1.5, Math.min(45, Number(val.toFixed(1))));
                          updateShot(idx, { durationSec: clamped });
                        }
                      }}
                      title="Fine-tune exact shot duration in seconds"
                      aria-label={`Shot #${idx + 1} duration in seconds`}
                      className="min-h-[36px] w-[66px] rounded-lg border border-zinc-700/90 bg-zinc-950 px-2 text-center font-mono text-[11px] tabular-nums text-emerald-200 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Houses (1–12)
                  </span>
                  <input
                    type="text"
                    value={housesValue}
                    onChange={(e) => {
                      const rawVal = e.target.value;
                      setHousesDraft({ idx, value: rawVal });
                      updateShot(idx, { houses: parseHousesInput(rawVal) });
                    }}
                    onBlur={() => setHousesDraft(null)}
                    placeholder="2, 7, 10"
                    className="min-h-[36px] w-full rounded-lg border border-zinc-700/90 bg-zinc-950 px-2.5 font-mono text-xs tabular-nums text-amber-200 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-5">
                  <span className="text-[11px] font-medium text-zinc-400">
                    On-Screen Caption (2–4 words)
                  </span>
                  <input
                    type="text"
                    value={scene.caption}
                    onChange={(e) => updateShot(idx, { caption: e.target.value })}
                    placeholder={isHindi ? 'भाग्य का बड़ा संकेत' : 'Concise 2–4 word caption'}
                    className="min-h-[36px] w-full rounded-lg border border-zinc-700/90 bg-zinc-950 px-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                  />
                </label>
              </div>

              {/* Row 2B: Live Two-Way 2D/2.5D Shot & Character Controls (Synced with Raw JSON) */}
              {(() => {
                const chars = bpShot?.characters || [];
                const activeCharIdx = Math.min(selectedCharByShot[idx] ?? 0, Math.max(0, chars.length - 1));
                const activeChar = chars[activeCharIdx];
                const charX =
                  typeof activeChar?.x === 'number'
                    ? activeChar.x
                    : activeChar?.position === 'left'
                      ? 0.25
                      : activeChar?.position === 'right'
                        ? 0.75
                        : 0.5;
                const charY =
                  typeof activeChar?.y === 'number'
                    ? activeChar.y
                    : activeChar?.action === 'flying'
                      ? 0.28
                      : 0.8;
                const charScale = typeof activeChar?.scale === 'number' ? activeChar.scale : 1.0;

                return (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="space-y-2 rounded-lg border border-sky-500/25 bg-sky-950/15 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-sky-200">
                        2D/2.5D Shot &amp; Character Controls · Live JSON Sync
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="inline-flex items-center gap-1.5 text-[10.5px] text-zinc-400">
                          <span>Transition</span>
                          <select
                            value={bpShot?.transition || 'cut'}
                            onChange={(e) =>
                              updateBlueprintShot(idx, (prev) => ({
                                ...prev,
                                transition: e.target.value as BlueprintTransitionType,
                              }))
                            }
                            className="min-h-[28px] rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] text-zinc-100 focus:border-sky-400 focus:outline-none"
                          >
                            {BLUEPRINT_TRANSITION_OPTIONS.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {chars.length === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBlueprintShot(idx, (prev) => ({
                                ...prev,
                                characters: [
                                  {
                                    id: `char_${idx + 1}`,
                                    name: 'Character 1',
                                    role: 'narrator',
                                    style: 'cartoon',
                                    x: 0.5,
                                    y: 0.8,
                                    scale: 1.0,
                                    action: 'speaking',
                                  },
                                ],
                              }))
                            }
                            className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 text-[10.5px] font-semibold text-sky-100 hover:bg-sky-500/25"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Add Character</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {activeChar && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        {/* Character Picker & Action */}
                        <div className="space-y-1.5 sm:col-span-4">
                          {chars.length > 1 ? (
                            <label className="block space-y-0.5">
                              <span className="text-[10px] font-medium text-zinc-400">
                                Character ({chars.length})
                              </span>
                              <select
                                value={activeCharIdx}
                                onChange={(e) =>
                                  setSelectedCharByShot((prev) => ({
                                    ...prev,
                                    [idx]: Number(e.target.value),
                                  }))
                                }
                                className="min-h-[30px] w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] text-white focus:border-sky-400 focus:outline-none"
                              >
                                {chars.map((c, ci) => (
                                  <option key={c.id || `c_${ci}`} value={ci}>
                                    #{ci + 1} {c.name || c.id || 'Character'}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <div className="text-[10.5px] font-medium text-zinc-300">
                              Actor: <span className="text-white">{activeChar.name || activeChar.id || 'Character 1'}</span>
                            </div>
                          )}
                          <label className="block space-y-0.5">
                            <span className="text-[10px] font-medium text-zinc-400">Action</span>
                            <select
                              value={activeChar.action || 'speaking'}
                              onChange={(e) =>
                                updateBlueprintCharacter(idx, activeCharIdx, {
                                  action: e.target.value as BlueprintCharacterAction,
                                })
                              }
                              className="min-h-[30px] w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] text-sky-100 focus:border-sky-400 focus:outline-none"
                            >
                              {BLUEPRINT_ACTION_OPTIONS.map((act) => (
                                <option key={act.id} value={act.id}>
                                  {act.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        {/* X Lane Slider + Quick Left/Center/Right Buttons */}
                        <div className="space-y-1 sm:col-span-4">
                          <div className="flex items-center justify-between text-[10px] text-zinc-400">
                            <span>X Lane (Safe 0.12–0.88)</span>
                            <span className="font-mono text-sky-200">{charX.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0.12}
                            max={0.88}
                            step={0.01}
                            value={charX}
                            onChange={(e) =>
                              updateBlueprintCharacter(idx, activeCharIdx, {
                                x: Number(e.target.value),
                              })
                            }
                            className="w-full accent-sky-400"
                          />
                          <div className="grid grid-cols-3 gap-1">
                            {[
                              { label: 'L 0.25', val: 0.25 },
                              { label: 'C 0.50', val: 0.5 },
                              { label: 'R 0.75', val: 0.75 },
                            ].map((lane) => (
                              <button
                                key={lane.label}
                                type="button"
                                onClick={() =>
                                  updateBlueprintCharacter(idx, activeCharIdx, { x: lane.val })
                                }
                                className={`min-h-[24px] rounded border font-mono text-[10px] transition-colors ${
                                  Math.abs(charX - lane.val) < 0.03
                                    ? 'border-sky-400/70 bg-sky-500/25 text-sky-100'
                                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {lane.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Y Height & Scale Sliders */}
                        <div className="space-y-1.5 sm:col-span-4">
                          <div className="space-y-0.5">
                            <div className="flex items-center justify-between text-[10px] text-zinc-400">
                              <span>Y Height (Sky 0.22–Ground 0.88)</span>
                              <span className="font-mono text-sky-200">{charY.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={0.22}
                              max={0.88}
                              step={0.01}
                              value={charY}
                              onChange={(e) =>
                                updateBlueprintCharacter(idx, activeCharIdx, {
                                  y: Number(e.target.value),
                                })
                              }
                              className="w-full accent-sky-400"
                            />
                          </div>
                          <div className="space-y-0.5">
                            <div className="flex items-center justify-between text-[10px] text-zinc-400">
                              <span>Scale</span>
                              <span className="font-mono text-emerald-200">
                                {charScale.toFixed(2)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.6}
                              max={1.5}
                              step={0.05}
                              value={charScale}
                              onChange={(e) =>
                                updateBlueprintCharacter(idx, activeCharIdx, {
                                  scale: Number(e.target.value),
                                })
                              }
                              className="w-full accent-emerald-400"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Row 3: Narration Text Input */}
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-zinc-400">
                  Shot Narration (live-synced to JSON &amp; Narration Script)
                </span>
                <textarea
                  value={scene.narration}
                  onChange={(e) => updateShot(idx, { narration: e.target.value })}
                  rows={2}
                  placeholder={
                    isHindi
                      ? 'इस शॉट की नैरेशन लिखें (10–14 शब्द)...'
                      : 'Enter expressive narration for this shot (10–14 words)...'
                  }
                  className="w-full rounded-lg border border-zinc-700/90 bg-zinc-950 px-2.5 py-2 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                />
              </label>
            </div>
          );
        })}
      </div>

      {/* Footer Add Shot Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5">
        <span className="font-mono text-[11px] tabular-nums text-zinc-400">
          {scenes.length} shots · {totalSec.toFixed(1)}s total · Focused: Shot #{safeFocusedIdx + 1}
        </span>
        <button
          type="button"
          onClick={() => handleAddShot()}
          className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>+ Add Shot</span>
        </button>
      </div>
    </div>
  );
}
