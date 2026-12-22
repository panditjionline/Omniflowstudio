/**
 * OmniFlow 4.0 — One-Prompt Autonomous Production Engine (Real AI Only)
 *
 * Turns a single plain-language Hindi/Hinglish/English sentence into a complete,
 * Broadcast-Ready Pure 3D MP4 Studio production using ONLY real AI models:
 *  1. Detects topic, duration (15s–90s → balanced shot count), dialogue vs solo format, and mood.
 *  2. Runs the Universal Real-AI Multi-Provider Failover chain (Gemini Flash -> OpenRouter Fast Free
 *     -> Groq/NVIDIA/Custom -> Hugging Face Router -> Pollinations Real AI) with a strict 15s timeout per model.
 *  3. Assigns Script-Driven 8-Action Director specs (zero consecutive layout repeats) +
 *     Mode E Solo or Dual-Stage Dialogue cast from `characterDnaStore`.
 *  4. Picks matching auto-ducked BGM mood and runs `runBroadcastPreRenderAudit()` auto-repair.
 *  5. NEVER falls back to offline/hardcoded dummy template scripts.
 */

import { CreatorBrandProfile } from '../data/creatorPresets';
import { ApiKeyEntry, KeyHealthStatus, Mp4DirectorAutoConfig } from '../types/studio';
import {
  CharacterDnaProfile,
  DEFAULT_PRIMARY_CHARACTER_ID,
  DEFAULT_SECONDARY_CHARACTER_ID,
  getCachedCharacterProfiles,
  ShotCastConfig,
} from './characterDnaStore';
import { runBroadcastPreRenderAudit } from './cinemaMixEngine';
import {
  loadCinemaStyleSelection,
  resolveEffectiveCinemaStyle,
} from './cinemaStyleStore';
import { generateMp4DirectorConfigFromIdea } from './llmClient';
import {
  NormalizedStoryboardDoc,
  StoryboardSceneItem,
} from './mp4DirectorService';
import { compileShotDirectorSpec, DirectorLayoutVariant } from './scriptAnimationDirector';

export interface AutonomousProductionResult {
  config: Mp4DirectorAutoConfig;
  storyboard: NormalizedStoryboardDoc;
  providerLabel: string;
  tierUsed: 1 | 4;
  isDialogueMode: boolean;
  detectedDurationSec: number;
  auditPassed: boolean;
}

function parseIdeaIntent(prompt: string): {
  durationSec: number;
  shotCount: number;
  isDialogue: boolean;
  isHindi: boolean;
  isVedic: boolean;
  recommendedBgm: Mp4DirectorAutoConfig['recommendedBgmMode'];
  aspectRatio: '9:16' | '16:9';
} {
  const lower = (prompt || '').toLowerCase();
  const secMatch = lower.match(/(\d{2,3})\s*(?:sec|second|seconds|सेकंड|सेकेंड|s\b)/i);
  const minMatch = lower.match(/(\d)\s*(?:min|minute|मिनट)/i);
  let durationSec = 45;
  if (secMatch) {
    durationSec = Math.max(15, Math.min(90, parseInt(secMatch[1], 10)));
  } else if (minMatch) {
    durationSec = Math.max(30, Math.min(90, parseInt(minMatch[1], 10) * 60));
  }
  const shotCount = Math.max(4, Math.min(12, Math.round(durationSec / 5.5)));

  const isDialogue =
    /(?:संवाद|बातचीत|गुरु\s*और\s*शिष्य|शिष्य|dialogue|conversation|two\s*character|interview|debate|podcast|2\s*character)/i.test(
      prompt,
    );
  const isHindi = /[\u0900-\u097f]/.test(prompt) || /(?:बनाओ|वीडियो|कहानी|ज्योतिष|भक्ति|उपाय|मंत्र|hindi|hinglish)/i.test(lower);
  const isVedic =
    /(?:शिव|हनुमान|लक्ष्मी|कृष्ण|राम|शनि|बृहस्पति|राहु|कुंडली|ज्योतिष|भक्ति|मंत्र|उपाय|दीपक|मंदिर|पंचांग|वेद|गुरु|vedic|shiva|astrology|kundli|mantra|temple)/i.test(
      prompt,
    );
  const aspectRatio: '9:16' | '16:9' =
    /(?:16:9|youtube\s*long|landscape|horizontal|widescreen)/i.test(lower) ? '16:9' : '9:16';

  let recommendedBgm: Mp4DirectorAutoConfig['recommendedBgmMode'] = isVedic
    ? 'vedic_tanpura'
    : 'cinematic_rise';
  if (/रहस्य|शनि|राहु|दोष|mystery|suspense|dark|secret/i.test(lower)) {
    recommendedBgm = 'mystery_suspense';
  } else if (/टेक|ai|tech|cyber|future|coding/i.test(lower)) {
    recommendedBgm = 'tech_cyber';
  } else if (/बिज़नेस|news|finance|money|business/i.test(lower)) {
    recommendedBgm = 'corporate_news';
  }

  return {
    durationSec,
    shotCount,
    isDialogue,
    isHindi,
    isVedic,
    recommendedBgm,
    aspectRatio,
  };
}

function enrichStoryboardWith3dCastAndDirector(params: {
  storyboard: NormalizedStoryboardDoc;
  isDialogue: boolean;
  characters: CharacterDnaProfile[];
}): NormalizedStoryboardDoc {
  const { storyboard, isDialogue, characters } = params;
  const primaryChar = characters[0]?.id || DEFAULT_PRIMARY_CHARACTER_ID;
  const secondaryChar =
    characters.find((c) => c.id !== primaryChar && c.archetype === 'young_seeker')?.id ||
    characters.find((c) => c.id !== primaryChar)?.id ||
    DEFAULT_SECONDARY_CHARACTER_ID;

  let prevLayout: DirectorLayoutVariant | undefined;
  const enrichedScenes: StoryboardSceneItem[] = (storyboard.scenes || []).map((sc, idx, arr) => {
    const cleanScene: StoryboardSceneItem = { ...sc };
    // Never keep legacy external AI URLs
    if (
      cleanScene.imageUrl &&
      /pollinations\.ai|oaidalle|replicate\.delivery|fal\.media/i.test(cleanScene.imageUrl)
    ) {
      delete cleanScene.imageUrl;
    }
    delete cleanScene.useAiImage;

    const directorSpec = compileShotDirectorSpec(cleanScene, idx, prevLayout);
    prevLayout = directorSpec.layout_variant;
    cleanScene.directorSpec = directorSpec;

    const isHookOrCta = idx === 0 || idx === arr.length - 1;
    if (isDialogue) {
      const cast: ShotCastConfig = {
        mode: 'dual_dialogue',
        primaryCharacterId: primaryChar,
        secondaryCharacterId: secondaryChar,
        activeSpeaker: idx % 2 === 0 ? 'left' : 'right',
      };
      cleanScene.cast = cast;
      cleanScene.visualModeOverride = 'digital_human_3d';
    } else if (isHookOrCta) {
      cleanScene.cast = {
        mode: 'solo',
        primaryCharacterId: primaryChar,
      };
    }

    return cleanScene;
  });

  return {
    ...storyboard,
    scenes: enrichedScenes,
  };
}

/**
 * Runs the complete One-Prompt Autonomous Production Pipeline (Real AI Only):
 * Universal Real-AI Multi-Provider Failover (15s per-model timeout) → 8-Action Director + Mode E Casting → Broadcast Pre-Render Audit.
 * Never falls back to offline/dummy template scripts.
 */
export async function runAutonomousOnePromptProduction(params: {
  ideaPrompt: string;
  apiKeys: ApiKeyEntry[];
  activeBrand: CreatorBrandProfile;
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onProgress?: (status: string) => void;
}): Promise<AutonomousProductionResult> {
  const { ideaPrompt, apiKeys, activeBrand, signal, onKeyHealthUpdate, onProgress } = params;
  const intent = parseIdeaIntent(ideaPrompt);
  const characters = getCachedCharacterProfiles();

  const styleSel = loadCinemaStyleSelection();
  const activeCinemaStyle = resolveEffectiveCinemaStyle(
    styleSel.activeStyleId,
    ideaPrompt,
    activeBrand.visualPreset,
  );
  onProgress?.('Connecting to real AI Director (15s per-model failover)...');
  const llmRes = await generateMp4DirectorConfigFromIdea({
    ideaPrompt,
    keys: apiKeys,
    activeBrand: activeBrand.brandName.trim() ? activeBrand : null,
    activeStyle: activeCinemaStyle,
    isStyleLocked: styleSel.isLocked,
    signal,
    onKeyHealthUpdate,
    onProgress,
  });

  const baseConfig = llmRes.config;
  const baseStoryboard = llmRes.storyboard;
  const providerLabel = `${llmRes.providerLabel} (${llmRes.modelUsed})`;
  const tierUsed: 1 | 4 = 1;

  // Assign Script-Driven 8-Action Director + Mode E Solo/Dual Cast
  const enriched = enrichStoryboardWith3dCastAndDirector({
    storyboard: baseStoryboard,
    isDialogue: intent.isDialogue,
    characters,
  });

  // Run Broadcast Pre-Render Auto-Audit & apply clean repair automatically
  const audit = runBroadcastPreRenderAudit({
    storyboard: enriched,
    brand: activeBrand,
    visualStyleMode: intent.isDialogue ? 'digital_human_3d' : 'auto_cinema_mix',
    hasVoiceAudio: false,
  });

  const finalStoryboard = audit.repairedStoryboard;
  const finalConfig: Mp4DirectorAutoConfig = {
    ...baseConfig,
    aspectRatio: intent.aspectRatio,
    recommendedBgmMode: baseConfig.recommendedBgmMode || intent.recommendedBgm,
    sceneCount: finalStoryboard.scenes.length,
    storyboardJson: JSON.stringify(finalStoryboard, null, 2),
  };

  return {
    config: finalConfig,
    storyboard: finalStoryboard,
    providerLabel,
    tierUsed,
    isDialogueMode: intent.isDialogue,
    detectedDurationSec: intent.durationSec,
    auditPassed: audit.broadcastReady,
  };
}
