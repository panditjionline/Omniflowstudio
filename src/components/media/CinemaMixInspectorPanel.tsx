import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Dices,
  Layers,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  Wand2,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CreatorBrandProfile } from '../../data/creatorPresets';
import {
  CharacterDnaProfile,
  DEFAULT_PRIMARY_CHARACTER_ID,
  DEFAULT_SECONDARY_CHARACTER_ID,
  getCachedCharacterProfiles,
  ShotCastConfig,
  subscribeCharacterDnaChanges,
} from '../../services/characterDnaStore';
import {
  BroadcastAuditReport,
  CINEMA_VISUAL_STYLE_OPTIONS,
  CinemaVisualStyleMode,
  detectVedicTopicPalette,
  resolveShotVisualMode,
  SHOT_MODE_META,
  ShotResolvedVisualMode,
} from '../../services/cinemaMixEngine';
import {
  AVATAR_BACKDROP_OPTIONS,
  AVATAR_CAMERA_OPTIONS,
  AVATAR_EMOTION_OPTIONS,
  AVATAR_GESTURE_OPTIONS,
  AvatarBackdropId,
  AvatarCameraPresetId,
  AvatarEmotionId,
  AvatarGestureId,
  inferAvatarRigSettingsForShot,
} from '../../services/digitalHuman3dEngine';
import {
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  StoryboardSceneItem,
} from '../../services/mp4DirectorService';
import {
  compileShotDirectorSpec,
  DIRECTOR_ACTION_OPTIONS,
  DirectorActionId,
  rerollShotDirectorSpec,
} from '../../services/scriptAnimationDirector';
import { ApiKeyEntry, KeyHealthStatus } from '../../types/studio';
import { CharacterDnaStudioModal } from './CharacterDnaStudioModal';

interface CinemaMixInspectorPanelProps {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  topicHint: string;
  aspectRatio: RenderAspectRatio;
  resolution?: '480p' | '720p' | '1080p';
  apiKeys: ApiKeyEntry[];
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  visualStyleMode: CinemaVisualStyleMode;
  onChangeVisualStyleMode: (mode: CinemaVisualStyleMode) => void;
  enable3dCharacter?: boolean;
  onToggleEnable3dCharacter?: (nextEnabled?: boolean) => void;
  onUpdateSceneAt: (
    sceneIndex: number,
    patch: Partial<
      Pick<
        StoryboardSceneItem,
        'imageUrl' | 'imagePrompt' | 'visualModeOverride' | 'avatarRig' | 'directorSpec' | 'cast'
      >
    >,
  ) => void;
  onApplyAuditRepair?: (repaired: NormalizedStoryboardDoc) => void;
  onJumpPreviewToShot?: (sceneIndex: number) => void;
  auditReport: BroadcastAuditReport;
  disabled?: boolean;
}

export function CinemaMixInspectorPanel({
  storyboard,
  visualStyleMode,
  onChangeVisualStyleMode,
  enable3dCharacter = false,
  onToggleEnable3dCharacter,
  onUpdateSceneAt,
  onApplyAuditRepair,
  onJumpPreviewToShot,
  auditReport,
  disabled = false,
}: CinemaMixInspectorPanelProps) {
  const [showAuditDetails, setShowAuditDetails] = useState(false);
  const [characterStudioOpen, setCharacterStudioOpen] = useState(false);
  const [studioTargetShotIdx, setStudioTargetShotIdx] = useState<number | null>(null);
  const [characters, setCharacters] = useState<CharacterDnaProfile[]>(() =>
    getCachedCharacterProfiles(),
  );

  useEffect(() => {
    return subscribeCharacterDnaChanges(() => {
      setCharacters(getCachedCharacterProfiles());
    });
  }, []);

  const scenes = storyboard.scenes || [];
  const activeStyleMeta = useMemo(
    () =>
      CINEMA_VISUAL_STYLE_OPTIONS.find((opt) => opt.id === visualStyleMode) ||
      CINEMA_VISUAL_STYLE_OPTIONS[0],
    [visualStyleMode],
  );

  const handleToggleVectorFallback = (shotIndex: number) => {
    const sc = scenes[shotIndex];
    if (!sc) return;
    const nextOverride: ShotResolvedVisualMode | undefined =
      sc.visualModeOverride === 'vedic_vector' ? undefined : 'vedic_vector';
    onUpdateSceneAt(shotIndex, { visualModeOverride: nextOverride });
    onJumpPreviewToShot?.(shotIndex);
  };

  const handleToggleDigitalHuman3d = (shotIndex: number) => {
    const sc = scenes[shotIndex];
    if (!sc) return;
    const nextOverride: ShotResolvedVisualMode | undefined =
      sc.visualModeOverride === 'digital_human_3d' ? undefined : 'digital_human_3d';
    const inferredRig = inferAvatarRigSettingsForShot({
      shotIndex,
      totalShots: scenes.length,
      text: `${sc.kicker || ''} ${sc.caption || ''} ${sc.narration || ''}`,
      hasAiBackdrop: false,
      override: sc.avatarRig,
    });
    onUpdateSceneAt(shotIndex, {
      visualModeOverride: nextOverride,
      avatarRig: nextOverride === 'digital_human_3d' ? inferredRig : sc.avatarRig,
      cast:
        nextOverride === 'digital_human_3d' && !sc.cast
          ? { mode: 'solo', primaryCharacterId: characters[0]?.id || DEFAULT_PRIMARY_CHARACTER_ID }
          : sc.cast,
    });
    onJumpPreviewToShot?.(shotIndex);
  };

  const handleUpdateShotCast = (shotIndex: number, nextCast: ShotCastConfig) => {
    onUpdateSceneAt(shotIndex, {
      cast: nextCast,
      visualModeOverride: 'digital_human_3d',
    });
    onJumpPreviewToShot?.(shotIndex);
  };

  const handleChangeDirectorAction = (shotIndex: number, nextAction: DirectorActionId) => {
    const sc = scenes[shotIndex];
    if (!sc) return;
    const prevLayout = shotIndex > 0 ? scenes[shotIndex - 1]?.directorSpec?.layout_variant : undefined;
    const baseSpec = sc.directorSpec || compileShotDirectorSpec(sc, shotIndex, prevLayout);
    onUpdateSceneAt(shotIndex, {
      directorSpec: {
        ...baseSpec,
        action: nextAction,
      },
    });
    onJumpPreviewToShot?.(shotIndex);
  };

  const handleChangeDirectorTriggerWord = (shotIndex: number, nextTrigger: string) => {
    const sc = scenes[shotIndex];
    if (!sc) return;
    const prevLayout = shotIndex > 0 ? scenes[shotIndex - 1]?.directorSpec?.layout_variant : undefined;
    const baseSpec = sc.directorSpec || compileShotDirectorSpec(sc, shotIndex, prevLayout);
    onUpdateSceneAt(shotIndex, {
      directorSpec: {
        ...baseSpec,
        trigger_word: nextTrigger,
      },
    });
  };

  const handleRerollDirectorAction = (shotIndex: number) => {
    const sc = scenes[shotIndex];
    if (!sc) return;
    const prevLayout = shotIndex > 0 ? scenes[shotIndex - 1]?.directorSpec?.layout_variant : undefined;
    const rerolled = rerollShotDirectorSpec(sc, shotIndex, prevLayout);
    onUpdateSceneAt(shotIndex, { directorSpec: rerolled });
    onJumpPreviewToShot?.(shotIndex);
  };

  return (
    <div className="space-y-3">
      {/* 1. Unified 5-Mode Pure 3D & Procedural Visual Style Selector */}
      <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-white">
              Visual Style Engine (100% Pure 3D &amp; Procedural — Zero External AI Images)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleEnable3dCharacter && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleEnable3dCharacter()}
                title={
                  enable3dCharacter
                    ? '3D Digital Human ON — tap for 100% Faceless Mode'
                    : 'Faceless Mode active — tap to turn ON 3D Digital Human'
                }
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border px-2.5 text-[10.5px] font-semibold transition-colors disabled:opacity-50 ${
                  enable3dCharacter
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                    : 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                }`}
              >
                <span>
                  {enable3dCharacter
                    ? '👤 3D Character: ON'
                    : '👤 3D Character: OFF (Faceless)'}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setStudioTargetShotIdx(null);
                setCharacterStudioOpen(true);
              }}
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded-lg border border-cyan-500/45 bg-cyan-500/15 px-2.5 text-[10.5px] font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" />
              <span>Characters &amp; Styles ({characters.length})</span>
            </button>
            <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-amber-200">
              {enable3dCharacter ? activeStyleMeta.shortLabel : 'Faceless 3D Mix'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
          {CINEMA_VISUAL_STYLE_OPTIONS.map((opt) => {
            const active = visualStyleMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => onChangeVisualStyleMode(opt.id)}
                className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors disabled:opacity-55 ${
                  active
                    ? opt.id === 'digital_human_3d'
                      ? 'border-cyan-400/75 bg-cyan-500/15 text-cyan-100 shadow-sm'
                      : 'border-amber-400/70 bg-amber-500/15 text-amber-100 shadow-sm'
                    : 'border-zinc-800 bg-zinc-950/75 text-zinc-300 hover:border-zinc-700 hover:text-white'
                }`}
              >
                <span
                  className={`text-[9.5px] font-bold uppercase tracking-wide ${
                    opt.id === 'digital_human_3d' ? 'text-cyan-300/95' : 'text-amber-300/90'
                  }`}
                >
                  {opt.badge}
                </span>
                <span className="line-clamp-1 text-[11px] font-semibold leading-tight">
                  {opt.id === 'auto_cinema_mix'
                    ? 'Auto 3D Mix'
                    : opt.id === 'vedic_vector'
                      ? 'Vedic Vector'
                      : opt.id === 'ai_cinematic'
                        ? 'Cinematic Stage'
                        : opt.id === 'hybrid_kundli'
                          ? 'Hybrid Kundli'
                          : opt.id === 'cinema_3d_parallax'
                            ? 'Cinema 3D & 2.5D'
                            : '3D Digital Human'}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] leading-relaxed text-zinc-400">{activeStyleMeta.description}</p>
      </div>

      {/* 2. Per-Shot Pure 3D Filmstrip, Script-Driven Action Director & Dual-Cast Controls */}
      <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-fuchsia-400" />
            <h3 className="text-xs font-semibold text-white">
              Shot Filmstrip, 3D Casting &amp; 8-Action Director ({scenes.length} Shots)
            </h3>
          </div>
          <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
            100% Native 60fps 3D &amp; Procedural
          </span>
        </div>

        {/* Horizontal Scrollable Shot Cards */}
        <div className="flex gap-2.5 overflow-x-auto pb-1.5">
          {scenes.map((sc, idx) => {
            const resolvedMode = resolveShotVisualMode(
              sc,
              idx,
              scenes.length,
              visualStyleMode,
              enable3dCharacter,
            );
            const modeMeta = SHOT_MODE_META[resolvedMode];
            const palette = detectVedicTopicPalette(
              `${sc.kicker || ''} ${sc.caption || ''} ${sc.narration || ''}`,
            );
            const isVectorForced = sc.visualModeOverride === 'vedic_vector';
            const isHuman3dActive = resolvedMode === 'digital_human_3d';
            const prevLayout = idx > 0 ? scenes[idx - 1]?.directorSpec?.layout_variant : undefined;
            const directorSpec = sc.directorSpec || compileShotDirectorSpec(sc, idx, prevLayout);
            const avatarRig = inferAvatarRigSettingsForShot({
              shotIndex: idx,
              totalShots: scenes.length,
              text: `${sc.kicker || ''} ${sc.caption || ''} ${sc.narration || ''}`,
              hasAiBackdrop: false,
              override: sc.avatarRig,
            });
            const shotCast: ShotCastConfig = sc.cast || {
              mode: 'solo',
              primaryCharacterId: characters[0]?.id || DEFAULT_PRIMARY_CHARACTER_ID,
              secondaryCharacterId: characters[1]?.id || DEFAULT_SECONDARY_CHARACTER_ID,
              activeSpeaker: 'left',
            };
            const primaryCharName =
              characters.find((c) => c.id === shotCast.primaryCharacterId)?.name || 'Acharya';
            const secondaryCharName =
              characters.find((c) => c.id === shotCast.secondaryCharacterId)?.name || 'Seeker';

            return (
              <div
                key={`filmstrip-${idx}`}
                className={`flex w-[240px] shrink-0 flex-col justify-between gap-2 rounded-xl border p-2.5 ${
                  isHuman3dActive
                    ? 'border-cyan-500/45 bg-zinc-950/95'
                    : 'border-zinc-800 bg-zinc-950/90'
                }`}
              >
                <div className="space-y-1.5">
                  {/* Shot Header Row */}
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-bold text-zinc-400">
                      #{idx + 1} · {(sc.duration_sec || sc.durationSec || 4).toFixed(1)}s
                    </span>
                    <span
                      className={`truncate rounded border px-1.5 py-0.5 text-[9.5px] font-semibold ${modeMeta.badgeClass}`}
                    >
                      {modeMeta.shortLabel}
                    </span>
                  </div>

                  {/* Pure 3D / Procedural Thumbnail Preview (Tap to jump Canvas Preview to this shot) */}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onJumpPreviewToShot?.(idx)}
                    title="Preview this shot on Canvas"
                    className="relative flex h-[82px] w-full items-center justify-center overflow-hidden rounded-lg border border-zinc-800 text-left transition-transform hover:border-amber-500/50"
                    style={{
                      background: `radial-gradient(circle at 50% 45%, ${palette.bgMid}, ${palette.bgTop})`,
                    }}
                  >
                    <div className="flex flex-col items-center justify-center gap-1 px-2 text-center">
                      <span
                        className="h-6 w-6 rounded-full border shadow-sm"
                        style={{
                          borderColor: palette.primary,
                          backgroundColor: palette.softWashRgba,
                        }}
                      />
                      <span className="line-clamp-1 text-[9.5px] font-semibold text-zinc-100">
                        {isHuman3dActive
                          ? shotCast.mode === 'dual_dialogue'
                            ? `${primaryCharName} ↔ ${secondaryCharName}`
                            : `${primaryCharName} (3D)`
                          : resolvedMode === 'cinema_3d_space'
                            ? '3D Cosmos & Saturn Rings'
                            : resolvedMode === 'parallax_25d'
                              ? '2.5D Volumetric Rays'
                              : resolvedMode === 'hybrid_kundli'
                                ? 'Glowing Diamond Kundli'
                                : palette.label}
                      </span>
                    </div>
                    {isHuman3dActive && (
                      <span className="absolute bottom-1.5 left-1.5 rounded bg-cyan-500/90 px-1.5 py-0.5 text-[8.5px] font-bold text-zinc-950">
                        {shotCast.mode === 'dual_dialogue' ? 'Dual 3D' : 'Solo 3D'}
                      </span>
                    )}
                  </button>

                  {/* Hindi Headline & Narration */}
                  <p className="line-clamp-1 text-[11px] font-semibold text-amber-100">
                    {sc.caption || sc.kicker || `शॉट ${idx + 1}`}
                  </p>
                  <p className="line-clamp-2 text-[10px] leading-snug text-zinc-400">
                    {sc.narration || sc.caption}
                  </p>

                  {/* Script-Driven Animation Director Controls */}
                  {!isHuman3dActive && (
                    <div className="space-y-1.5 rounded-lg border border-zinc-800/90 bg-zinc-900/75 p-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-amber-300/90">
                          <Zap className="h-2.5 w-2.5" />
                          <span>Action Director</span>
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleRerollDirectorAction(idx)}
                          title="Re-roll animation action & layout variant"
                          className="inline-flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-300 hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-45"
                        >
                          <Dices className="h-2.5 w-2.5" />
                          <span>Re-roll</span>
                        </button>
                      </div>

                      <select
                        value={directorSpec.action}
                        disabled={disabled}
                        onChange={(e) =>
                          handleChangeDirectorAction(idx, e.target.value as DirectorActionId)
                        }
                        aria-label={`Shot ${idx + 1} animation action`}
                        className="w-full rounded-md border border-zinc-700/80 bg-zinc-950 px-1.5 py-1 text-[10px] font-medium text-zinc-100 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                      >
                        {DIRECTOR_ACTION_OPTIONS.map((act) => (
                          <option key={act.id} value={act.id}>
                            {act.label}
                          </option>
                        ))}
                      </select>

                      {directorSpec.action !== 'ai_slow_motion' && (
                        <div className="flex items-center gap-1">
                          <span className="shrink-0 text-[9px] text-zinc-400">Trigger:</span>
                          <input
                            type="text"
                            disabled={disabled}
                            value={directorSpec.trigger_word}
                            onChange={(e) => handleChangeDirectorTriggerWord(idx, e.target.value)}
                            onBlur={() => onJumpPreviewToShot?.(idx)}
                            placeholder="spoken word"
                            className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[9.5px] text-amber-200 placeholder:text-zinc-600 focus:border-amber-400 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mode E: 3D Digital Human Cast & Rig Controls */}
                  {isHuman3dActive && (
                    <div className="space-y-1.5 rounded-lg border border-cyan-500/35 bg-cyan-950/25 p-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] font-bold uppercase tracking-wide text-cyan-300">
                          3D Cast &amp; Stage Rig
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              handleUpdateShotCast(idx, {
                                ...shotCast,
                                mode: shotCast.mode === 'dual_dialogue' ? 'solo' : 'dual_dialogue',
                                secondaryCharacterId:
                                  shotCast.secondaryCharacterId ||
                                  characters[1]?.id ||
                                  DEFAULT_SECONDARY_CHARACTER_ID,
                                activeSpeaker: shotCast.activeSpeaker || 'left',
                              })
                            }
                            className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[8.5px] font-bold ${
                              shotCast.mode === 'dual_dialogue'
                                ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                                : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                            }`}
                          >
                            <Users className="h-2.5 w-2.5" />
                            <span>{shotCast.mode === 'dual_dialogue' ? 'Dual ON' : 'Solo'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setStudioTargetShotIdx(idx);
                              setCharacterStudioOpen(true);
                            }}
                            title="Customize 3D character DNA"
                            className="rounded border border-cyan-500/40 bg-zinc-950 px-1.5 py-0.5 text-[8.5px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                          >
                            Edit
                          </button>
                        </div>
                      </div>

                      {/* Character Cast Selectors */}
                      <div className="space-y-1">
                        <select
                          value={shotCast.primaryCharacterId}
                          disabled={disabled}
                          aria-label={`Shot ${idx + 1} primary character`}
                          onChange={(e) =>
                            handleUpdateShotCast(idx, {
                              ...shotCast,
                              primaryCharacterId: e.target.value,
                            })
                          }
                          className="w-full rounded border border-zinc-700/80 bg-zinc-950 px-1.5 py-0.5 text-[9.5px] text-cyan-100 focus:border-cyan-400 focus:outline-none"
                        >
                          {characters.map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              {shotCast.mode === 'dual_dialogue' ? 'Left: ' : 'Actor: '}
                              {ch.name}
                            </option>
                          ))}
                        </select>

                        {shotCast.mode === 'dual_dialogue' && (
                          <>
                            <select
                              value={
                                shotCast.secondaryCharacterId ||
                                characters[1]?.id ||
                                DEFAULT_SECONDARY_CHARACTER_ID
                              }
                              disabled={disabled}
                              aria-label={`Shot ${idx + 1} right character`}
                              onChange={(e) =>
                                handleUpdateShotCast(idx, {
                                  ...shotCast,
                                  secondaryCharacterId: e.target.value,
                                })
                              }
                              className="w-full rounded border border-zinc-700/80 bg-zinc-950 px-1.5 py-0.5 text-[9.5px] text-amber-100 focus:border-amber-400 focus:outline-none"
                            >
                              {characters.map((ch) => (
                                <option key={ch.id} value={ch.id}>
                                  Right: {ch.name}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center gap-1">
                              <span className="text-[8.5px] text-zinc-400">Speaking:</span>
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() =>
                                  handleUpdateShotCast(idx, {
                                    ...shotCast,
                                    activeSpeaker: 'left',
                                  })
                                }
                                className={`flex-1 rounded border py-0.5 text-[8.5px] font-bold ${
                                  (shotCast.activeSpeaker || 'left') === 'left'
                                    ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100'
                                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                                }`}
                              >
                                Left
                              </button>
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() =>
                                  handleUpdateShotCast(idx, {
                                    ...shotCast,
                                    activeSpeaker: 'right',
                                  })
                                }
                                className={`flex-1 rounded border py-0.5 text-[8.5px] font-bold ${
                                  shotCast.activeSpeaker === 'right'
                                    ? 'border-amber-400/70 bg-amber-500/25 text-amber-100'
                                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                                }`}
                              >
                                Right
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1">
                        <select
                          value={avatarRig.gesture}
                          disabled={disabled}
                          aria-label={`Shot ${idx + 1} avatar gesture`}
                          onChange={(e) => {
                            onUpdateSceneAt(idx, {
                              avatarRig: {
                                ...avatarRig,
                                gesture: e.target.value as AvatarGestureId,
                              },
                            });
                            onJumpPreviewToShot?.(idx);
                          }}
                          className="rounded border border-zinc-700/80 bg-zinc-950 px-1 py-0.5 text-[9.5px] text-zinc-100 focus:border-cyan-400 focus:outline-none"
                        >
                          {AVATAR_GESTURE_OPTIONS.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.label}
                            </option>
                          ))}
                        </select>

                        <select
                          value={avatarRig.emotion}
                          disabled={disabled}
                          aria-label={`Shot ${idx + 1} avatar emotion`}
                          onChange={(e) => {
                            onUpdateSceneAt(idx, {
                              avatarRig: {
                                ...avatarRig,
                                emotion: e.target.value as AvatarEmotionId,
                              },
                            });
                            onJumpPreviewToShot?.(idx);
                          }}
                          className="rounded border border-zinc-700/80 bg-zinc-950 px-1 py-0.5 text-[9.5px] text-zinc-100 focus:border-cyan-400 focus:outline-none"
                        >
                          {AVATAR_EMOTION_OPTIONS.map((em) => (
                            <option key={em.id} value={em.id}>
                              {em.label}
                            </option>
                          ))}
                        </select>

                        <select
                          value={avatarRig.camera}
                          disabled={disabled}
                          aria-label={`Shot ${idx + 1} avatar camera`}
                          onChange={(e) => {
                            onUpdateSceneAt(idx, {
                              avatarRig: {
                                ...avatarRig,
                                camera: e.target.value as AvatarCameraPresetId,
                              },
                            });
                            onJumpPreviewToShot?.(idx);
                          }}
                          className="rounded border border-zinc-700/80 bg-zinc-950 px-1 py-0.5 text-[9.5px] text-zinc-100 focus:border-cyan-400 focus:outline-none"
                        >
                          {AVATAR_CAMERA_OPTIONS.map((cam) => (
                            <option key={cam.id} value={cam.id}>
                              {cam.label}
                            </option>
                          ))}
                        </select>

                        <select
                          value={avatarRig.backdrop}
                          disabled={disabled}
                          aria-label={`Shot ${idx + 1} avatar backdrop`}
                          onChange={(e) => {
                            onUpdateSceneAt(idx, {
                              avatarRig: {
                                ...avatarRig,
                                backdrop: e.target.value as AvatarBackdropId,
                              },
                            });
                            onJumpPreviewToShot?.(idx);
                          }}
                          className="rounded border border-zinc-700/80 bg-zinc-950 px-1 py-0.5 text-[9.5px] text-zinc-100 focus:border-cyan-400 focus:outline-none"
                        >
                          {AVATAR_BACKDROP_OPTIONS.filter((b) => b.id !== 'ai_backdrop_overlay').map(
                            (bd) => (
                              <option key={bd.id} value={bd.id}>
                                {bd.label}
                              </option>
                            ),
                          )}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Per-Shot 1-Tap 3D Human & Vector Fallback Controls (Zero External AI Image Calls) */}
                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleToggleDigitalHuman3d(idx)}
                    title={
                      sc.visualModeOverride === 'digital_human_3d'
                        ? 'Restore Auto 3D Mix for this shot'
                        : 'Switch this shot to Mode E: 3D Digital Human + Lip-Sync'
                    }
                    className={`inline-flex min-h-[28px] flex-1 items-center justify-center gap-1 rounded-lg border px-2 text-[9.5px] font-semibold transition-colors disabled:opacity-45 ${
                      sc.visualModeOverride === 'digital_human_3d'
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-cyan-500/45 hover:text-cyan-200'
                    }`}
                  >
                    <UserRound className="h-3 w-3" />
                    <span>{sc.visualModeOverride === 'digital_human_3d' ? '3D Human ✓' : '3D Human'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleToggleVectorFallback(idx)}
                    title={
                      isVectorForced
                        ? 'Restore Auto 3D Mix for this shot'
                        : 'Switch just this shot to crisp Mode A Vedic Vector'
                    }
                    className={`inline-flex min-h-[28px] items-center justify-center rounded-lg border px-2 text-[9.5px] font-semibold transition-colors disabled:opacity-45 ${
                      isVectorForced
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-amber-500/45 hover:text-amber-200'
                    }`}
                  >
                    {isVectorForced ? 'Vector ✓' : 'Vector'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Pre-Render Auto-Audit Gate (Broadcast Ready Badge) */}
      <div
        className={`space-y-2 rounded-2xl border p-3.5 ${
          auditReport.broadcastReady
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-amber-500/45 bg-amber-500/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {auditReport.broadcastReady ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            )}
            <span
              className={`text-xs font-bold ${
                auditReport.broadcastReady ? 'text-emerald-200' : 'text-amber-200'
              }`}
            >
              {auditReport.broadcastReady
                ? '✅ Broadcast Ready — Pure 3D Pre-Render Auto-Audit Passed'
                : `Pre-Render Audit: ${auditReport.issuesFixedCount} punctuation/sync repair ready`}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {!auditReport.broadcastReady && onApplyAuditRepair && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onApplyAuditRepair(auditReport.repairedStoryboard)}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-amber-400 px-2.5 text-[10.5px] font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
              >
                <Wand2 className="h-3 w-3" />
                <span>Auto-Repair Now</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAuditDetails((v) => !v)}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-950/60 px-2 text-[10.5px] font-medium text-zinc-300 hover:text-white"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>{showAuditDetails ? 'Hide Checks' : 'Details'}</span>
            </button>
          </div>
        </div>

        {showAuditDetails && (
          <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2">
            {auditReport.checks.map((chk) => (
              <div
                key={chk.id}
                className="flex items-start gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-1.5 text-[10.5px]"
              >
                {chk.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-200">{chk.label}</p>
                  <p className="text-zinc-400">{chk.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Character DNA & Style Studio Modal */}
      <CharacterDnaStudioModal
        open={characterStudioOpen}
        onClose={() => setCharacterStudioOpen(false)}
        initialCharacterId={
          studioTargetShotIdx !== null
            ? scenes[studioTargetShotIdx]?.cast?.primaryCharacterId
            : undefined
        }
        onSelectForCast={
          studioTargetShotIdx !== null
            ? (charId) => {
                const sc = scenes[studioTargetShotIdx];
                if (!sc) return;
                handleUpdateShotCast(studioTargetShotIdx, {
                  mode: sc.cast?.mode || 'solo',
                  primaryCharacterId: charId,
                  secondaryCharacterId: sc.cast?.secondaryCharacterId,
                  activeSpeaker: sc.cast?.activeSpeaker || 'left',
                });
              }
            : undefined
        }
      />
    </div>
  );
}
