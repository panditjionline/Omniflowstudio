import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileJson,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { withAlpha } from '../../services/blueprintCinematicFx';
import {
  ActiveUploadedStyleConfigSnapshot,
  ATMOSPHERE_OPTIONS,
  BrandCaptionPillStyle,
  BUILTIN_CINEMA_STYLES,
  CAMERA_MOTION_OPTIONS,
  CINEMA_STYLES_CHANGED_EVENT,
  CinemaAtmosphereType,
  CinemaCameraMotionType,
  CinemaCardThemeStyleId,
  CinemaVisualStylePreset,
  deleteCustomCinemaStyle,
  deriveHarmonicSecondaryBg,
  deriveMetallicHighlight,
  loadActiveUploadedStyleConfig,
  loadCustomCinemaStyles,
  OmniFlowSmartPresetFile,
  parseAndValidatePresetJson,
  parseCustomArtDirectionNote,
  sanitizeHexColor,
  saveCustomCinemaStyle,
  STYLE_JSON_UPLOADED_EVENT,
  StyleAnimationSceneDirectiveEntry,
} from '../../services/cinemaStyleStore';
import { drawBlueprint2dScene } from '../../services/blueprint2dSceneEngine';
import {
  BlueprintRenderMode,
  BlueprintShotSpec,
  CustomShotDirectiveLayout,
  CustomShotMotionDirection,
  RenderAspectRatio,
} from '../../services/mp4DirectorService';

const PRIMARY_BG_SWATCHES = [
  '#0F172A',
  '#090D16',
  '#110B1F',
  '#050C0A',
  '#14070B',
  '#0C071B',
  '#18181B',
] as const;

const ACCENT_GLOW_SWATCHES = [
  '#38BDF8',
  '#10B981',
  '#F59E0B',
  '#A78BFA',
  '#FB7185',
  '#14B8A6',
  '#F97316',
] as const;

const CAMERA_MOTION_TO_SHOT_MOVE: Record<Exclude<CinemaCameraMotionType, 'custom'>, string> = {
  slow_dolly: 'slow_dolly',
  parallax_glide: 'pan_up',
  kinetic_push: 'zoom_in',
  executive_pan: 'pan_right',
  zoom_out_reveal: 'zoom_out',
  static_crisp: 'static',
};

interface CinemaStyleBarProps {
  activeStyleId: string;
  isStyleLocked: boolean;
  onSelectStyle: (styleId: string) => void;
  onToggleLockStyle: () => void;
  onApplyPresetFile?: (preset: OmniFlowSmartPresetFile) => void;
  compact?: boolean;
  /** When true (Simple Mode), hides built-in presets to avoid duplicating the 7 Visual Theme Presets grid */
  customOnly?: boolean;
  /** Active JSON blueprint shots from the studio storyboard so the modal previews the real JSON live */
  activeBlueprintShots?: BlueprintShotSpec[];
  /** Current render aspect ratio for accurate live preview framing */
  aspectRatio?: RenderAspectRatio;
  /** Active studio brand name for preview header branding */
  brandName?: string;
  /** Optional Volumetric 3D-Look toggle state synced from Studio */
  renderMode?: BlueprintRenderMode;
}

export function CinemaStyleBar({
  activeStyleId,
  isStyleLocked,
  onSelectStyle,
  onToggleLockStyle,
  onApplyPresetFile,
  compact = false,
  customOnly = false,
  activeBlueprintShots = [],
  aspectRatio = '9:16',
  brandName = '',
  renderMode = '2d',
}: CinemaStyleBarProps) {
  const [customStyles, setCustomStyles] = useState<CinemaVisualStylePreset[]>(() =>
    loadCustomCinemaStyles(),
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [draftName, setDraftName] = useState('');
  const [draftPrimaryBg, setDraftPrimaryBg] = useState('#0F172A');
  const [draftPrimaryBgText, setDraftPrimaryBgText] = useState('#0F172A');
  const [draftAccentGlow, setDraftAccentGlow] = useState('#38BDF8');
  const [draftAccentGlowText, setDraftAccentGlowText] = useState('#38BDF8');
  const [draftAtmosphere, setDraftAtmosphere] =
    useState<CinemaAtmosphereType>('clean_3d_rim');
  const [draftCamera, setDraftCamera] = useState<CinemaCameraMotionType>('slow_dolly');
  const [draftNote, setDraftNote] = useState('');
  const [draftCardThemeStyle, setDraftCardThemeStyle] = useState<
    CinemaCardThemeStyleId | undefined
  >(undefined);
  const [draftCaptionPillStyle, setDraftCaptionPillStyle] = useState<
    BrandCaptionPillStyle | undefined
  >(undefined);
  const [draftGlowIntensity, setDraftGlowIntensity] = useState<number | undefined>(undefined);
  const [draftDefaultLayout, setDraftDefaultLayout] = useState<
    CustomShotDirectiveLayout | undefined
  >(undefined);
  const [draftDefaultMotionDirection, setDraftDefaultMotionDirection] = useState<
    CustomShotMotionDirection | undefined
  >(undefined);
  const [draftSceneDirectives, setDraftSceneDirectives] = useState<
    StyleAnimationSceneDirectiveEntry[]
  >([]);
  const [draftJsonSourceTag, setDraftJsonSourceTag] = useState<
    'uploaded_json' | 'manual_custom' | undefined
  >(undefined);
  const [modalJsonNotice, setModalJsonNotice] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [uploadedPreviewShots, setUploadedPreviewShots] = useState<BlueprintShotSpec[] | null>(
    null,
  );
  const [previewShotIndex, setPreviewShotIndex] = useState(0);
  const [userOverrodeCamera, setUserOverrodeCamera] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalJsonInputRef = useRef<HTMLInputElement | null>(null);

  const hydrateDraftFromStyle = useCallback(
    (style: CinemaVisualStylePreset, snap?: ActiveUploadedStyleConfigSnapshot | null) => {
      const cleanPrimary = sanitizeHexColor(style.primaryBg, '#0F172A');
      const cleanAccent = sanitizeHexColor(style.accentGlow, '#38BDF8');
      setEditingId(style.isBuiltIn ? undefined : style.id);
      setDraftName(style.name);
      setDraftPrimaryBg(cleanPrimary);
      setDraftPrimaryBgText(cleanPrimary);
      setDraftAccentGlow(cleanAccent);
      setDraftAccentGlowText(cleanAccent);
      setDraftAtmosphere(style.atmosphere);
      setDraftCamera(style.cameraMotion);
      setDraftNote(style.artDirectionNote || '');
      setDraftCardThemeStyle(style.cardThemeStyle);
      setDraftCaptionPillStyle(style.captionPillStyle || snap?.captionPillStyle);
      setDraftGlowIntensity(style.glowIntensity ?? snap?.glowIntensity);
      setDraftDefaultLayout(style.defaultLayout || snap?.animation?.defaultLayout);
      setDraftDefaultMotionDirection(
        style.defaultMotionDirection || snap?.animation?.defaultMotionDirection,
      );
      setDraftSceneDirectives(
        style.sceneDirectives && style.sceneDirectives.length > 0
          ? style.sceneDirectives
          : snap?.animation?.sceneDirectives || [],
      );
      setDraftJsonSourceTag(style.jsonSourceTag);
    },
    [],
  );

  const resetDraftToBlank = useCallback(() => {
    setEditingId(undefined);
    setDraftName('');
    setDraftPrimaryBg('#0F172A');
    setDraftPrimaryBgText('#0F172A');
    setDraftAccentGlow('#38BDF8');
    setDraftAccentGlowText('#38BDF8');
    setDraftAtmosphere('clean_3d_rim');
    setDraftCamera('slow_dolly');
    setDraftNote('');
    setDraftCardThemeStyle(undefined);
    setDraftCaptionPillStyle(undefined);
    setDraftGlowIntensity(undefined);
    setDraftDefaultLayout(undefined);
    setDraftDefaultMotionDirection(undefined);
    setDraftSceneDirectives([]);
    setDraftJsonSourceTag('manual_custom');
    setUploadedPreviewShots(null);
    setPreviewShotIndex(0);
    setUserOverrodeCamera(false);
    setModalJsonNotice(null);
  }, []);

  useEffect(() => {
    const syncStyles = () => setCustomStyles(loadCustomCinemaStyles());
    const onJsonUploaded = (ev: Event) => {
      setCustomStyles(loadCustomCinemaStyles());
      const customEv = ev as CustomEvent<{
        style?: CinemaVisualStylePreset;
        snapshot?: ActiveUploadedStyleConfigSnapshot;
      }>;
      if (customEv.detail?.style) {
        hydrateDraftFromStyle(customEv.detail.style, customEv.detail.snapshot);
      }
    };
    window.addEventListener(CINEMA_STYLES_CHANGED_EVENT, syncStyles);
    window.addEventListener(STYLE_JSON_UPLOADED_EVENT, onJsonUploaded);
    return () => {
      window.removeEventListener(CINEMA_STYLES_CHANGED_EVENT, syncStyles);
      window.removeEventListener(STYLE_JSON_UPLOADED_EVENT, onJsonUploaded);
    };
  }, [hydrateDraftFromStyle]);

  const allStyles = useMemo(
    () => [...BUILTIN_CINEMA_STYLES, ...customStyles],
    [customStyles],
  );

  const visibleStyles = useMemo(
    () => (customOnly ? customStyles : allStyles),
    [customOnly, customStyles, allStyles],
  );

  const activeStyle = useMemo(
    () => allStyles.find((s) => s.id === activeStyleId) || BUILTIN_CINEMA_STYLES[0],
    [allStyles, activeStyleId],
  );

  const parsedDraftBehavior = useMemo(
    () => parseCustomArtDirectionNote(draftNote, draftAtmosphere, draftCamera),
    [draftNote, draftAtmosphere, draftCamera],
  );

  const effectiveCardThemeForDraft: CinemaCardThemeStyleId =
    parsedDraftBehavior.hasExplicitCues
      ? parsedDraftBehavior.cardThemeStyle
      : draftCardThemeStyle || parsedDraftBehavior.cardThemeStyle;

  const applyPrimaryColor = (raw: string) => {
    const clean = sanitizeHexColor(raw, draftPrimaryBg);
    setDraftPrimaryBg(clean);
    setDraftPrimaryBgText(clean);
  };

  const handlePrimaryHexTextChange = (raw: string) => {
    setDraftPrimaryBgText(raw);
    const parsed = sanitizeHexColor(raw, '');
    if (parsed) {
      setDraftPrimaryBg(parsed);
    }
  };

  const handlePrimaryHexTextBlur = () => {
    const clean = sanitizeHexColor(draftPrimaryBgText, draftPrimaryBg);
    setDraftPrimaryBg(clean);
    setDraftPrimaryBgText(clean);
  };

  const applyAccentColor = (raw: string) => {
    const clean = sanitizeHexColor(raw, draftAccentGlow);
    setDraftAccentGlow(clean);
    setDraftAccentGlowText(clean);
  };

  const handleAccentHexTextChange = (raw: string) => {
    setDraftAccentGlowText(raw);
    const parsed = sanitizeHexColor(raw, '');
    if (parsed) {
      setDraftAccentGlow(parsed);
    }
  };

  const handleAccentHexTextBlur = () => {
    const clean = sanitizeHexColor(draftAccentGlowText, draftAccentGlow);
    setDraftAccentGlow(clean);
    setDraftAccentGlowText(clean);
  };

  const handleModalUploadJsonFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validated = parseAndValidatePresetJson(text);
      if (!validated.ok) {
        setModalJsonNotice({ kind: 'error', message: validated.error });
        return;
      }
      if (onApplyPresetFile) {
        onApplyPresetFile(validated.preset);
        const snap = loadActiveUploadedStyleConfig();
        const latest = loadCustomCinemaStyles().find((s) => s.id === snap?.customStyleId);
        if (latest) {
          hydrateDraftFromStyle(latest, snap);
        }
      } else {
        const cleanPrimary = sanitizeHexColor(validated.preset.style.primaryBg, '#0F172A');
        const cleanAccent = sanitizeHexColor(validated.preset.style.accentGlow, '#38BDF8');
        setDraftName(validated.preset.style.name || validated.preset.presetName);
        setDraftPrimaryBg(cleanPrimary);
        setDraftPrimaryBgText(cleanPrimary);
        setDraftAccentGlow(cleanAccent);
        setDraftAccentGlowText(cleanAccent);
        setDraftAtmosphere(validated.preset.style.atmosphere);
        setDraftCamera(validated.preset.style.cameraMotion || 'slow_dolly');
        setDraftNote(validated.preset.style.artDirectionNote || '');
        setDraftCardThemeStyle(validated.preset.style.cardThemeStyle);
        setDraftCaptionPillStyle(validated.preset.captionStyle?.pillStyle);
        setDraftGlowIntensity(validated.preset.lighting?.glowIntensity);
        setDraftDefaultLayout(validated.preset.animation?.defaultLayout);
        setDraftDefaultMotionDirection(validated.preset.animation?.defaultMotionDirection);
        setDraftSceneDirectives(validated.preset.animation?.sceneDirectives || []);
        setDraftJsonSourceTag('uploaded_json');
      }
      const nextShots =
        Array.isArray(validated.preset.shots) && validated.preset.shots.length > 0
          ? validated.preset.shots
          : null;
      setUploadedPreviewShots(nextShots);
      setPreviewShotIndex(0);
      setUserOverrodeCamera(false);
      const shotCount = validated.preset.shots?.length || 0;
      setModalJsonNotice({
        kind: 'success',
        message:
          shotCount > 0
            ? `Loaded Master Blueprint "${validated.preset.style.name}" (${shotCount} shot${shotCount > 1 ? 's' : ''}) — storyboard, 2D scenes & style hydrated.`
            : `Loaded "${validated.preset.style.name}" from JSON — all fields hydrated & applied.`,
      });
    } catch {
      setModalJsonNotice({
        kind: 'error',
        message: 'Could not read that JSON file. Please pick a valid .json config file.',
      });
    }
  };

  const livePreviewShots = useMemo<BlueprintShotSpec[]>(
    () =>
      uploadedPreviewShots && uploadedPreviewShots.length > 0
        ? uploadedPreviewShots
        : activeBlueprintShots,
    [uploadedPreviewShots, activeBlueprintShots],
  );

  const safePreviewShotIndex =
    livePreviewShots.length > 0
      ? Math.max(0, Math.min(previewShotIndex, livePreviewShots.length - 1))
      : 0;

  const activePreviewShot: BlueprintShotSpec | null =
    livePreviewShots.length > 0 ? livePreviewShots[safePreviewShotIndex] || null : null;

  // Live animated real-time Blueprint 2D/2.5D Canvas preview inside the Edit Custom Visual Style modal.
  // Renders the user's active/uploaded JSON blueprint shot via drawBlueprint2dScene when available,
  // and falls back to a clean branded studio gradient + ambient particle preview ONLY when shots is empty.
  useEffect(() => {
    if (!modalOpen) return;
    let raf = 0;
    const secondaryBg = deriveHarmonicSecondaryBg(draftPrimaryBg);
    const metallicAccent = deriveMetallicHighlight(draftAccentGlow);
    const start = performance.now();

    const tick = (now: number) => {
      const canvas = previewCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const width = canvas.width;
          const height = canvas.height;
          const elapsedSec = (now - start) / 1000;

          if (activePreviewShot) {
            const loopSec = Math.max(3.6, Math.min(8, Number(activePreviewShot.durationSec) || 5.2));
            const localSec = elapsedSec % loopSec;
            const sceneProgress = localSec / loopSec;
            const pulse = 0.22 + 0.14 * Math.sin(elapsedSec * 3.1);
            const blinkCycle = elapsedSec % 3.8;
            const blinkAmount = blinkCycle > 3.66 ? Math.sin(((blinkCycle - 3.66) / 0.14) * Math.PI) : 0;

            const effectiveShot: BlueprintShotSpec =
              userOverrodeCamera && draftCamera !== 'custom'
                ? {
                    ...activePreviewShot,
                    cameraMove: CAMERA_MOTION_TO_SHOT_MOVE[draftCamera],
                  }
                : activePreviewShot;

            ctx.save();
            ctx.clearRect(0, 0, width, height);
            try {
              drawBlueprint2dScene({
                ctx,
                width,
                height,
                shot: effectiveShot,
                driverState: {
                  mouthOpenness: 0.18 + 0.18 * Math.max(0, Math.sin(elapsedSec * 7.2)),
                  blinkAmount,
                  headTiltRad: Math.sin(elapsedSec * 1.4) * 0.03,
                  energyPulse: pulse,
                  gestureBoost: 0.18 + 0.12 * Math.sin(elapsedSec * 2.2),
                  impactBoost: 0.08,
                  customOverlayDraws: [],
                },
                globalSec: elapsedSec,
                localSec,
                sceneProgress,
                primaryBg: draftPrimaryBg,
                secondaryBg,
                accentColor: draftAccentGlow,
                metallicAccent,
                glowIntensity: draftGlowIntensity ?? 0.88,
                brandName: brandName || draftName.trim(),
                renderMode,
              });
            } catch {
              // Safe fallback fill if a malformed custom shape throws during live editing
              const fallbackGrad = ctx.createLinearGradient(0, 0, width, height);
              fallbackGrad.addColorStop(0, draftPrimaryBg);
              fallbackGrad.addColorStop(1, secondaryBg);
              ctx.fillStyle = fallbackGrad;
              ctx.fillRect(0, 0, width, height);
            }
            ctx.restore();
          } else {
            // Clean branded gradient + ambient atmosphere/camera preview (no hardcoded comparison mockup text)
            const t = (elapsedSec / 6) % 1;
            const camZoom =
              draftCamera === 'slow_dolly'
                ? 1 + t * 0.05
                : draftCamera === 'kinetic_push'
                  ? 1 + Math.sin(t * Math.PI) * 0.07
                  : draftCamera === 'zoom_out_reveal'
                    ? 1.07 - t * 0.06
                    : 1;
            const camPanX =
              draftCamera === 'executive_pan' ? Math.sin(elapsedSec * 0.9) * width * 0.035 : 0;
            const camPanY =
              draftCamera === 'parallax_glide' ? Math.sin(elapsedSec * 0.85) * height * 0.03 : 0;

            ctx.save();
            ctx.clearRect(0, 0, width, height);
            ctx.translate(width / 2 + camPanX, height / 2 + camPanY);
            ctx.scale(camZoom, camZoom);
            ctx.translate(-width / 2, -height / 2);

            const bgGrad = ctx.createLinearGradient(0, 0, width, height);
            bgGrad.addColorStop(0, draftPrimaryBg);
            bgGrad.addColorStop(0.55, secondaryBg);
            bgGrad.addColorStop(1, '#05070D');
            ctx.fillStyle = bgGrad;
            ctx.fillRect(-20, -20, width + 40, height + 40);

            const orb = ctx.createRadialGradient(
              width * (0.5 + Math.sin(elapsedSec * 0.5) * 0.08),
              height * 0.42,
              4,
              width * 0.5,
              height * 0.42,
              Math.max(width, height) * 0.52,
            );
            orb.addColorStop(0, withAlpha(draftAccentGlow, 0.333));
            orb.addColorStop(0.55, withAlpha(draftAccentGlow, 0.094));
            orb.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = orb;
            ctx.fillRect(0, 0, width, height);

            if (draftAtmosphere !== 'minimal_clean') {
              const count = draftAtmosphere === 'neon_sparks' ? 22 : 16;
              for (let i = 0; i < count; i++) {
                const seed = i * 19.37;
                const px = ((seed * 37.1 + elapsedSec * (14 + (i % 5) * 5)) % (width + 24)) - 12;
                const py =
                  height - (((seed * 53.7 + elapsedSec * (18 + (i % 4) * 7)) % (height + 24)) - 12);
                const r = draftAtmosphere === 'golden_stardust' ? 1.8 + (i % 3) * 0.9 : 1.4 + (i % 2) * 0.8;
                ctx.fillStyle = i % 3 === 0 ? metallicAccent : draftAccentGlow;
                ctx.globalAlpha = 0.22 + 0.35 * (0.5 + 0.5 * Math.sin(elapsedSec * 2 + seed));
                ctx.beginPath();
                ctx.arc(px, py, r, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.globalAlpha = 1;
            }
            ctx.restore();

            // Quiet centered brand/style title badge
            const displayTitle = draftName.trim() || brandName.trim() || 'Custom Visual Style';
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.font = `700 ${Math.round(Math.min(width, height) * 0.095)}px Inter, system-ui, sans-serif`;
            ctx.fillText(displayTitle.slice(0, 32), width / 2, height * 0.48);
            ctx.fillStyle = metallicAccent;
            ctx.font = `600 ${Math.round(Math.min(width, height) * 0.052)}px Inter, system-ui, sans-serif`;
            ctx.fillText(
              `${draftPrimaryBg.toUpperCase()}  ·  ${draftAccentGlow.toUpperCase()}`,
              width / 2,
              height * 0.60,
            );
            ctx.restore();
          }
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [
    modalOpen,
    activePreviewShot,
    draftName,
    draftPrimaryBg,
    draftAccentGlow,
    draftAtmosphere,
    draftCamera,
    draftGlowIntensity,
    userOverrodeCamera,
    brandName,
    renderMode,
  ]);

  const openCreateModal = () => {
    setModalJsonNotice(null);
    setUploadedPreviewShots(null);
    setPreviewShotIndex(0);
    setUserOverrodeCamera(false);
    // If an uploaded JSON custom style is active (or was most recently uploaded), hydrate all modal fields
    // directly from that JSON so the user never sees stale sample defaults overwrite their JSON config.
    const latestSnap = loadActiveUploadedStyleConfig();
    if (!activeStyle.isBuiltIn && activeStyle.jsonSourceTag === 'uploaded_json') {
      hydrateDraftFromStyle(
        activeStyle,
        latestSnap?.customStyleId === activeStyle.id ? latestSnap : null,
      );
      setModalOpen(true);
      return;
    }
    resetDraftToBlank();
    setModalOpen(true);
  };

  const openEditModal = (style: CinemaVisualStylePreset) => {
    setModalJsonNotice(null);
    setUploadedPreviewShots(null);
    setPreviewShotIndex(0);
    setUserOverrodeCamera(false);
    const latestSnap = loadActiveUploadedStyleConfig();
    hydrateDraftFromStyle(
      style,
      latestSnap?.customStyleId === style.id ? latestSnap : null,
    );
    setModalOpen(true);
  };

  const handleSaveCustomStyle = () => {
    const finalPrimaryBg = sanitizeHexColor(draftPrimaryBgText, draftPrimaryBg);
    const finalAccentGlow = sanitizeHexColor(draftAccentGlowText, draftAccentGlow);
    const cleanNote = draftNote.trim();
    const parsedForSave = parseCustomArtDirectionNote(cleanNote, draftAtmosphere, draftCamera);
    const saved = saveCustomCinemaStyle({
      id: editingId,
      name: draftName.trim() || 'Custom Visual Style',
      cardThemeStyle: parsedForSave.hasExplicitCues
        ? parsedForSave.cardThemeStyle
        : draftCardThemeStyle || parsedForSave.cardThemeStyle,
      primaryBg: finalPrimaryBg,
      accentGlow: finalAccentGlow,
      atmosphere: draftAtmosphere,
      cameraMotion: draftCamera,
      artDirectionNote: cleanNote,
      jsonSourceTag: draftJsonSourceTag || 'manual_custom',
      captionPillStyle: parsedForSave.captionPillStyle || draftCaptionPillStyle,
      glowIntensity: draftGlowIntensity,
      defaultLayout: draftDefaultLayout,
      defaultMotionDirection: draftDefaultMotionDirection,
      sceneDirectives: draftSceneDirectives,
    });
    setCustomStyles(loadCustomCinemaStyles());
    onSelectStyle(saved.id);
    setModalOpen(false);
  };

  const handleDeleteCustomStyle = (styleId: string) => {
    deleteCustomCinemaStyle(styleId);
    setCustomStyles(loadCustomCinemaStyles());
    if (activeStyleId === styleId) {
      onSelectStyle('auto_match');
    }
    if (editingId === styleId) {
      setModalOpen(false);
    }
  };

  const activeCustomParsed = useMemo(() => {
    if (activeStyle.isBuiltIn) return null;
    return parseCustomArtDirectionNote(
      activeStyle.artDirectionNote,
      activeStyle.atmosphere,
      activeStyle.cameraMotion,
    );
  }, [activeStyle]);

  const activeAtmosphereLabel = useMemo(
    () =>
      activeStyle.atmosphere === 'custom'
        ? 'Custom (From JSON)'
        : ATMOSPHERE_OPTIONS.find((opt) => opt.id === activeStyle.atmosphere)?.label ||
          activeStyle.atmosphere,
    [activeStyle.atmosphere],
  );

  const activeCameraLabel = useMemo(
    () =>
      activeStyle.cameraMotion === 'custom'
        ? 'Custom (From JSON)'
        : CAMERA_MOTION_OPTIONS.find((opt) => opt.id === activeStyle.cameraMotion)?.label ||
          activeStyle.cameraMotion,
    [activeStyle.cameraMotion],
  );

  const hasHydratedJsonRules = Boolean(
    draftJsonSourceTag === 'uploaded_json' ||
      Boolean(activePreviewShot) ||
      (draftDefaultLayout && draftDefaultLayout !== 'auto') ||
      (draftDefaultMotionDirection && draftDefaultMotionDirection !== 'auto') ||
      draftSceneDirectives.length > 0 ||
      draftCaptionPillStyle,
  );

  const activeShotBgLabel = useMemo(() => {
    if (!activePreviewShot) return null;
    if (activePreviewShot.background) return activePreviewShot.background;
    if (
      (activePreviewShot.backgroundShapes && activePreviewShot.backgroundShapes.length > 0) ||
      (activePreviewShot.layers && activePreviewShot.layers.length > 0)
    ) {
      return 'blank_canvas';
    }
    return 'minimal_studio';
  }, [activePreviewShot]);

  const previewCanvasDims = useMemo(() => {
    if (!activePreviewShot || aspectRatio === '16:9') {
      return {
        width: 480,
        height: 270,
        className: 'h-[176px] w-full max-w-[314px] rounded-md object-contain',
      };
    }
    if (aspectRatio === '4:5') {
      return {
        width: 320,
        height: 400,
        className: 'h-[210px] w-[168px] rounded-md shadow-lg ring-1 ring-white/10',
      };
    }
    if (aspectRatio === '1:1') {
      return {
        width: 360,
        height: 360,
        className: 'h-[200px] w-[200px] rounded-md shadow-lg ring-1 ring-white/10',
      };
    }
    return {
      width: 270,
      height: 480,
      className: 'h-[220px] w-[124px] rounded-md shadow-lg ring-1 ring-white/10',
    };
  }, [activePreviewShot, aspectRatio]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-zinc-100">
            {customOnly ? 'Saved Custom Styles & Lock' : 'Visual Style'}
          </div>
          {!compact && !customOnly && (
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Switch anytime — instantly re-themes every shot without regenerating your voice.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleLockStyle}
          className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
            isStyleLocked
              ? 'border-amber-400/60 bg-amber-500/15 text-amber-100'
              : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white'
          }`}
          title={
            isStyleLocked
              ? 'Style is locked across all future videos — click to unlock'
              : 'Lock this visual style for all future videos'
          }
        >
          {isStyleLocked ? (
            <>
              <Lock className="h-3.5 w-3.5 text-amber-300" />
              <span>Style Locked</span>
            </>
          ) : (
            <>
              <LockOpen className="h-3.5 w-3.5 text-zinc-400" />
              <span>Lock Style</span>
            </>
          )}
        </button>
      </div>

      {/* Horizontal / Wrapping Interactive Style Button Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {visibleStyles.map((style) => {
          const isActive = activeStyle.id === style.id;
          return (
            <div key={style.id} className="inline-flex items-center">
              <button
                type="button"
                onClick={() => onSelectStyle(style.id)}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-all ${
                  isActive
                    ? 'border-emerald-400/70 bg-emerald-500/15 text-white shadow-sm'
                    : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700 hover:text-white'
                } ${!style.isBuiltIn ? 'rounded-r-none border-r-0' : ''}`}
              >
                {style.isBuiltIn ? (
                  <span aria-hidden="true">{style.emoji}</span>
                ) : (
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                    style={{
                      background: `linear-gradient(135deg, ${style.primaryBg} 35%, ${style.accentGlow} 100%)`,
                    }}
                  />
                )}
                <span>{style.shortLabel}</span>
                {style.jsonSourceTag === 'uploaded_json' && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-200">
                    JSON
                  </span>
                )}
                {isActive && <Check className="h-3.5 w-3.5 text-emerald-300" />}
              </button>
              {!style.isBuiltIn && (
                <button
                  type="button"
                  onClick={() => openEditModal(style)}
                  title={`Edit "${style.name}"`}
                  className={`inline-flex min-h-[38px] items-center justify-center rounded-r-xl border px-2 text-zinc-400 transition-colors hover:text-white ${
                    isActive
                      ? 'border-emerald-400/70 bg-emerald-500/15'
                      : 'border-zinc-800 bg-zinc-900/90 hover:border-zinc-700'
                  }`}
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-dashed border-amber-400/55 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200 whitespace-nowrap transition-colors hover:border-amber-300 hover:bg-amber-500/20"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>
            {!activeStyle.isBuiltIn && activeStyle.jsonSourceTag === 'uploaded_json'
              ? 'Inspect / Edit JSON Style'
              : 'Create Custom Visual Style'}
          </span>
        </button>
      </div>

      {/* Quiet summary of the active style (shows colors, atmosphere, camera & parsed 2D behavior when custom) */}
      {(!customOnly || !activeStyle.isBuiltIn) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
          <span className="font-medium text-zinc-200">{activeStyle.name}</span>
          <span aria-hidden="true">·</span>
          {activeCustomParsed ? (
            <span className="text-emerald-300/90">
              {activeStyle.primaryBg} / {activeStyle.accentGlow} · {activeAtmosphereLabel} ·{' '}
              {activeCameraLabel}
              {activeStyle.defaultLayout && activeStyle.defaultLayout !== 'auto'
                ? ` · Layout: ${activeStyle.defaultLayout}`
                : activeCustomParsed.hasExplicitCues
                  ? ` · ${activeCustomParsed.summary.layoutLabel}`
                  : ''}
              {activeStyle.sceneDirectives && activeStyle.sceneDirectives.length > 0
                ? ` · ${activeStyle.sceneDirectives.length} JSON scene rule${activeStyle.sceneDirectives.length > 1 ? 's' : ''}`
                : ''}
            </span>
          ) : (
            <span className="truncate">{activeStyle.artDirectionNote}</span>
          )}
        </div>
      )}

      {/* + Create / Edit Custom Style Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Edit Custom Visual Style' : 'Create Custom Visual Style'}
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl">
            <input
              ref={modalJsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleModalUploadJsonFile(e)}
              className="hidden"
            />
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-white">
                    {editingId ? 'Edit Custom Visual Style' : 'Create Custom Visual Style'}
                  </h3>
                  {draftJsonSourceTag === 'uploaded_json' && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      <FileJson className="h-3 w-3" />
                      <span>Hydrated from JSON</span>
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Edit fields directly or upload/re-upload your Style JSON to replace everything cleanly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick JSON Upload / Start Blank Toolbar inside Modal */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => modalJsonInputRef.current?.click()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/12 px-3 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/20"
              >
                <Upload className="h-3.5 w-3.5 text-amber-300" />
                <span>Upload Blueprint / Style JSON</span>
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetDraftToBlank}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-[11px] font-medium text-zinc-300 hover:border-zinc-600 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Start Blank Style</span>
                </button>
              )}
            </div>

            {modalJsonNotice && (
              <div
                className={`mt-2.5 rounded-xl border px-3 py-2 text-xs ${
                  modalJsonNotice.kind === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-100'
                }`}
              >
                {modalJsonNotice.message}
              </div>
            )}

            {/* Live Real-Time Blueprint / Style Preview Canvas */}
            <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/70 px-3 py-1.5 text-[11px]">
                <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  {activePreviewShot
                    ? `Live JSON Preview · Shot ${safePreviewShotIndex + 1} of ${livePreviewShots.length}`
                    : 'Live Style Preview'}
                </span>
                {livePreviewShots.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewShotIndex(
                          (safePreviewShotIndex - 1 + livePreviewShots.length) %
                            livePreviewShots.length,
                        )
                      }
                      aria-label="Previous preview shot"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewShotIndex((safePreviewShotIndex + 1) % livePreviewShots.length)
                      }
                      aria-label="Next preview shot"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-center bg-black py-2">
                <canvas
                  ref={previewCanvasRef}
                  width={previewCanvasDims.width}
                  height={previewCanvasDims.height}
                  className={previewCanvasDims.className}
                />
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-200">Style Name</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Enter a name for your custom style"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {/* Editable Color Pickers + Direct Hex Inputs + Quick Swatches */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-200">
                    Primary Background Color
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 focus-within:border-emerald-500">
                    <input
                      type="color"
                      aria-label="Primary Background Color Picker"
                      value={draftPrimaryBg}
                      onChange={(e) => applyPrimaryColor(e.target.value)}
                      onInput={(e) => applyPrimaryColor((e.target as HTMLInputElement).value)}
                      className="h-8 w-10 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      aria-label="Primary Background Hex Color"
                      value={draftPrimaryBgText}
                      onChange={(e) => handlePrimaryHexTextChange(e.target.value)}
                      onBlur={handlePrimaryHexTextBlur}
                      maxLength={7}
                      spellCheck={false}
                      placeholder="#0F172A"
                      className="min-w-0 flex-1 bg-transparent font-mono text-xs text-zinc-100 uppercase placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {PRIMARY_BG_SWATCHES.map((hex) => {
                      const active = draftPrimaryBg.toUpperCase() === hex.toUpperCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => applyPrimaryColor(hex)}
                          title={`Set Primary Background to ${hex}`}
                          aria-label={`Primary background swatch ${hex}`}
                          className={`h-5 w-5 rounded-md border transition-transform ${
                            active
                              ? 'scale-110 border-emerald-400 ring-1 ring-emerald-400'
                              : 'border-zinc-600 hover:scale-105 hover:border-zinc-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-200">
                    Accent Glow Color
                  </label>
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 focus-within:border-emerald-500">
                    <input
                      type="color"
                      aria-label="Accent Glow Color Picker"
                      value={draftAccentGlow}
                      onChange={(e) => applyAccentColor(e.target.value)}
                      onInput={(e) => applyAccentColor((e.target as HTMLInputElement).value)}
                      className="h-8 w-10 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      aria-label="Accent Glow Hex Color"
                      value={draftAccentGlowText}
                      onChange={(e) => handleAccentHexTextChange(e.target.value)}
                      onBlur={handleAccentHexTextBlur}
                      maxLength={7}
                      spellCheck={false}
                      placeholder="#38BDF8"
                      className="min-w-0 flex-1 bg-transparent font-mono text-xs text-zinc-100 uppercase placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {ACCENT_GLOW_SWATCHES.map((hex) => {
                      const active = draftAccentGlow.toUpperCase() === hex.toUpperCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => applyAccentColor(hex)}
                          title={`Set Accent Glow to ${hex}`}
                          aria-label={`Accent glow swatch ${hex}`}
                          className={`h-5 w-5 rounded-md border transition-transform ${
                            active
                              ? 'scale-110 border-emerald-400 ring-1 ring-emerald-400'
                              : 'border-zinc-600 hover:scale-105 hover:border-zinc-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Interactive Atmosphere / Particle Type Selector (6 Built-In + Custom From JSON) */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-zinc-200">
                    Atmosphere / Particle Type
                  </label>
                  <span className="text-[10px] font-medium text-emerald-300">
                    {draftAtmosphere === 'custom'
                      ? 'Custom (From JSON)'
                      : ATMOSPHERE_OPTIONS.find((o) => o.id === draftAtmosphere)?.label ||
                        draftAtmosphere}
                  </span>
                </div>
                {(draftAtmosphere === 'custom' ||
                  draftJsonSourceTag === 'uploaded_json' ||
                  Boolean(activePreviewShot)) && (
                  <button
                    type="button"
                    onClick={() => setDraftAtmosphere('custom')}
                    aria-pressed={draftAtmosphere === 'custom'}
                    className={`mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all ${
                      draftAtmosphere === 'custom'
                        ? 'border-amber-400/80 bg-amber-500/15 text-white'
                        : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-amber-400/40 hover:text-white'
                    }`}
                  >
                    <span className="flex flex-col">
                      <span className="text-xs font-semibold">Custom (From JSON)</span>
                      <span className="text-[10px] text-zinc-400">
                        {activePreviewShot?.ambientEffect
                          ? `Per-shot JSON effect: ${activePreviewShot.ambientEffect}`
                          : activePreviewShot?.lightingMood
                            ? `Per-shot JSON mood: ${activePreviewShot.lightingMood}`
                            : 'Driven directly by your blueprint JSON layers & effects'}
                      </span>
                    </span>
                    {draftAtmosphere === 'custom' && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    )}
                  </button>
                )}
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {ATMOSPHERE_OPTIONS.map((opt) => {
                    const selected = draftAtmosphere === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftAtmosphere(opt.id)}
                        aria-pressed={selected}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all ${
                          selected
                            ? 'border-emerald-400/80 bg-emerald-500/15 text-white'
                            : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700 hover:text-white'
                        }`}
                      >
                        <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold">
                          <span className="truncate">{opt.label}</span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                        </span>
                        <span className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Camera Motion Selector (6 Built-In + Custom From JSON) */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-zinc-200">Camera Motion</label>
                  <span className="text-[10px] font-medium text-sky-300">
                    {draftCamera === 'custom'
                      ? 'Custom (From JSON)'
                      : CAMERA_MOTION_OPTIONS.find((o) => o.id === draftCamera)?.label ||
                        draftCamera}
                  </span>
                </div>
                {(draftCamera === 'custom' ||
                  draftJsonSourceTag === 'uploaded_json' ||
                  Boolean(activePreviewShot)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftCamera('custom');
                      setUserOverrodeCamera(false);
                    }}
                    aria-pressed={draftCamera === 'custom'}
                    className={`mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all ${
                      draftCamera === 'custom'
                        ? 'border-amber-400/80 bg-amber-500/15 text-white'
                        : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-amber-400/40 hover:text-white'
                    }`}
                  >
                    <span className="flex flex-col">
                      <span className="text-xs font-semibold">Custom (From JSON)</span>
                      <span className="text-[10px] text-zinc-400">
                        {activePreviewShot?.cameraMove
                          ? `Per-shot JSON camera: ${activePreviewShot.cameraMove}`
                          : 'Preserves per-shot cameraMove & zoom curves from JSON'}
                      </span>
                    </span>
                    {draftCamera === 'custom' && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    )}
                  </button>
                )}
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {CAMERA_MOTION_OPTIONS.map((opt) => {
                    const selected = draftCamera === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDraftCamera(opt.id);
                          setUserOverrodeCamera(true);
                        }}
                        aria-pressed={selected}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all ${
                          selected
                            ? 'border-sky-400/80 bg-sky-500/15 text-white'
                            : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700 hover:text-white'
                        }`}
                      >
                        <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold">
                          <span className="truncate">{opt.label}</span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" />}
                        </span>
                        <span className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Custom Art-Direction Note (Clean Empty Default or Hydrated from JSON) */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-zinc-200">
                    Custom Art-Direction Note (Optional — Plain Cues or JSON)
                  </label>
                  {draftNote.trim() && (
                    <button
                      type="button"
                      onClick={() => setDraftNote('')}
                      className="text-[10px] font-medium text-zinc-400 hover:text-zinc-200"
                    >
                      Clear note
                    </button>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder='Optional: type art-direction cues or leave blank to drive everything from your JSON blueprint, colors, atmosphere & camera above.'
                  className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-xs leading-relaxed text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <div className="mt-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-[11px] text-zinc-300">
                  {activePreviewShot ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <strong className="text-zinc-400">Scene:</strong>{' '}
                        <span className="text-emerald-300">
                          {activePreviewShot.sceneType || 'cartoon_story'}
                        </span>
                      </span>
                      <span>
                        <strong className="text-zinc-400">Background:</strong>{' '}
                        <span className="text-amber-200">{activeShotBgLabel}</span>
                      </span>
                      <span>
                        <strong className="text-zinc-400">Camera:</strong>{' '}
                        <span className="text-sky-300">
                          {userOverrodeCamera && draftCamera !== 'custom'
                            ? CAMERA_MOTION_TO_SHOT_MOVE[draftCamera]
                            : activePreviewShot.cameraMove || draftCamera}
                        </span>
                      </span>
                      <span>
                        <strong className="text-zinc-400">Captions:</strong>{' '}
                        <span className="text-zinc-100">
                          {activePreviewShot.hideCaption
                            ? 'hidden'
                            : activePreviewShot.captionVariant ||
                              draftCaptionPillStyle ||
                              'glass_cinema'}
                        </span>
                      </span>
                      {livePreviewShots.length > 0 && (
                        <span>
                          <strong className="text-zinc-400">Blueprint:</strong>{' '}
                          <span className="text-amber-200">
                            {livePreviewShots.length} shot{livePreviewShots.length > 1 ? 's' : ''}
                          </span>
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <strong className="text-zinc-400">Atmosphere:</strong>{' '}
                        <span className="text-emerald-300">
                          {draftAtmosphere === 'custom'
                            ? 'Custom (From JSON)'
                            : ATMOSPHERE_OPTIONS.find((o) => o.id === draftAtmosphere)?.label ||
                              draftAtmosphere}
                        </span>
                      </span>
                      <span>
                        <strong className="text-zinc-400">Camera:</strong>{' '}
                        <span className="text-sky-300">
                          {draftCamera === 'custom'
                            ? 'Custom (From JSON)'
                            : CAMERA_MOTION_OPTIONS.find((o) => o.id === draftCamera)?.label ||
                              draftCamera}
                        </span>
                      </span>
                      {(parsedDraftBehavior.captionPillStyle || draftCaptionPillStyle) && (
                        <span>
                          <strong className="text-zinc-400">Captions:</strong>{' '}
                          <span className="text-zinc-100">
                            {parsedDraftBehavior.captionPillStyle || draftCaptionPillStyle}
                          </span>
                        </span>
                      )}
                      {hasHydratedJsonRules && draftSceneDirectives.length > 0 && (
                        <span>
                          <strong className="text-zinc-400">JSON Scene Rules:</strong>{' '}
                          <span className="text-amber-200">{draftSceneDirectives.length} active</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              {editingId ? (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomStyle(editingId)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomStyle}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  <Check className="h-4 w-4" />
                  <span>Save &amp; Apply Style</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
