import {
  CheckCircle2,
  Clapperboard,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Play,
  Sparkles,
  Square,
  AlertTriangle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CreatorBrandProfile } from '../../data/creatorPresets';
import {
  ApiKeyEntry,
  Mp4DirectorAutoConfig,
} from '../../types/studio';
import {
  BgmMode,
  BrowserExportResolution,
  BrowserMotionThemeId,
  buildStoryboardVoiceSpecs,
  exportBrowserNativeMp4,
} from '../../services/browserNativeMp4Engine';
import {
  loadPersistedBgmMode,
  loadPersistedCustomBgm,
  savePersistedBgmMode,
} from '../../services/customBgmStore';
import {
  BGM_LIBRARY_CHANGED_EVENT,
  loadBgmLibraryTracks,
  loadSmartAutoSelectBgm,
  pickSmartLibraryTrackForContext,
} from '../../services/bgmLibraryStore';
import {
  loadActiveVisualSkillId,
  loadCustomGraphics,
  loadVisualSkillProfiles,
} from '../../services/customVisualSkillStore';
import {
  detectVoicePersonaFromScript,
  isDefaultGenericBrand,
  loadSavedBrandProfile,
  ShotDialogueTurnTiming,
  validateAndRepairStoryboardJson,
} from '../../services/mp4DirectorService';
import { enrichStoryboardWithMasterBlueprint } from '../../services/masterBlueprintAiEngine';
import {
  FreeHindiVoiceId,
  generateFreeUnlimitedHindiVoice,
  normalizeFreeVoiceModeId,
  sanitizeScriptForTts,
} from '../../services/ttsService';
import {
  computeMp4ConfigHash,
  loadCachedMp4Render,
  saveCachedMp4Render,
} from '../../services/mp4RenderCacheStore';
import {
  loadPersistedCinemaVisualStyle,
  loadPersistedEnable3dCharacter,
  runBroadcastPreRenderAudit,
} from '../../services/cinemaMixEngine';
import { loadCinemaStyleSelection, loadSavedVolumetricRenderMode } from '../../services/cinemaStyleStore';
import { applyCinemaStyleToStoryboard } from '../../services/customShotRendererEngine';
import { generateViralSocialSeoPack } from '../../services/socialSeoGenerator';
import { SocialSeoKitCard } from './SocialSeoKitCard';

export interface InChatMp4RenderCardProps {
  config: Mp4DirectorAutoConfig;
  keys: ApiKeyEntry[];
  autoStartRender?: boolean;
  routedVoiceoverBlob?: Blob | null;
  routedBgmBlob?: Blob | null;
  routedGlobalBackdropUrl?: string | null;
  mediaRouteBadges?: string[];
  onApplyToMp4Studio: (config: Mp4DirectorAutoConfig) => void;
}

export function InChatMp4RenderCard({
  config,
  keys,
  autoStartRender = false,
  routedVoiceoverBlob = null,
  routedBgmBlob = null,
  routedGlobalBackdropUrl = null,
  mediaRouteBadges = [],
  onApplyToMp4Studio,
}: InChatMp4RenderCardProps) {
  const [renderStatus, setRenderStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileSizeMb, setFileSizeMb] = useState<string>('');
  const [renderedSpecLabel, setRenderedSpecLabel] = useState<string>('');
  const [audioNote, setAudioNote] = useState<string>('');
  const [voiceOnlyNoBgm, setVoiceOnlyNoBgm] = useState<boolean>(
    () => !routedBgmBlob && loadPersistedBgmMode() === 'none',
  );
  const [enableCinemaSfx, setEnableCinemaSfx] = useState<boolean>(() => {
    try {
      const parsed = JSON.parse(config.storyboardJson || '{}') as { audio?: { cinemaSfx?: boolean } };
      return typeof parsed?.audio?.cinemaSfx === 'boolean' ? parsed.audio.cinemaSfx : true;
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      const parsed = JSON.parse(config.storyboardJson || '{}') as { audio?: { cinemaSfx?: boolean } };
      if (typeof parsed?.audio?.cinemaSfx === 'boolean') {
        setEnableCinemaSfx(parsed.audio.cinemaSfx);
      }
    } catch {
      // ignore malformed JSON
    }
  }, [config.storyboardJson]);
  const [renderResolution, setRenderResolution] = useState<BrowserExportResolution>('1080p');
  const badgeFps: 30 | 60 = /"fps"\s*:\s*30\b/.test(config.storyboardJson || '') ? 30 : 60;
  const [persistedCustomBgmName, setPersistedCustomBgmName] = useState<string | null>(null);
  const [smartLibraryTrackName, setSmartLibraryTrackName] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const createdUrlRef = useRef<string | null>(null);
  const resolvedVoiceBadge = useMemo(() => {
    if (config.voicePersona && config.voicePersonaLabel) {
      return {
        voicePersona: config.voicePersona as FreeHindiVoiceId,
        voicePersonaLabel: config.voicePersonaLabel,
      };
    }
    return detectVoicePersonaFromScript(
      config.elevenlabsScript || config.narration || config.storyboardJson || '',
    );
  }, [config.voicePersona, config.voicePersonaLabel, config.elevenlabsScript, config.narration, config.storyboardJson]);
  const configHash = useMemo(
    () => `${computeMp4ConfigHash(config)}_${renderResolution}_${resolvedVoiceBadge.voicePersona}_${enableCinemaSfx ? 'sfx1' : 'sfx0'}`,
    [config, renderResolution, resolvedVoiceBadge.voicePersona, enableCinemaSfx],
  );
  const [restoredFromCache, setRestoredFromCache] = useState(false);
  void autoStartRender; // Explicit click-only render policy: never auto-restart render on tab switch/page return

  const socialSeoPack = useMemo(() => {
    const savedBrand = loadSavedBrandProfile();
    const effectiveBrand: CreatorBrandProfile = {
      ...savedBrand,
      brandName: config.brandName || savedBrand.brandName,
      websiteCta: config.websiteCta || savedBrand.websiteCta,
      visualPreset: config.visualPreset || savedBrand.visualPreset,
      language: config.language || savedBrand.language,
    };
    const repaired = validateAndRepairStoryboardJson(config.storyboardJson, effectiveBrand);
    return generateViralSocialSeoPack({
      storyboard: repaired.normalized,
      brand: effectiveBrand,
      topicHint: config.topic,
    });
  }, [config]);

  useEffect(() => {
    let active = true;
    const refreshBadges = async () => {
      if (!routedBgmBlob && loadSmartAutoSelectBgm()) {
        const tracks = await loadBgmLibraryTracks().catch(() => []);
        if (!active) return;
        const picked = pickSmartLibraryTrackForContext(tracks, {
          visualPreset: config.visualPreset || 'general_shorts',
          narrationText: config.narration || '',
          topic: config.topic || '',
        });
        setSmartLibraryTrackName(picked ? picked.track.name : null);
      } else if (active) {
        setSmartLibraryTrackName(null);
      }

      if (!routedBgmBlob && loadPersistedBgmMode() === 'upload_bgm') {
        const saved = await loadPersistedCustomBgm().catch(() => null);
        if (active && saved) setPersistedCustomBgmName(saved.fileName);
      }
    };
    void refreshBadges();
    const onChanged = () => void refreshBadges();
    window.addEventListener(BGM_LIBRARY_CHANGED_EVENT, onChanged);
    return () => {
      active = false;
      window.removeEventListener(BGM_LIBRARY_CHANGED_EVENT, onChanged);
    };
  }, [routedBgmBlob, config.visualPreset, config.narration, config.topic]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (createdUrlRef.current) {
        URL.revokeObjectURL(createdUrlRef.current);
      }
    };
  }, []);

  const handleStartInChatRender = useCallback(async () => {
    if (renderStatus === 'rendering') return;

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    if (createdUrlRef.current) {
      URL.revokeObjectURL(createdUrlRef.current);
      createdUrlRef.current = null;
      setVideoUrl(null);
    }

    setRenderStatus('rendering');
    setRestoredFromCache(false);
    setProgressPct(2);
    setProgressMsg('Preparing storyboard, Brand Preset & 2D animations...');
    setErrorMsg('');
    setAudioNote('');

    let tempSceneObjectUrls: string[] = [];
    try {
      const savedBrand = loadSavedBrandProfile();
      const useConfigBrand =
        isDefaultGenericBrand(savedBrand) ||
        config.brandPresetId === 'pandit_ji_online' ||
        (Boolean(config.brandName?.trim()) &&
          config.brandName.trim().toLowerCase() !== 'my creator studio');
      const brand: CreatorBrandProfile = useConfigBrand
        ? {
            ...savedBrand,
            brandName: config.brandName || savedBrand.brandName,
            websiteCta: config.websiteCta || savedBrand.websiteCta,
            visualPreset: config.visualPreset || savedBrand.visualPreset,
            language: config.language || savedBrand.language,
            tone: config.tone || savedBrand.tone,
            customTone: config.customTone || '',
          }
        : {
            ...savedBrand,
            visualPreset: config.visualPreset || savedBrand.visualPreset,
            language: config.language || savedBrand.language,
          };

      const visualStyleMode = loadPersistedCinemaVisualStyle();
      const repaired = validateAndRepairStoryboardJson(config.storyboardJson, brand);
      const enriched = enrichStoryboardWithMasterBlueprint({
        storyboard: repaired.normalized,
        visualPreset: brand.visualPreset,
        topicHint: config.topic || repaired.normalized.title,
      });
      const preAudit = runBroadcastPreRenderAudit({
        storyboard: enriched,
        brand,
        visualStyleMode,
        hasVoiceAudio: true,
      });
      const storyboard = preAudit.repairedStoryboard;

      // 1. Zero-stall genuine Hindi Neural Voice strategy:
      //    Priority A: User-attached voiceover track
      //    Priority B: Genuine Male (MadhurNeural / Gemini Charon), Female (SwaraNeural / Gemini Aoede),
      //                or Dialogue (Swara + Madhur) with zero-tag prosody & -16 LUFS mastering
      //    Priority C: Clean caption-timed narration fallback + auto-ducked BGM (12%) + Cinema SFX
      const bgmLabelForNote = voiceOnlyNoBgm
        ? 'No BGM (Voice Only)'
        : routedBgmBlob
          ? 'Auto-Ducked Custom BGM (12%)'
          : 'Auto-Ducked BGM (12%)';

      let finalAudioNote = `Caption-timed pacing + ${bgmLabelForNote}`;
      let effectiveAudioBlob: Blob | null = routedVoiceoverBlob || null;
      let lockedShotAudioDurationsSec: number[] | undefined;
      let lockedShotTurnTimingsSec: ShotDialogueTurnTiming[][] | undefined;
      if (effectiveAudioBlob) {
        finalAudioNote = `Using uploaded Voiceover + ${bgmLabelForNote}`;
        setAudioNote(finalAudioNote);
      } else {
        const sceneProsodyScript = storyboard.scenes
          .map((s) => {
            const rawLine = (s.elevenlabs_script || s.narration || s.caption || '').trim();
            if (!rawLine) return '';
            if (s.speaker && !/\[\s*(?:female|male)\s*\]/i.test(rawLine)) {
              return `[${s.speaker}] ${rawLine}`;
            }
            return rawLine;
          })
          .filter(Boolean)
          .join(' [pause] ');
        const prosodyScript =
          (/\b\[\s*(?:female|male)\s*\]/i.test(config.elevenlabsScript || '') ||
          /\[\s*(?:female|male|pause|thoughtful)\s*\]/i.test(config.elevenlabsScript || '')
            ? config.elevenlabsScript
            : sceneProsodyScript || storyboard.elevenlabs_script || storyboard.narration || config.narration || ''
          ).trim();
        const cleanSpokenCheck = sanitizeScriptForTts(prosodyScript, { preserveSsmlBreaks: false });
        const shotTexts = storyboard.scenes.map((s) =>
          sanitizeScriptForTts(s.narration || s.caption || '', { preserveSsmlBreaks: false }),
        );
        if (cleanSpokenCheck.length > 6) {
          setProgressPct(5);
          setProgressMsg(`Synthesizing ${resolvedVoiceBadge.voicePersonaLabel}...`);
          try {
            const shotVoiceSpecs = buildStoryboardVoiceSpecs(storyboard);
            const blueprintVoiceMode =
              typeof storyboard.audio?.voiceMode === 'string' && storyboard.audio.voiceMode.trim()
                ? normalizeFreeVoiceModeId(storyboard.audio.voiceMode.trim(), {
                    language: storyboard.language || brand.language,
                  })
                : resolvedVoiceBadge.voicePersona;
            const tts = await generateFreeUnlimitedHindiVoice({
              text: prosodyScript,
              shotTexts,
              shotVoiceSpecs,
              voiceId: blueprintVoiceMode,
              autoExtendDuration: storyboard.audio?.autoExtendDuration === true,
              apiKeys: keys,
              signal: ctrl.signal,
              onStatus: (msg) => {
                setProgressMsg(msg);
              },
            });
            effectiveAudioBlob = tts.blob;
            if (tts.shotAudioDurationsSec.length === storyboard.scenes.length) {
              lockedShotAudioDurationsSec = tts.shotAudioDurationsSec;
            }
            if (tts.shotTurnTimingsSec && tts.shotTurnTimingsSec.length === storyboard.scenes.length) {
              lockedShotTurnTimingsSec = tts.shotTurnTimingsSec;
            }
            finalAudioNote = `${blueprintVoiceMode} (${tts.providerLabel}) + ${bgmLabelForNote}${enableCinemaSfx ? ' + Cinema SFX' : ''}`;
            setAudioNote(finalAudioNote);
          } catch {
            // Never stall! Fall back cleanly to caption-timed narration + BGM
            finalAudioNote = `Caption-timed pacing + ${bgmLabelForNote}`;
            setAudioNote(finalAudioNote);
          }
        } else {
          finalAudioNote = `Caption-timed pacing + ${bgmLabelForNote}`;
          setAudioNote(finalAudioNote);
        }
      }

      if (ctrl.signal.aborted) return;

      // Load active IndexedDB visual skill & custom graphics so in-chat renders match MP4 Studio 1:1
      const [allSkills, customGraphics] = await Promise.all([
        loadVisualSkillProfiles().catch(() => []),
        loadCustomGraphics().catch(() => []),
      ]);
      const activeSkillId = loadActiveVisualSkillId();
      const activeVisualSkill = activeSkillId
        ? allSkills.find((s) => s.id === activeSkillId) || null
        : null;

      const firstTemplateId = storyboard.scenes[0]?.customAnim?.sceneTemplateId;
      const motionTheme: BrowserMotionThemeId =
        firstTemplateId === 'anime_dramatic_2d'
          ? 'anime-dramatic'
          : brand.visualPreset === 'vedic_astrology'
            ? 'paper-atlas'
            : brand.visualPreset === 'educational' || brand.visualPreset === 'finance_facts'
              ? 'inside-out'
              : 'stick-story';

      const rawBgm = storyboard.audio?.bgmMode || config.recommendedBgmMode;
      let effectiveBgmMode: BgmMode = 'auto_match';
      let effectiveBgmBlob: Blob | null = routedBgmBlob || null;

      if (voiceOnlyNoBgm || storyboard.audio?.bgmEnabled === false || rawBgm === 'none') {
        effectiveBgmMode = 'none';
        effectiveBgmBlob = null;
      } else if (routedBgmBlob) {
        effectiveBgmMode = 'upload_bgm';
        effectiveBgmBlob = routedBgmBlob;
      } else {
        // Priority 1: Smart Auto-Select from IndexedDB MP4-to-BGM Library (skips vocal-flagged tracks)
        let pickedFromLibrary = false;
        if (loadSmartAutoSelectBgm()) {
          const libTracks = await loadBgmLibraryTracks().catch(() => []);
          const picked = pickSmartLibraryTrackForContext(libTracks, {
            visualPreset: brand.visualPreset,
            motionTheme,
            narrationText: storyboard.narration,
            topic: config.topic,
          });
          if (picked) {
            effectiveBgmMode = 'upload_bgm';
            effectiveBgmBlob = picked.track.blob;
            pickedFromLibrary = true;
            finalAudioNote = `${effectiveAudioBlob ? 'Synced Voice' : 'Caption Pacing'} + Library BGM (${picked.track.name} · 1.5s crossfade @ ~16%)`;
            setAudioNote(finalAudioNote);
          }
        }

        if (!pickedFromLibrary) {
          if (loadPersistedBgmMode() === 'upload_bgm') {
            const persisted = await loadPersistedCustomBgm().catch(() => null);
            if (persisted) {
              effectiveBgmMode = 'upload_bgm';
              effectiveBgmBlob = persisted.blob;
            } else {
              effectiveBgmMode =
                rawBgm === 'none' ||
                rawBgm === 'auto_match' ||
                rawBgm === 'vedic_tanpura' ||
                rawBgm === 'tech_cyber' ||
                rawBgm === 'cinematic_rise' ||
                rawBgm === 'corporate_news' ||
                rawBgm === 'mystery_suspense'
                  ? rawBgm
                  : 'auto_match';
            }
          } else {
            effectiveBgmMode =
              rawBgm === 'none' ||
              rawBgm === 'auto_match' ||
              rawBgm === 'vedic_tanpura' ||
              rawBgm === 'tech_cyber' ||
              rawBgm === 'cinematic_rise' ||
              rawBgm === 'corporate_news' ||
              rawBgm === 'mystery_suspense'
                ? rawBgm
                : 'auto_match';
          }
        }
      }

      const activeAspect =
        config.aspectRatio === '16:9' ||
        config.aspectRatio === '1:1' ||
        config.aspectRatio === '4:5' ||
        config.aspectRatio === '9:16'
          ? config.aspectRatio
          : '9:16';
      // Pure 3D & Procedural Cinema Pipeline: apply active/locked Cinema Style + per-shot 60fps custom Canvas animations
      const cleanedBaseStoryboard = {
        ...storyboard,
        scenes: (storyboard.scenes || []).map((sc) => {
          const next = { ...sc };
          if (next.imageUrl && /pollinations\.ai|oaidalle|replicate\.delivery|fal\.media/i.test(next.imageUrl)) {
            delete next.imageUrl;
          }
          delete next.useAiImage;
          return next;
        }),
      };
      const activeStyleSel = loadCinemaStyleSelection();
      const exportStoryboard = applyCinemaStyleToStoryboard({
        storyboard: cleanedBaseStoryboard,
        globalStyleId: activeStyleSel.activeStyleId,
        topicHint: config.topic,
        preserveShotOverrides: true,
      });

      if (ctrl.signal.aborted) return;

      // Default 1080p Ultra HD @ 60fps (with 1-tap 720p Fast toggle & Auto-Memory Guard)
      const rawFmtRes = String(storyboard.format?.resolution || '').trim().toLowerCase();
      const effectiveResolution: BrowserExportResolution =
        rawFmtRes === '480p' || rawFmtRes === '720p' || rawFmtRes === '1080p'
          ? (rawFmtRes as BrowserExportResolution)
          : renderResolution;
      const effectiveFps: 30 | 60 =
        storyboard.format?.fps === 30 ? 30 : 60;
      const effectiveAutoSfx = enableCinemaSfx;
      const result = await exportBrowserNativeMp4({
        storyboard: exportStoryboard,
        brand,
        theme: motionTheme,
        aspectRatio: activeAspect,
        resolution: effectiveResolution,
        fps: effectiveFps,
        audioBlob: effectiveAudioBlob,
        voiceMode: storyboard.audio?.voiceMode || resolvedVoiceBadge.voicePersona,
        requireVoiceAudio: Boolean(effectiveAudioBlob),
        audioSourceLabel: effectiveAudioBlob
          ? finalAudioNote || 'Gemini TTS'
          : effectiveBgmMode !== 'none'
            ? 'Silent Voice + BGM'
            : 'Silent Mode',
        shotAudioDurationsSec: lockedShotAudioDurationsSec,
        shotTurnTimingsSec: lockedShotTurnTimingsSec,
        bgmMode: effectiveBgmMode,
        bgmBlob: effectiveBgmBlob,
        enableAutoSfx: effectiveAutoSfx,
        enableOutro: false,
        enableLowerThird: false,
        visualStyleMode,
        enable3dCharacter: loadPersistedEnable3dCharacter(),
        renderMode:
          exportStoryboard.renderMode ??
          exportStoryboard.blueprintConfig?.renderMode ??
          loadSavedVolumetricRenderMode(),
        activeVisualSkill,
        customGraphics,
        backgroundImageUrl: routedGlobalBackdropUrl || null,
        signal: ctrl.signal,
        onProgress: (info) => {
          setProgressPct(info.percent);
          setProgressMsg(info.message);
        },
      });

      const blobUrl = URL.createObjectURL(result.blob);
      const specLabel = `${result.width}×${result.height} @ ${result.fps}fps${
        result.memoryGuard.fpsFallbackApplied ? ' (Low-RAM Guard)' : ''
      }`;
      createdUrlRef.current = blobUrl;
      setVideoUrl(blobUrl);
      setFileSizeMb((result.blob.size / (1024 * 1024)).toFixed(2));
      setRenderedSpecLabel(specLabel);
      setProgressPct(100);
      setProgressMsg('MP4 Ready!');
      setRenderStatus('done');

      // Persist rendered MP4 blob in IndexedDB keyed by storyboard hash so page reload
      // restores the preview player instantly without re-rendering or auto-downloading.
      void saveCachedMp4Render({
        hash: configHash,
        blob: result.blob,
        specLabel,
        audioNote: finalAudioNote,
        topic: config.topic || 'omniflow-video',
        aspectRatio: activeAspect,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setRenderStatus('idle');
        setProgressPct(0);
        setProgressMsg('');
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not render MP4 in browser. Try opening in MP4 Studio.',
      );
      setRenderStatus('error');
    } finally {
      tempSceneObjectUrls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
    }
  }, [
    renderStatus,
    config,
    configHash,
    keys,
    renderResolution,
    routedVoiceoverBlob,
    routedBgmBlob,
    routedGlobalBackdropUrl,
    voiceOnlyNoBgm,
    enableCinemaSfx,
    resolvedVoiceBadge,
  ]);

  // Step 1 on mount / reload: check IndexedDB MP4 cache keyed by storyboard hash first.
  // If cached, restore the MP4 preview player immediately WITHOUT re-rendering or downloading.
  // Never auto-restart rendering on mount or tab return — requires explicit user click on Render button.
  useEffect(() => {
    let cancelled = false;
    if (!abortRef.current) {
      setRenderStatus('idle');
      setProgressPct(0);
      setProgressMsg('');
    }

    const hydrateFromCache = async () => {
      const cached = await loadCachedMp4Render(configHash).catch(() => null);
      if (cancelled) return;

      if (cached && cached.blob.size > 0) {
        if (createdUrlRef.current) {
          URL.revokeObjectURL(createdUrlRef.current);
        }
        const blobUrl = URL.createObjectURL(cached.blob);
        createdUrlRef.current = blobUrl;
        setVideoUrl(blobUrl);
        setFileSizeMb((cached.blob.size / (1024 * 1024)).toFixed(2));
        setRenderedSpecLabel(cached.specLabel || '');
        setAudioNote(cached.audioNote || '');
        setProgressPct(100);
        setProgressMsg('MP4 Ready!');
        setRestoredFromCache(true);
        setRenderStatus('done');
      }
    };

    void hydrateFromCache();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !abortRef.current) {
        setRenderStatus((prev) => (prev === 'rendering' ? 'idle' : prev));
        setProgressPct((prev) => (abortRef.current ? prev : prev === 100 ? 100 : 0));
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [configHash]);

  const handleCancel = () => {
    abortRef.current?.abort();
    setRenderStatus('idle');
    setProgressPct(0);
    setProgressMsg('');
  };

  const handleDownload = () => {
    if (!videoUrl) return;
    const safeSlug = (config.topic || 'omniflow-video')
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42);
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `${safeSlug || 'omniflow-video'}-${config.aspectRatio.replace(':', 'x')}.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="mt-3 space-y-2.5 rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-zinc-950/90 to-emerald-500/10 p-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/20 text-amber-300">
            <Clapperboard className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-semibold text-amber-200">
            🎬 MP4 Studio Configuration Ready
          </span>
        </div>
        <span className="rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 font-mono text-[10.5px] text-zinc-300">
          {config.aspectRatio} · {config.sceneCount} shots · {config.scriptLengthLabel}
        </span>
      </div>

      {/* Metadata Pills */}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-100">
          {resolvedVoiceBadge.voicePersonaLabel}
        </span>
        <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-200">
          Brand: {config.brandName}
        </span>
        <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-200">
          Style: {config.visualPresetLabel}
        </span>
        <span className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-violet-200">
          BGM:{' '}
          {voiceOnlyNoBgm
            ? 'No BGM (Voice Only)'
            : routedBgmBlob
              ? 'Custom Uploaded BGM'
              : smartLibraryTrackName
                ? `Auto-Library: ${smartLibraryTrackName}`
                : persistedCustomBgmName
                  ? `Saved MP3: ${persistedCustomBgmName}`
                  : config.recommendedBgmMode || 'Auto-Match'}
        </span>
        <button
          type="button"
          onClick={() => setEnableCinemaSfx((prev) => !prev)}
          title="Procedural scene-synced Soft Whoosh, Cosmic Chime & Rising Tone SFX"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
            enableCinemaSfx
              ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
              : 'border-zinc-700 bg-zinc-900/90 text-zinc-400 hover:border-zinc-600'
          }`}
        >
          <span>{enableCinemaSfx ? 'Cinema SFX: ON' : 'Cinema SFX: OFF'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const nextVoiceOnly = !voiceOnlyNoBgm;
            setVoiceOnlyNoBgm(nextVoiceOnly);
            if (nextVoiceOnly) {
              savePersistedBgmMode('none');
            } else {
              savePersistedBgmMode(
                routedBgmBlob || persistedCustomBgmName ? 'upload_bgm' : 'auto_match',
              );
            }
          }}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
            voiceOnlyNoBgm
              ? 'border-amber-500/50 bg-amber-500/20 text-amber-100'
              : 'border-zinc-700 bg-zinc-900/90 text-zinc-300 hover:border-zinc-600'
          }`}
        >
          {voiceOnlyNoBgm ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
          <span>{voiceOnlyNoBgm ? 'No BGM (Voice Only)' : 'Voice Only Toggle'}</span>
        </button>
        <button
          type="button"
          disabled={renderStatus === 'rendering'}
          onClick={() =>
            setRenderResolution((prev) =>
              prev === '1080p' ? '480p' : prev === '480p' ? '720p' : '1080p',
            )
          }
          title={`Switch between 1080p ${badgeFps}fps Master, 480p ${badgeFps}fps Fast Draft, and 720p ${badgeFps}fps`}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors disabled:opacity-50 ${
            renderResolution === '1080p'
              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-100'
              : renderResolution === '480p'
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-100'
                : 'border-sky-500/45 bg-sky-500/15 text-sky-100'
          }`}
        >
          <span>
            {renderResolution === '1080p'
              ? `🎬 1080p ${badgeFps}fps Master`
              : renderResolution === '480p'
                ? `⚡ 480p ${badgeFps}fps Fast Draft`
                : `720p ${badgeFps}fps`}
          </span>
        </button>
        {mediaRouteBadges.map((b) => (
          <span
            key={b}
            className="rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-amber-100"
          >
            {b}
          </span>
        ))}
      </div>

      {/* Live Rendering Progress Bar (0% -> 100%) */}
      {renderStatus === 'rendering' && (
        <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-zinc-950/90 p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{progressMsg || 'Rendering MP4 in browser...'}</span>
            </span>
            <span className="font-mono font-bold text-emerald-200">{progressPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-emerald-400 transition-all duration-150"
              style={{ width: `${Math.max(3, progressPct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10.5px] text-zinc-400">
            <span>{audioNote || '100% Browser-Native WebCodecs Engine'}</span>
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-rose-300 hover:bg-rose-500/15"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>Stop</span>
            </button>
          </div>
        </div>
      )}

      {/* Error State */}
      {renderStatus === 'error' && errorMsg && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-950/35 px-2.5 py-2 text-[11px] text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Inline Finished MP4 Player + 1-Tap Download */}
      {renderStatus === 'done' && videoUrl && (
        <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-zinc-950/95 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                MP4 Ready ({fileSizeMb} MB{renderedSpecLabel ? ` · ${renderedSpecLabel}` : ''}
                {restoredFromCache ? ' · Cached' : ''})
              </span>
            </span>
            {audioNote && <span className="text-[10.5px] text-zinc-400">{audioNote}</span>}
          </div>
          <div className="overflow-hidden rounded-lg border border-zinc-800 bg-black">
            <video
              src={videoUrl}
              controls
              playsInline
              className={`mx-auto max-h-[340px] w-full object-contain ${
                config.aspectRatio === '16:9'
                  ? 'aspect-video'
                  : config.aspectRatio === '1:1'
                    ? 'aspect-square'
                    : config.aspectRatio === '4:5'
                      ? 'aspect-[4/5]'
                      : ''
              }`}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 shadow-sm transition-colors hover:bg-emerald-400"
            >
              <Download className="h-4 w-4" />
              <span>⬇️ Download MP4</span>
            </button>
            <button
              type="button"
              onClick={() => void handleStartInChatRender()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-600"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Re-render</span>
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Cross-Platform YouTube / Instagram / Facebook SEO Kit (Synced with JSON) */}
      <SocialSeoKitCard
        seoPack={socialSeoPack}
        defaultExpanded={false}
        compact
        syncedToJson
      />

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => onApplyToMp4Studio(config)}
          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-bold text-zinc-950 transition-colors hover:bg-amber-300"
        >
          <Film className="h-3.5 w-3.5" />
          <span>Apply to MP4 Studio &amp; Open</span>
          <ExternalLink className="h-3 w-3 opacity-80" />
        </button>

        {renderStatus !== 'rendering' && renderStatus !== 'done' && (
          <button
            type="button"
            onClick={() => void handleStartInChatRender()}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Render MP4 Here</span>
          </button>
        )}
      </div>
    </div>
  );
}
