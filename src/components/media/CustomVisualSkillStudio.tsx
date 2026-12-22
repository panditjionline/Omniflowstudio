import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  Download,
  FileCode2,
  ImagePlus,
  Layers,
  Loader2,
  Package,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { CreatorBrandProfile, VisualPresetId } from '../../data/creatorPresets';
import {
  CINEMA_CATEGORY_ART_DIRECTIONS,
  drawCategoryCinemaAtmosphereBackdrop,
  getCategorySelfCodedPalette,
} from '../../services/cinemaArtDirectionEngine';
import {
  ADAPTIVE_STYLE_MEMORY_CHANGED_EVENT,
  AdaptiveStyleMemoryState,
  buildShareableSkillPackJson,
  classifyEditIntentBucket,
  EDIT_INTENT_LABELS,
  EditIntentBucket,
  getAdaptiveStyleSuggestion,
  getSmartStudioHintsFromMemory,
  importShareableSkillPackJson,
  loadAdaptiveStyleMemory,
  recordEditIntentSignal,
  recordStylePreferenceSignal,
  resetAdaptiveStyleMemory,
  ShareablePackPresetDefaults,
} from '../../services/adaptiveStyleMemory';
import type { Scene2dTemplateId } from '../../services/characterRig2dEngine';
import type { BrowserMotionThemeId } from '../../services/motionThemes';
import type { BgmMode } from '../../services/proceduralAudioEngine';
import {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
  deleteCustomGraphic,
  deleteVisualSkillProfile,
  loadCustomGraphics,
  loadVisualSkillProfiles,
  parseTriggerKeywordsInput,
  processUploadedGraphicFile,
  saveActiveVisualSkillId,
  saveCustomGraphic,
  saveVisualSkillProfile,
} from '../../services/customVisualSkillStore';
import {
  enhanceSelfCodedCanvasAnimationWithAi,
  generateSelfCodedCanvasAnimationWithAi,
  modifyShotAnimationWithAi,
  parseVisualSkillFileWithAi,
} from '../../services/llmClient';
import {
  compileSelfCodedDrawFn,
  deleteSelfCodedAnimation,
  loadSelfCodedAnimations,
  renderSelfCodedAnimationSafe,
  saveSelfCodedAnimation,
  SELF_CODED_ANIMATIONS_CHANGED_EVENT,
  SelfCodedAnimationPreset,
} from '../../services/selfCodingCanvasEngine';
import {
  CustomMotionPreset,
  NormalizedStoryboardDoc,
  ShotCustomAnimationSpec,
} from '../../services/mp4DirectorService';
import { ApiKeyEntry, KeyHealthStatus } from '../../types/studio';

interface CustomVisualSkillStudioProps {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  apiKeys: ApiKeyEntry[];
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  customGraphics: CustomUploadedGraphic[];
  onChangeCustomGraphics: (items: CustomUploadedGraphic[]) => void;
  visualSkills: CustomVisualSkillProfile[];
  onChangeVisualSkills: (items: CustomVisualSkillProfile[]) => void;
  activeVisualSkillId: string | null;
  onChangeActiveVisualSkillId: (id: string | null) => void;
  onUpdateShotCustomAnim: (shotIndex: number, spec: ShotCustomAnimationSpec | undefined) => void;
  motionTheme?: BrowserMotionThemeId;
  bgmMode?: BgmMode;
  onApplyPackPresetDefaults?: (defaults: ShareablePackPresetDefaults) => void;
}

type StudioSubTab = 'ai_modifier' | 'self_coded_3d' | 'graphics' | 'skills' | 'packs_memory';

const QUICK_SELF_CODE_PROMPTS: Array<{
  label: string;
  category: VisualPresetId;
  prompt: string;
}> = [
  {
    label: 'Sri Yantra (Vedic)',
    category: 'vedic_astrology',
    prompt:
      'Rotating luminous golden 3D Sri Yantra sacred geometry with concentric lotus petals and radiant cosmic energy pulses',
  },
  {
    label: 'Compounding Curve (Finance)',
    category: 'finance_facts',
    prompt:
      'Sleek 3D ascending golden compounding wealth curve with glowing emerald milestone bars and rising coin light trails',
  },
  {
    label: 'Mountain God-Rays (Motivation)',
    category: 'motivation',
    prompt:
      'Heroic mountain peak silhouette breaking through clouds with volumetric rising golden god-rays and upward embers',
  },
  {
    label: 'Quantum Nodes (Education)',
    category: 'educational',
    prompt:
      'Luminous holographic quantum neural network diagram with glowing cyan nodes, orbital electron rings, and flowing light impulses',
  },
  {
    label: 'Misty Lantern (Stories)',
    category: 'storytelling',
    prompt:
      'Atmospheric floating golden story lantern glowing softly above misty twilight hills with drifting embers and starlight',
  },
  {
    label: 'Momentum Flywheel (Shorts)',
    category: 'general_shorts',
    prompt:
      'Crisp kinetic 3D geometric momentum flywheel with emerald-cyan glassmorphic light rings and energetic micro-sparks',
  },
  {
    label: 'Solar Eclipse (Custom)',
    category: 'custom_topic',
    prompt:
      'Dramatic cosmic solar eclipse with blazing golden corona flares and diamond-ring light burst',
  },
];

const MOTION_PRESETS: Array<{ id: CustomMotionPreset; label: string; desc: string }> = [
  { id: 'float', label: 'Float', desc: 'Gentle vertical levitation' },
  { id: 'pulse', label: 'Pulse', desc: 'Sacred breathing glow' },
  { id: 'orbit', label: 'Orbit', desc: 'Smooth continuous spin' },
  { id: 'ken-burns', label: 'Ken Burns', desc: 'Slow cinematic zoom & pan' },
];

const QUICK_AI_PROMPTS = [
  {
    label: 'गहरा केसरिया + तेज़ ज़ूम',
    prompt: 'बैकग्राउंड गहरा केसरिया और सुनहरा रखो, ज़ूम थोड़ा तेज़ करो और सुनहरे स्पार्क्स चलाओ',
  },
  {
    label: 'चमकता सुदर्शन चक्र SVG',
    prompt: 'चमकता हुआ सुनहरा सुदर्शन चक्र दिखाओ जो धीरे-धीरे घूमे और बैकग्राउंड गहरा मरून रखो',
  },
  {
    label: 'सुनहरा त्रिशूल + स्पार्क्स',
    prompt: 'चमकता हुआ सुनहरा त्रिशूल दिखाओ, गहरा नीला आध्यात्मिक बैकग्राउंड और स्पार्क्स रखो',
  },
  {
    label: 'ॐ गोल्डन आभा',
    prompt: 'केंद्र में चमकता हुआ सुनहरा ॐ प्रतीक दिखाओ, हल्का पल्स और शाही मरून बैकग्राउंड रखो',
  },
];

export function CustomVisualSkillStudio({
  storyboard,
  brand,
  apiKeys,
  onKeyHealthUpdate,
  customGraphics,
  onChangeCustomGraphics,
  visualSkills,
  onChangeVisualSkills,
  activeVisualSkillId,
  onChangeActiveVisualSkillId,
  onUpdateShotCustomAnim,
  motionTheme,
  bgmMode,
  onApplyPackPresetDefaults,
}: CustomVisualSkillStudioProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioSubTab>('ai_modifier');

  // Tab 1: Natural Language Scene & SVG Modifier
  const [selectedShotIdx, setSelectedShotIdx] = useState<number>(0);
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [modifyingShot, setModifyingShot] = useState<boolean>(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Tab 2: Custom Graphics Upload (.svg, .png, .webp)
  const [graphicMotion, setGraphicMotion] = useState<CustomMotionPreset>('float');
  const [graphicKeywords, setGraphicKeywords] = useState<string>('');
  const [uploadingGraphic, setUploadingGraphic] = useState<boolean>(false);
  const [graphicStatus, setGraphicStatus] = useState<string | null>(null);
  const [graphicError, setGraphicError] = useState<string | null>(null);
  const graphicInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 3: Visual Skill Files (.md, .json)
  const [importingSkill, setImportingSkill] = useState<boolean>(false);
  const [skillStatus, setSkillStatus] = useState<string | null>(null);
  const [skillError, setSkillError] = useState<string | null>(null);
  const skillInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 4: Shareable Skill & Preset Packs + Local Adaptive Style Memory
  const [packNameDraft, setPackNameDraft] = useState<string>('OmniFlow Creator Style Pack');
  const [exportingPack, setExportingPack] = useState<boolean>(false);
  const [importingPack, setImportingPack] = useState<boolean>(false);
  const [packStatus, setPackStatus] = useState<string | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const [styleMemory, setStyleMemory] = useState<AdaptiveStyleMemoryState>(() =>
    loadAdaptiveStyleMemory(),
  );

  // Tab: Autonomous Self-Coding 3D/Canvas Animation Builder
  const [selfCodedList, setSelfCodedList] = useState<SelfCodedAnimationPreset[]>(() =>
    loadSelfCodedAnimations(),
  );
  const [selfCodePrompt, setSelfCodePrompt] = useState<string>('');
  const [selfCodeCategory, setSelfCodeCategory] = useState<VisualPresetId>(
    brand.visualPreset || 'custom_topic',
  );
  const [selfCodeGenerating, setSelfCodeGenerating] = useState<boolean>(false);
  const [polishingSelfCodeId, setPolishingSelfCodeId] = useState<string | null>(null);
  const [selfCodeDraft, setSelfCodeDraft] = useState<SelfCodedAnimationPreset | null>(null);
  const [selfCodeKeywordsDraft, setSelfCodeKeywordsDraft] = useState<string>('');
  const [selfCodeShowEditor, setSelfCodeShowEditor] = useState<boolean>(false);
  const [selfCodePreviewPlaying, setSelfCodePreviewPlaying] = useState<boolean>(true);
  const [selfCodeStatus, setSelfCodeStatus] = useState<string | null>(null);
  const [selfCodeError, setSelfCodeError] = useState<string | null>(null);
  const selfCodeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (brand.visualPreset) {
      setSelfCodeCategory(brand.visualPreset);
    }
  }, [brand.visualPreset]);

  useEffect(() => {
    const refresh = () => setStyleMemory(loadAdaptiveStyleMemory());
    const refreshSelfCoded = () => setSelfCodedList(loadSelfCodedAnimations());
    window.addEventListener(ADAPTIVE_STYLE_MEMORY_CHANGED_EVENT, refresh);
    window.addEventListener(SELF_CODED_ANIMATIONS_CHANGED_EVENT, refreshSelfCoded);
    return () => {
      window.removeEventListener(ADAPTIVE_STYLE_MEMORY_CHANGED_EVENT, refresh);
      window.removeEventListener(SELF_CODED_ANIMATIONS_CHANGED_EVENT, refreshSelfCoded);
    };
  }, []);

  // Live 60fps Canvas preview loop for AI-coded procedural 3D animations (Category-Aware Cinema Backdrop)
  useEffect(() => {
    if (!open || activeTab !== 'self_coded_3d' || !selfCodeDraft) return;
    const canvas = selfCodeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let startMs = performance.now();
    const previewCategory: VisualPresetId = selfCodeDraft.category || selfCodeCategory;
    const previewPalette = getCategorySelfCodedPalette(previewCategory);

    const renderFrame = (nowMs: number) => {
      const elapsedSec = (nowMs - startMs) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      const simAudio = 0.28 + 0.35 * (0.5 + 0.5 * Math.sin(elapsedSec * 4.2));

      drawCategoryCinemaAtmosphereBackdrop({
        ctx,
        width: w,
        height: h,
        timeSec: elapsedSec,
        visualPreset: previewCategory,
        audioLevel: simAudio,
      });

      const ok = renderSelfCodedAnimationSafe({
        preset: selfCodeDraft,
        ctx,
        width: w,
        height: h,
        progress: (elapsedSec % 4.5) / 4.5,
        time: elapsedSec,
        audioLevel: simAudio,
        palette: previewPalette,
      });
      if (!ok) {
        ctx.fillStyle = 'rgba(251, 113, 133, 0.9)';
        ctx.font = '600 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Sandbox Fallback Active (Fix Code)', w / 2, h / 2);
      }

      if (selfCodePreviewPlaying) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    if (selfCodePreviewPlaying) {
      rafId = window.requestAnimationFrame(renderFrame);
    } else {
      startMs = performance.now() - 1600;
      renderFrame(performance.now());
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [open, activeTab, selfCodeDraft, selfCodeCategory, selfCodePreviewPlaying]);

  const handleGenerateSelfCoded3d = async (
    overridePrompt?: string,
    overrideCategory?: VisualPresetId,
  ) => {
    const promptToRun = (overridePrompt ?? selfCodePrompt).trim();
    if (!promptToRun || selfCodeGenerating || polishingSelfCodeId !== null) return;
    const targetCategory = overrideCategory || selfCodeCategory;
    if (overridePrompt) setSelfCodePrompt(overridePrompt);
    if (overrideCategory) setSelfCodeCategory(overrideCategory);
    setSelfCodeGenerating(true);
    setSelfCodeError(null);
    setSelfCodeStatus(null);
    try {
      const res = await generateSelfCodedCanvasAnimationWithAi({
        prompt: promptToRun,
        visualPreset: targetCategory,
        brand,
        keys: apiKeys,
        source: 'manual',
        onKeyHealthUpdate,
      });
      setSelfCodeDraft(res.preset);
      setSelfCodeKeywordsDraft(res.preset.keywords.join(', '));
      setSelfCodePreviewPlaying(true);
      const catLabel = CINEMA_CATEGORY_ART_DIRECTIONS[targetCategory]?.label || targetCategory;
      setSelfCodeStatus(
        `AI coded "${res.preset.name}" (${catLabel}) via ${res.providerLabel} — previewing live at 60fps! Click Save or ✨ Enhance & Polish.`,
      );
    } catch (err) {
      setSelfCodeError(
        err instanceof Error ? err.message : 'Failed to generate procedural Canvas code.',
      );
    } finally {
      setSelfCodeGenerating(false);
    }
  };

  const handleEnhanceAndPolishSelfCoded = async (
    targetPreset: SelfCodedAnimationPreset,
    persistImmediately: boolean,
  ) => {
    if (selfCodeGenerating || polishingSelfCodeId !== null) return;
    const targetCategory: VisualPresetId = targetPreset.category || selfCodeCategory;
    setPolishingSelfCodeId(targetPreset.id);
    setSelfCodeError(null);
    setSelfCodeStatus(null);
    try {
      const res = await enhanceSelfCodedCanvasAnimationWithAi({
        existing: targetPreset,
        visualPreset: targetCategory,
        brand,
        keys: apiKeys,
        onKeyHealthUpdate,
      });
      setSelfCodeDraft(res.preset);
      setSelfCodeKeywordsDraft(res.preset.keywords.join(', '));
      setSelfCodeCategory(res.preset.category || targetCategory);
      setSelfCodePreviewPlaying(true);

      const alreadySaved = selfCodedList.some((item) => item.id === res.preset.id);
      if (persistImmediately || alreadySaved) {
        const nextList = saveSelfCodedAnimation(res.preset);
        setSelfCodedList(nextList);
        setSelfCodeStatus(
          `✨ Enhanced & polished "${res.preset.name}" via ${res.providerLabel} (upgraded lighting, parallax particles & 60fps smoothness) and saved to library!`,
        );
      } else {
        setSelfCodeStatus(
          `✨ Enhanced & polished "${res.preset.name}" via ${res.providerLabel} — previewing upgraded lighting & particles live! Click Save to keep.`,
        );
      }
    } catch (err) {
      setSelfCodeError(
        err instanceof Error ? err.message : 'Failed to enhance & polish visual.',
      );
    } finally {
      setPolishingSelfCodeId(null);
    }
  };

  const handleSaveSelfCodedDraft = (alsoApplyToShot = false) => {
    if (!selfCodeDraft) return;
    const compiled = compileSelfCodedDrawFn(selfCodeDraft.code);
    if (!compiled.fn) {
      setSelfCodeError(compiled.error || 'Code failed sandbox validation — cannot save.');
      return;
    }
    const keywords = parseTriggerKeywordsInput(selfCodeKeywordsDraft);
    const toSave: SelfCodedAnimationPreset = {
      ...selfCodeDraft,
      name: selfCodeDraft.name.trim() || 'Custom 3D Animation',
      category: selfCodeDraft.category || selfCodeCategory,
      keywords: keywords.length > 0 ? keywords : selfCodeDraft.keywords,
      updatedAt: new Date().toISOString(),
    };
    const nextList = saveSelfCodedAnimation(toSave);
    setSelfCodedList(nextList);
    setSelfCodeDraft(toSave);
    if (alsoApplyToShot && activeScene) {
      onUpdateShotCustomAnim(safeShotIdx, {
        ...(activeScene.customAnim || {}),
        selfCodedAnimationId: toSave.id,
        svgOverlayDataUrl: undefined,
        customGraphicId: undefined,
        summaryLabel: `AI 3D: ${toSave.name}`,
      });
      setSelfCodeStatus(
        `Saved "${toSave.name}" permanently & applied to Shot ${safeShotIdx + 1}! Available in Shot Dropdown & Auto-Pilot.`,
      );
    } else {
      setSelfCodeStatus(
        `Saved "${toSave.name}" permanently to localStorage! Available in Shot Dropdown, Auto-Pilot & Backup JSON.`,
      );
    }
    setSelfCodeError(null);
  };

  const handleApplySavedSelfCodedToShot = (preset: SelfCodedAnimationPreset) => {
    if (!activeScene) return;
    onUpdateShotCustomAnim(safeShotIdx, {
      ...(activeScene.customAnim || {}),
      selfCodedAnimationId: preset.id,
      svgOverlayDataUrl: undefined,
      customGraphicId: undefined,
      summaryLabel: `AI 3D: ${preset.name}`,
    });
    setSelfCodeStatus(`Applied "${preset.name}" to Shot ${safeShotIdx + 1}. Live preview updated!`);
    setSelfCodeError(null);
  };

  const handleDeleteSavedSelfCoded = (id: string) => {
    const nextList = deleteSelfCodedAnimation(id);
    setSelfCodedList(nextList);
    if (selfCodeDraft?.id === id) setSelfCodeDraft(null);
    setSelfCodeStatus('Deleted self-coded 3D animation from local library.');
  };

  const styleSuggestion = useMemo(() => getAdaptiveStyleSuggestion(styleMemory), [styleMemory]);
  const memoryHints = useMemo(() => getSmartStudioHintsFromMemory(styleMemory), [styleMemory]);

  const handleAppendSuggestedKeyword = (kw: string) => {
    const existing = parseTriggerKeywordsInput(graphicKeywords);
    if (existing.some((k) => k.toLowerCase() === kw.toLowerCase())) return;
    setGraphicKeywords([...existing, kw].join(', '));
  };

  const scenes = storyboard.scenes || [];
  const safeShotIdx = Math.max(0, Math.min(selectedShotIdx, Math.max(0, scenes.length - 1)));
  const activeScene = scenes[safeShotIdx];

  const activeSkill = useMemo(
    () => visualSkills.find((s) => s.id === activeVisualSkillId) || null,
    [visualSkills, activeVisualSkillId],
  );

  const customizedShotCount = useMemo(
    () => scenes.filter((sc) => Boolean(sc.customAnim)).length,
    [scenes],
  );

  const handleRunAiShotModifier = async (overridePrompt?: string) => {
    const instruction = (overridePrompt ?? aiPrompt).trim();
    if (!instruction || !activeScene || modifyingShot) return;
    if (overridePrompt) setAiPrompt(overridePrompt);
    setModifyingShot(true);
    setAiError(null);
    setAiStatus(null);
    try {
      const res = await modifyShotAnimationWithAi({
        instruction,
        scene: activeScene,
        brand,
        keys: apiKeys,
        onKeyHealthUpdate,
      });
      onUpdateShotCustomAnim(safeShotIdx, res.spec);
      recordEditIntentSignal(classifyEditIntentBucket(instruction));
      setAiStatus(
        `Applied to Shot ${safeShotIdx + 1} via ${res.providerLabel}${
          res.spec.svgOverlayDataUrl ? ' (with 60fps animated SVG overlay)' : ''
        }. Live preview updated!`,
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to apply AI visual instruction.');
    } finally {
      setModifyingShot(false);
    }
  };

  const handleResetShotAnim = () => {
    onUpdateShotCustomAnim(safeShotIdx, undefined);
    setAiStatus(`Reset Shot ${safeShotIdx + 1} back to default theme animation.`);
    setAiError(null);
  };

  const handleUploadGraphicFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingGraphic(true);
    setGraphicError(null);
    setGraphicStatus(null);
    try {
      const processed = await processUploadedGraphicFile(file, 1024);
      const cleanName = file.name.replace(/\.(svg|png|webp|jpe?g)$/i, '').trim() || 'Custom Graphic';
      const keywords = parseTriggerKeywordsInput(graphicKeywords);
      const item: CustomUploadedGraphic = {
        id: `gfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName.slice(0, 48),
        dataUrl: processed.dataUrl,
        mimeType: processed.mimeType,
        motionPreset: graphicMotion,
        triggerKeywords: keywords,
        scale: 1,
        opacity: 1,
        createdAt: new Date().toISOString(),
      };
      const updated = await saveCustomGraphic(item);
      onChangeCustomGraphics(updated);
      setGraphicKeywords('');
      setGraphicStatus(
        `Saved "${item.name}" to IndexedDB (${item.motionPreset}${
          item.triggerKeywords.length > 0 ? ` · ${item.triggerKeywords.length} keywords` : ''
        }).`,
      );
    } catch (err) {
      setGraphicError(err instanceof Error ? err.message : 'Could not process uploaded graphic.');
    } finally {
      setUploadingGraphic(false);
    }
  };

  const handleAssignGraphicToShot = (g: CustomUploadedGraphic) => {
    if (!activeScene) return;
    onUpdateShotCustomAnim(safeShotIdx, {
      ...(activeScene.customAnim || {}),
      customGraphicId: g.id,
      svgOverlayDataUrl: undefined,
      svgMotionPreset: g.motionPreset,
      summaryLabel: `Graphic: ${g.name}`,
    });
    recordStylePreferenceSignal({ graphicId: g.id });
    setGraphicStatus(`Assigned "${g.name}" (${g.motionPreset}) directly to Shot ${safeShotIdx + 1}.`);
    setGraphicError(null);
  };

  const handleDeleteGraphic = async (id: string) => {
    const updated = await deleteCustomGraphic(id);
    onChangeCustomGraphics(updated);
    setGraphicStatus('Removed graphic from IndexedDB library.');
  };

  const handleImportSkillFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingSkill(true);
    setSkillError(null);
    setSkillStatus(null);
    try {
      const rawContent = await file.text();
      if (!rawContent.trim()) {
        throw new Error('Selected skill file is empty.');
      }
      const profile = await parseVisualSkillFileWithAi({
        fileName: file.name,
        rawContent,
        keys: apiKeys,
        onKeyHealthUpdate,
      });
      const updated = await saveVisualSkillProfile(profile);
      onChangeVisualSkills(updated);
      saveActiveVisualSkillId(profile.id);
      onChangeActiveVisualSkillId(profile.id);
      setSkillStatus(`Imported & activated Visual Skill "${profile.name}" in IndexedDB.`);
    } catch (err) {
      setSkillError(err instanceof Error ? err.message : 'Failed to parse visual skill file.');
    } finally {
      setImportingSkill(false);
    }
  };

  const handleToggleSkill = (skillId: string) => {
    const nextId = activeVisualSkillId === skillId ? null : skillId;
    saveActiveVisualSkillId(nextId);
    onChangeActiveVisualSkillId(nextId);
    if (nextId) {
      recordStylePreferenceSignal({ skillId: nextId });
    }
    setSkillStatus(
      nextId ? 'Activated Visual Skill across all MP4 shots.' : 'Deactivated Visual Skill (default theme restored).',
    );
  };

  const handleDeleteSkill = async (skillId: string) => {
    const updated = await deleteVisualSkillProfile(skillId);
    onChangeVisualSkills(updated);
    if (activeVisualSkillId === skillId) {
      onChangeActiveVisualSkillId(null);
    }
    setSkillStatus('Deleted Visual Skill profile.');
  };

  const handleExportShareablePack = async () => {
    if (exportingPack) return;
    setExportingPack(true);
    setPackError(null);
    setPackStatus(null);
    try {
      const activeTemplateId = scenes[0]?.customAnim?.sceneTemplateId as
        | Scene2dTemplateId
        | undefined;
      const { json, pack } = await buildShareableSkillPackJson({
        packName: packNameDraft.trim() || 'OmniFlow Creator Style Pack',
        includePresetDefaults: true,
        currentMotionTheme: motionTheme,
        currentTemplateId: activeTemplateId,
        currentBgmMode: bgmMode,
      });
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const slug = pack.packName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug || 'omniflow-style-pack'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setPackStatus(
        `Exported "${pack.packName}" (${pack.visualSkills.length} skills, ${pack.customGraphics.length} graphics). Brand/logo, API keys & chats strictly excluded.`,
      );
    } catch (err) {
      setPackError(err instanceof Error ? err.message : 'Failed to export shareable pack.');
    } finally {
      setExportingPack(false);
    }
  };

  const handleImportShareablePack = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingPack(true);
    setPackError(null);
    setPackStatus(null);
    try {
      const rawJson = await file.text();
      const result = await importShareableSkillPackJson(rawJson);
      const [nextGraphics, nextSkills] = await Promise.all([
        loadCustomGraphics(),
        loadVisualSkillProfiles(),
      ]);
      onChangeCustomGraphics(nextGraphics);
      onChangeVisualSkills(nextSkills);
      if (result.presetDefaults && onApplyPackPresetDefaults) {
        onApplyPackPresetDefaults(result.presetDefaults);
      }
      setPackStatus(
        `Imported "${result.packName}" safely: +${result.importedSkills} skills, +${result.importedGraphics} sanitized graphics${
          result.skippedItems > 0 ? ` (${result.skippedItems} skipped)` : ''
        }${result.presetDefaults ? ' · Style defaults applied' : ''}. Existing items preserved.`,
      );
    } catch (err) {
      setPackError(err instanceof Error ? err.message : 'Could not import skill pack file.');
    } finally {
      setImportingPack(false);
    }
  };

  const handleResetMemory = () => {
    const fresh = resetAdaptiveStyleMemory();
    setStyleMemory(fresh);
    setPackStatus('Cleared local Adaptive Style Memory from this browser.');
    setPackError(null);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-amber-500/35 bg-zinc-900/75">
      {/* Collapsible Header Bar */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-800/45"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <Wand2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-white">
                AI Custom Visual &amp; Skill Studio
              </span>
              {activeSkill && (
                <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Skill: {activeSkill.name}
                </span>
              )}
              {(customizedShotCount > 0 || customGraphics.length > 0) && (
                <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  {customizedShotCount} AI Shots · {customGraphics.length} Graphics
                </span>
              )}
            </div>
            <p className="truncate text-[10.5px] text-zinc-400">
              AI Scene &amp; SVG · Custom Graphics · Visual Skills · Shareable Packs &amp; Local Style Memory
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
        )}
      </button>

      {open && (
        <div className="space-y-4 border-t border-zinc-800/90 px-4 py-4">
          {/* Sub-Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-950/80 p-1 sm:grid-cols-5">
            <button
              type="button"
              onClick={() => setActiveTab('ai_modifier')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'ai_modifier'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">AI Scene &amp; SVG</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('self_coded_3d')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'self_coded_3d'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/45'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Create 3D ({selfCodedList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('graphics')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'graphics'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Graphics ({customGraphics.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('skills')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'skills'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Skill Files ({visualSkills.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('packs_memory')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'packs_memory'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Package className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Packs &amp; Memory</span>
            </button>
          </div>

          {/* TAB: + Create New 3D Animation (Autonomous Self-Coding HTML5 Canvas/3D Builder) */}
          {activeTab === 'self_coded_3d' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                <div className="flex items-center gap-2 text-[11px] text-emerald-100">
                  <Cpu className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span>
                    <strong>+ Create New 3D Animation:</strong> Cinema Art-Direction across all 7 categories — active Free AI writes crash-proof 60fps HTML5 Canvas/3D code live!
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={selfCodeCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as VisualPresetId;
                      setSelfCodeCategory(nextCat);
                      setSelfCodeDraft((prev) => (prev ? { ...prev, category: nextCat } : prev));
                    }}
                    title="Cinema Art-Direction Category"
                    className="rounded-lg border border-emerald-500/40 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-emerald-200"
                  >
                    {Object.values(CINEMA_CATEGORY_ART_DIRECTIONS).map((dir) => (
                      <option key={dir.id} value={dir.id}>
                        Style: {dir.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={safeShotIdx}
                    onChange={(e) => setSelectedShotIdx(Number(e.target.value))}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100"
                  >
                    {scenes.map((sc, idx) => (
                      <option key={idx} value={idx}>
                        Target Shot {idx + 1}: {(sc.caption || sc.kicker || `Shot ${idx + 1}`).slice(0, 26)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_SELF_CODE_PROMPTS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={selfCodeGenerating || polishingSelfCodeId !== null}
                    onClick={() => void handleGenerateSelfCoded3d(chip.prompt, chip.category)}
                    className="rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1 text-[10.5px] font-medium text-zinc-300 transition-colors hover:border-emerald-500/50 hover:text-emerald-200 disabled:opacity-50"
                  >
                    + {chip.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={selfCodePrompt}
                  onChange={(e) => setSelfCodePrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleGenerateSelfCoded3d();
                    }
                  }}
                  placeholder="Describe any custom 3D animation across all 7 modes (e.g. 'Compounding golden curve', 'Quantum neural nodes', 'Sri Yantra', 'Misty lantern')..."
                  className="min-h-[40px] flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={selfCodeGenerating || polishingSelfCodeId !== null || !selfCodePrompt.trim()}
                  onClick={() => void handleGenerateSelfCoded3d()}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                >
                  {selfCodeGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>AI Coding 60fps...</span>
                    </>
                  ) : (
                    <>
                      <Code2 className="h-4 w-4" />
                      <span>Code 3D Animation</span>
                    </>
                  )}
                </button>
              </div>

              {selfCodeError && (
                <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                  {selfCodeError}
                </p>
              )}
              {selfCodeStatus && (
                <p className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                  {selfCodeStatus}
                </p>
              )}

              {/* Live 60fps Canvas Preview & Editor for Draft */}
              {selfCodeDraft && (
                <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-zinc-950/90 p-3">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="flex flex-col items-center gap-2 md:col-span-5">
                      <canvas
                        ref={selfCodeCanvasRef}
                        width={320}
                        height={240}
                        className="w-full max-w-[320px] rounded-xl border border-zinc-800 bg-black"
                      />
                      <div className="flex w-full max-w-[320px] items-center justify-between gap-2 text-[10.5px] text-zinc-400">
                        <span className="truncate">
                          {CINEMA_CATEGORY_ART_DIRECTIONS[selfCodeDraft.category || selfCodeCategory]?.label || 'Cinema'} · 60fps
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelfCodePreviewPlaying((p) => !p)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-200 hover:border-zinc-500"
                        >
                          {selfCodePreviewPlaying ? (
                            <>
                              <Pause className="h-3 w-3" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" />
                              <span>Play</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 md:col-span-7">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[10.5px] font-medium text-zinc-400">
                            Animation Name
                          </span>
                          <input
                            type="text"
                            value={selfCodeDraft.name}
                            onChange={(e) =>
                              setSelfCodeDraft((prev) =>
                                prev ? { ...prev, name: e.target.value } : prev,
                              )
                            }
                            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10.5px] font-medium text-zinc-400">
                            Auto-Pilot Keywords (Hindi/English)
                          </span>
                          <input
                            type="text"
                            value={selfCodeKeywordsDraft}
                            onChange={(e) => setSelfCodeKeywordsDraft(e.target.value)}
                            placeholder="sri yantra, compounding, quantum, lantern"
                            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveSelfCodedDraft(true)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save &amp; Apply to Shot #{safeShotIdx + 1}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveSelfCodedDraft(false)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Save to Library</span>
                        </button>
                        <button
                          type="button"
                          disabled={selfCodeGenerating || polishingSelfCodeId !== null}
                          onClick={() => void handleEnhanceAndPolishSelfCoded(selfCodeDraft, false)}
                          title="Upgrade studio lighting, additive blooms, parallax particles & 60fps smoothness using active Free AI"
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/55 bg-amber-500/20 px-3 text-[11px] font-bold text-amber-200 transition-colors hover:bg-amber-500/30 disabled:opacity-50"
                        >
                          {polishingSelfCodeId === selfCodeDraft.id ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Polishing Lighting...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-3.5 w-3.5" />
                              <span>Enhance &amp; Polish Visual</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelfCodeShowEditor((v) => !v)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-300 hover:text-white"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          <span>{selfCodeShowEditor ? 'Hide Code' : 'Inspect / Edit Code'}</span>
                        </button>
                      </div>

                      {selfCodeShowEditor && (
                        <textarea
                          rows={6}
                          value={selfCodeDraft.code}
                          onChange={(e) =>
                            setSelfCodeDraft((prev) =>
                              prev ? { ...prev, code: e.target.value } : prev,
                            )
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-black p-2 font-mono text-[10.5px] text-emerald-200 focus:border-emerald-500 focus:outline-none"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Saved AI Self-Coded 3D Animations Library */}
              {selfCodedList.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                    <span>Saved Self-Coded 3D Library ({selfCodedList.length})</span>
                    <span className="text-[10px] font-normal text-zinc-500">
                      Synced with Shot Dropdown, Auto-Pilot &amp; JSON Backup
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {selfCodedList.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/85 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-white">
                              ✨ {item.name}
                            </span>
                            {item.source === 'auto_coded' && (
                              <span className="rounded bg-sky-500/20 px-1 py-0.5 text-[9px] font-semibold text-sky-300">
                                Auto-Coded
                              </span>
                            )}
                            {item.category && CINEMA_CATEGORY_ART_DIRECTIONS[item.category] && (
                              <span className="rounded bg-zinc-800 px-1 py-0.5 text-[9px] font-medium text-zinc-300">
                                {CINEMA_CATEGORY_ART_DIRECTIONS[item.category].label.split(' ')[0]}
                              </span>
                            )}
                            {item.polishedAt && (
                              <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
                                Cinema Polished
                              </span>
                            )}
                          </div>
                          {item.keywords.length > 0 && (
                            <p className="truncate text-[10px] text-zinc-400">
                              Keywords: {item.keywords.slice(0, 5).join(', ')}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={selfCodeGenerating || polishingSelfCodeId !== null}
                            onClick={() => void handleEnhanceAndPolishSelfCoded(item, true)}
                            title="1-Tap Enhance & Polish lighting, particles & smoothness"
                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            {polishingSelfCodeId === item.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            <span>Polish</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelfCodeDraft(item);
                              if (item.category) setSelfCodeCategory(item.category);
                              setSelfCodeKeywordsDraft(item.keywords.join(', '));
                              setSelfCodePreviewPlaying(true);
                            }}
                            className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 hover:border-zinc-500"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplySavedSelfCodedToShot(item)}
                            className="rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedSelfCoded(item.id)}
                            title="Delete saved 3D animation"
                            className="rounded-md border border-zinc-800 bg-zinc-900 p-1 text-zinc-400 hover:border-rose-500/45 hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 1: Natural Language Scene & Animation Modifier */}
          {activeTab === 'ai_modifier' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-zinc-300">
                  Target Shot to Customize
                </label>
                <select
                  value={safeShotIdx}
                  onChange={(e) => setSelectedShotIdx(Number(e.target.value))}
                  className="max-w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                >
                  {scenes.map((sc, idx) => (
                    <option key={idx} value={idx}>
                      Shot {idx + 1}: {(sc.caption || sc.kicker || `Shot ${idx + 1}`).slice(0, 34)}
                      {sc.customAnim ? ' ★' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {activeScene?.customAnim && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                  <div className="flex items-center gap-2 min-w-0">
                    {activeScene.customAnim.svgOverlayDataUrl && (
                      <img
                        src={activeScene.customAnim.svgOverlayDataUrl}
                        alt="AI SVG"
                        className="h-7 w-7 rounded bg-zinc-950/80 p-0.5 object-contain shrink-0"
                      />
                    )}
                    <div className="truncate">
                      <span className="font-semibold">Active AI Style:</span>{' '}
                      {activeScene.customAnim.summaryLabel || 'Custom Animation'}
                      {activeScene.customAnim.zoomIntensity
                        ? ` · Zoom ${activeScene.customAnim.zoomIntensity}x`
                        : ''}
                      {activeScene.customAnim.particles
                        ? ` · ${activeScene.customAnim.particles}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetShotAnim}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10.5px] font-semibold text-zinc-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Shot</span>
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <textarea
                  rows={2}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="हिंदी या English में लिखें: e.g. बैकग्राउंड गहरा केसरिया रखो, ज़ूम थोड़ा तेज़ करो, या चमकता हुआ सुदर्शन चक्र / त्रिशूल दिखाओ..."
                  className="w-full rounded-xl border border-zinc-700/90 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />

                {/* Quick 1-Tap Hindi/English Style Pills + Local Memory Pattern Suggestions */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_AI_PROMPTS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={modifyingShot}
                      onClick={() => void handleRunAiShotModifier(preset.prompt)}
                      className="rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-1 text-[10.5px] font-medium text-zinc-300 transition-colors hover:border-amber-500/45 hover:text-amber-200 disabled:opacity-50"
                    >
                      ✨ {preset.label}
                    </button>
                  ))}
                  {memoryHints.suggestedPrompts.map((preset) => (
                    <button
                      key={`mem_${preset.label}`}
                      type="button"
                      disabled={modifyingShot}
                      onClick={() => void handleRunAiShotModifier(preset.prompt)}
                      title="Suggested from your local browser edit pattern counters"
                      className="rounded-lg border border-indigo-500/40 bg-indigo-500/12 px-2.5 py-1 text-[10.5px] font-medium text-indigo-200 transition-colors hover:border-indigo-400 hover:bg-indigo-500/20 disabled:opacity-50"
                    >
                      ⚡ {preset.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[10.5px] text-zinc-400">
                    Uses your free llmClient.ts API keys · Works in AI Studio &amp; Vercel
                  </span>
                  <button
                    type="button"
                    disabled={modifyingShot || !aiPrompt.trim() || !activeScene}
                    onClick={() => void handleRunAiShotModifier()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                  >
                    {modifyingShot ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    <span>{modifyingShot ? 'Generating 60fps Visual...' : 'Apply AI Visual Change'}</span>
                  </button>
                </div>
              </div>

              {aiStatus && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                  {aiStatus}
                </div>
              )}
              {aiError && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                  {aiError}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Upload Custom Graphics (.svg, .png, .webp) */}
          {activeTab === 'graphics' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-zinc-300">
                    Animation Motion Preset
                  </label>
                  <select
                    value={graphicMotion}
                    onChange={(e) => setGraphicMotion(e.target.value as CustomMotionPreset)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                  >
                    {MOTION_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} — {m.desc}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-zinc-300">
                    Trigger Keywords (Hindi / English, comma separated)
                  </label>
                  <input
                    type="text"
                    value={graphicKeywords}
                    onChange={(e) => setGraphicKeywords(e.target.value)}
                    placeholder="e.g. त्रिशूल, शिव, shiv, mantra, कलश"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                  {memoryHints.suggestedKeywords.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      <span className="text-[9.5px] text-zinc-500">Suggested:</span>
                      {memoryHints.suggestedKeywords.map((kw) => (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => handleAppendSuggestedKeyword(kw)}
                          className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[9.5px] text-zinc-300 hover:border-amber-500/45 hover:text-amber-200"
                        >
                          +{kw}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  ref={graphicInputRef}
                  type="file"
                  accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
                  onChange={(e) => void handleUploadGraphicFile(e)}
                  className="hidden"
                />
                <span className="text-[10.5px] text-zinc-400">
                  Auto-sanitized SVG &amp; mobile-safe downscaled PNG/WebP saved in IndexedDB.
                </span>
                <button
                  type="button"
                  disabled={uploadingGraphic}
                  onClick={() => graphicInputRef.current?.click()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {uploadingGraphic ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>Upload .svg / .png / .webp</span>
                </button>
              </div>

              {graphicStatus && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                  {graphicStatus}
                </div>
              )}
              {graphicError && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                  {graphicError}
                </div>
              )}

              {customGraphics.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 p-4 text-center text-xs text-zinc-500">
                  No custom graphics uploaded yet. Upload a transparent PNG, WebP, or SVG icon above
                  and optionally tag it with Hindi/English keywords to auto-trigger on matching shots.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {customGraphics.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5"
                    >
                      <img
                        src={g.dataUrl}
                        alt={g.name}
                        className="h-11 w-11 shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 p-1 object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-zinc-100">{g.name}</span>
                          {memoryHints.topGraphicIds.includes(g.id) && (
                            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                              ★ Frequent
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-zinc-400">
                          Motion: <span className="text-amber-300">{g.motionPreset}</span>
                          {g.triggerKeywords.length > 0
                            ? ` · ${g.triggerKeywords.join(', ')}`
                            : ' · Manual assign'}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAssignGraphicToShot(g)}
                            className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            Apply to Shot {safeShotIdx + 1}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteGraphic(g.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:text-rose-300"
                            title="Delete graphic"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Import Visual Skill Files (.md, .json) */}
          {activeTab === 'skills' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zinc-100">
                    Import Animation Skill File (.md or .json)
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    Upload any Markdown or JSON animation/theme guide — our AI compiler extracts
                    colors, glow, particles, zoom speed &amp; motion rules into a reusable Style
                    Profile saved in IndexedDB &amp; Studio Backup Vault.
                  </p>
                </div>
                <input
                  ref={skillInputRef}
                  type="file"
                  accept=".md,.markdown,.json,.txt"
                  onChange={(e) => void handleImportSkillFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={importingSkill}
                  onClick={() => skillInputRef.current?.click()}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {importingSkill ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>{importingSkill ? 'Compiling Skill...' : 'Upload .md / .json'}</span>
                </button>
              </div>

              {skillStatus && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                  {skillStatus}
                </div>
              )}
              {skillError && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                  {skillError}
                </div>
              )}

              {visualSkills.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 p-4 text-center text-xs text-zinc-500">
                  No Visual Skill profiles imported yet. Upload a <code>.md</code> or{' '}
                  <code>.json</code> style spec to reuse custom palettes and 60fps motion speeds
                  across all your videos.
                </div>
              ) : (
                <div className="space-y-2">
                  {visualSkills.map((sk) => {
                    const isActive = sk.id === activeVisualSkillId;
                    return (
                      <div
                        key={sk.id}
                        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border p-3 transition-colors ${
                          isActive
                            ? 'border-emerald-500/50 bg-emerald-500/10'
                            : 'border-zinc-800 bg-zinc-950/80'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1">
                              {[sk.bgTop, sk.bgBottom, sk.accent, sk.glowColor].map((hex, i) => (
                                <span
                                  key={i}
                                  className="h-3 w-3 rounded-full border border-white/20"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                            <span className="truncate text-xs font-semibold text-zinc-100">
                              {sk.name}
                            </span>
                            {memoryHints.topSkillIds.includes(sk.id) && (
                              <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-300">
                                ★ Frequent
                              </span>
                            )}
                            <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400">
                              {sk.particles} · {sk.zoomIntensity}x zoom
                            </span>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-zinc-400">{sk.description}</p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleSkill(sk.id)}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                              isActive
                                ? 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300'
                                : 'border border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-500/45'
                            }`}
                          >
                            {isActive ? <Check className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
                            <span>{isActive ? 'Active' : 'Activate'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSkill(sk.id)}
                            className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-zinc-400 hover:text-rose-300"
                            title="Delete skill profile"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Shareable Skill & Preset Pack (.json) + Local Adaptive Style Memory */}
          {activeTab === 'packs_memory' && (
            <div className="space-y-3.5">
              {/* Shareable Pack Export / Import Card */}
              <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-zinc-950/75 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                      <Package className="h-3.5 w-3.5" />
                      <span>Shareable Skill &amp; Preset Pack (.json)</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Export or import reusable Visual Skills, Custom Graphics &amp; 2D style
                      defaults across devices or creators.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <ShieldCheck className="h-3 w-3" />
                    <span>Privacy-Safe</span>
                  </span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={packNameDraft}
                    onChange={(e) => setPackNameDraft(e.target.value)}
                    placeholder="Pack name (e.g. Dramatic 2D Creator Pack)"
                    className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={exportingPack}
                      onClick={() => void handleExportShareablePack()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {exportingPack ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>Export Pack (.json)</span>
                    </button>

                    <input
                      ref={packInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleImportShareablePack(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={importingPack}
                      onClick={() => packInputRef.current?.click()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      {importingPack ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>Import Pack (.json)</span>
                    </button>
                  </div>
                </div>

                <p className="text-[10.5px] leading-relaxed text-zinc-400">
                  <strong className="text-zinc-200">Strictly excluded:</strong> Brand name/logo/CTA,
                  API keys, chat history, personal scripts &amp; raw video/audio clips. Imports
                  enforce a 12 MB cap, strict SVG sanitization, and safe non-destructive merge.
                </p>

                {packStatus && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                    {packStatus}
                  </div>
                )}
                {packError && (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                    {packError}
                  </div>
                )}
              </div>

              {/* Local Adaptive Style Memory Card */}
              <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-zinc-950/75 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-indigo-200">
                      Local Adaptive Style Memory (Browser Preferences)
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-zinc-400">
                      Lightweight on-device preference counters (&lt;4 KB in localStorage) — no
                      personal data, no cloud sync, no AI model weight training.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetMemory}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-300 hover:border-rose-500/50 hover:text-rose-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Style Memory</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Learned Favorite
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-zinc-100">
                      {styleSuggestion.hasSuggestion
                        ? styleSuggestion.summaryText
                        : 'Collecting preferences...'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Signals Recorded
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-indigo-200">
                      {styleMemory.totalInteractions} local choices
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Top Edit Pattern
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-amber-200">
                      {styleSuggestion.topEditIntent
                        ? EDIT_INTENT_LABELS[styleSuggestion.topEditIntent]
                        : 'No edits yet'}
                    </div>
                  </div>
                </div>

                {/* Non-sensitive Edit Pattern Breakdown */}
                <div className="flex flex-wrap gap-1.5">
                  {(Object.entries(styleMemory.editIntentCounts) as Array<[EditIntentBucket, number]>)
                    .filter(([, count]) => count > 0)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 5)
                    .map(([bucket, count]) => (
                      <span
                        key={bucket}
                        className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10.5px] text-zinc-300"
                      >
                        {EDIT_INTENT_LABELS[bucket]}: <strong className="text-indigo-300">{count}</strong>
                      </span>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
