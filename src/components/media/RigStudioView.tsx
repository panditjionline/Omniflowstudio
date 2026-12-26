import {
  Check,
  CheckCircle2,
  Copy,
  Crop,
  Database,
  FileJson2,
  Film,
  ImagePlus,
  Layers,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadSavedBrandProfile } from '../../services/mp4DirectorService';
import {
  CustomAssetVaultCategory,
  CustomAssetVaultItem,
  deleteCustomAssetVaultItem,
  getCachedCustomAssetVaultItems,
  hydrateCustomAssetVaultFromDb,
  isCustomAssetVaultEnabled,
  saveRiggedAssetsToVault,
  subscribeCustomAssetVault,
} from '../../services/customAssetVaultService';
import {
  BuiltRigAssetOutput,
  clampNormalizedCropRect,
  computeParallaxBandRects,
  processFullSceneParallaxInBrowser,
  processMultiSubjectCropsInBrowser,
  processSingleSubjectImageInBrowser,
  RigCropRegionSpec,
  RigFacingDirection,
  slugifyRigId,
} from '../../services/rigStudioImageProcessor';
import {
  buildAiImageStoryboardPrompt,
  convertImageStoryboardToBlueprintV5,
  createSampleImageStoryboardV1Json,
  ImageStoryboardSlotSpec,
  ImageStoryboardV1Doc,
  inferRigMimeTypeFromName,
  isSupportedRigImageFile,
  matchFilesToImageSlots,
  partitionUploadedStoryboardFiles,
  validateImageStoryboardV1,
} from '../../services/imageStoryboardAdapter';
import type { IncomingMp4StudioDraft } from './CreatorRenderStudio';

export type RigStudioMode = 'auto_rig' | 'multi_crop' | 'parallax_scene' | 'storyboard_v1';

interface RigStudioViewProps {
  onSendToMp4Studio: (draft: IncomingMp4StudioDraft) => void;
}

const RIG_MODES: Array<{ id: RigStudioMode; label: string; icon: typeof Scissors }> = [
  { id: 'auto_rig', label: 'Single Auto-Rig', icon: Scissors },
  { id: 'multi_crop', label: 'Multi-Subject Crop', icon: Crop },
  { id: 'parallax_scene', label: '2.5D Scene Split', icon: Layers },
  { id: 'storyboard_v1', label: 'Image + JSON v1', icon: FileJson2 },
];

const CATEGORY_LABEL: Record<CustomAssetVaultCategory, string> = {
  characters: 'Character',
  props: 'Prop',
  backgrounds: '2.5D Scene',
};

function makeInitialCropRegions(): RigCropRegionSpec[] {
  return [
    {
      id: 'hero_left',
      label: 'Character 1',
      category: 'character',
      facing: 'right',
      x: 0.08,
      y: 0.14,
      w: 0.36,
      h: 0.72,
      scale: 1,
    },
    {
      id: 'prop_right',
      label: 'Prop 1',
      category: 'prop',
      facing: 'front',
      x: 0.56,
      y: 0.38,
      w: 0.32,
      h: 0.44,
      scale: 1,
    },
  ];
}

function readFileAsDataUrlSafe(file: File): Promise<string> {
  if (typeof FileReader === 'undefined') {
    return Promise.resolve(URL.createObjectURL(file));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result) {
        resolve(reader.result);
      } else {
        reject(new Error(`Could not read "${file.name}".`));
      }
    };
    reader.onerror = () => {
      reject(
        new Error(
          `Could not read "${file.name}" from device storage. Try moving the file to local Downloads or retrying.`,
        ),
      );
    };
    reader.readAsDataURL(file);
  });
}

async function bufferFileInMemory(file: File): Promise<File> {
  const mime = inferRigMimeTypeFromName(file.name, file.type);
  try {
    if (typeof file.arrayBuffer === 'function') {
      const buf = await file.arrayBuffer();
      return new File([buf], file.name, { type: mime, lastModified: file.lastModified });
    }
  } catch {
    throw new Error(`Could not read "${file.name}" from device storage.`);
  }
  return file;
}

export function RigStudioView({ onSendToMp4Studio }: RigStudioViewProps) {
  const [mode, setMode] = useState<RigStudioMode>('auto_rig');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Shared Vault state
  const [vaultItems, setVaultItems] = useState<CustomAssetVaultItem[]>(() =>
    getCachedCustomAssetVaultItems(),
  );
  const [vaultEnabled, setVaultEnabled] = useState<boolean>(() => isCustomAssetVaultEnabled());

  useEffect(() => {
    void hydrateCustomAssetVaultFromDb().then(() => {
      setVaultItems([...getCachedCustomAssetVaultItems()]);
      setVaultEnabled(isCustomAssetVaultEnabled());
    });
    return subscribeCustomAssetVault(() => {
      setVaultItems([...getCachedCustomAssetVaultItems()]);
      setVaultEnabled(isCustomAssetVaultEnabled());
    });
  }, []);

  // Source image state for Single / Multi-Crop / 2.5D Scene modes
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [sourceImageVersion, setSourceImageVersion] = useState<number>(0);
  const [sourceFileName, setSourceFileName] = useState<string>('custom_art.png');
  const sourceObjectUrlRef = useRef<string | null>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Single Subject Auto-Rig controls
  const [singleCategory, setSingleCategory] = useState<'character' | 'prop'>('character');
  const [singleId, setSingleId] = useState<string>('hero_rig_1');
  const [singleLabel, setSingleLabel] = useState<string>('Hero Rig 1');
  const [singleFacing, setSingleFacing] = useState<RigFacingDirection>('front');
  const [removeBg, setRemoveBg] = useState<boolean>(true);
  const [bgTolerance, setBgTolerance] = useState<number>(38);
  const [singleOutput, setSingleOutput] = useState<BuiltRigAssetOutput | null>(null);

  // Multi-Subject Crop controls
  const [cropRegions, setCropRegions] = useState<RigCropRegionSpec[]>(() => makeInitialCropRegions());
  const [selectedCropIndex, setSelectedCropIndex] = useState<number>(0);
  const [multiOutputs, setMultiOutputs] = useState<BuiltRigAssetOutput[]>([]);
  const dragStartNormRef = useRef<{ x: number; y: number } | null>(null);
  const [draftDrawRect, setDraftDrawRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  // 2.5D Parallax Scene controls
  const [sceneId, setSceneId] = useState<string>('parallax_scene_1');
  const [sceneLabel, setSceneLabel] = useState<string>('2.5D Backdrop');
  const [skySplit, setSkySplit] = useState<number>(0.42);
  const [fgSplit, setFgSplit] = useState<number>(0.78);
  const [parallaxOutput, setParallaxOutput] = useState<BuiltRigAssetOutput | null>(null);

  // Storyboard v1 controls
  const [storyboardText, setStoryboardText] = useState<string>(() => createSampleImageStoryboardV1Json());
  const [slotFilesBySlotId, setSlotFilesBySlotId] = useState<Record<string, File>>({});
  const [slotRigsBySlotId, setSlotRigsBySlotId] = useState<Record<string, BuiltRigAssetOutput>>({});
  const [pendingSlotImages, setPendingSlotImages] = useState<File[]>([]);
  const [storyboardStatus, setStoryboardStatus] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const copiedTimerRef = useRef<number | null>(null);
  const autoMatchBusyRef = useRef<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storyboardJsonInputRef = useRef<HTMLInputElement | null>(null);
  const batchImagesInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (sourceObjectUrlRef.current) {
        URL.revokeObjectURL(sourceObjectUrlRef.current);
        sourceObjectUrlRef.current = null;
      }
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  const loadPreviewImage = useCallback((url: string, labelName: string, showLoadedNotice = true) => {
    const img = new Image();
    img.onload = () => {
      const finalize = () => {
        sourceImgRef.current = img;
        setSourceImageUrl(url);
        setSourceImageVersion((v) => v + 1);
        setSourceFileName(labelName);
        const baseSlug = slugifyRigId(labelName, 'asset');
        setSingleId(baseSlug);
        setSingleLabel(labelName.replace(/\.[^.]+$/, '') || 'Custom Asset');
        setSceneId(`${baseSlug}_scene`);
        setSceneLabel(`${labelName.replace(/\.[^.]+$/, '') || 'Scene'} 2.5D`);
        setSingleOutput(null);
        setMultiOutputs([]);
        setParallaxOutput(null);
        if (showLoadedNotice) {
          const w = img.naturalWidth || img.width || 512;
          const h = img.naturalHeight || img.height || 512;
          setNotice({
            kind: 'success',
            text: `Loaded "${labelName}" (${w}×${h}) onto preview stage.`,
          });
        }
      };
      if (typeof img.decode === 'function') {
        void img.decode().catch(() => {}).finally(finalize);
      } else {
        finalize();
      }
    };
    img.onerror = () => {
      setNotice({ kind: 'error', text: `Error: Could not decode image "${labelName}".` });
    };
    img.src = url;
  }, []);

  const handleUploadSourceImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    try {
      const file = input.files?.[0];
      if (!file) return;
      if (!isSupportedRigImageFile(file)) {
        setNotice({
          kind: 'error',
          text: `Error: Unsupported file "${file.name}". Choose a PNG, JPG, WebP, or SVG image.`,
        });
        return;
      }
      setBusyMessage(`Loading "${file.name}"...`);
      setNotice(null);
      const dataUrl = await readFileAsDataUrlSafe(file);
      if (sourceObjectUrlRef.current) {
        URL.revokeObjectURL(sourceObjectUrlRef.current);
        sourceObjectUrlRef.current = null;
      }
      loadPreviewImage(dataUrl, file.name, true);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? `Error: ${err.message}` : 'Error: Could not load selected image.',
      });
    } finally {
      setBusyMessage(null);
      input.value = '';
    }
  };

  const handleLoadSampleArtwork = () => {
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 720;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    if (mode === 'parallax_scene') {
      const grad = ctx.createLinearGradient(0, 0, 0, 720);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.45, '#1e3a8a');
      grad.addColorStop(1, '#064e3b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 720);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(540, 175, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(0, 440);
      ctx.lineTo(220, 290);
      ctx.lineTo(440, 410);
      ctx.lineTo(720, 260);
      ctx.lineTo(720, 720);
      ctx.lineTo(0, 720);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#022c22';
      ctx.fillRect(0, 560, 720, 160);
      loadPreviewImage(c.toDataURL('image/png'), 'sample_temple_hills.png', false);
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 720, 720);
      // Left character silhouette
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(140, 270, 130, 240);
      ctx.fillStyle = '#f5c7a5';
      ctx.beginPath();
      ctx.arc(205, 195, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(150, 510, 46, 120);
      ctx.fillRect(214, 510, 46, 120);
      // Right prop when in multi_crop
      if (mode === 'multi_crop') {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(430, 310, 170, 220);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(450, 330, 130, 32);
      }
      loadPreviewImage(
        c.toDataURL('image/png'),
        mode === 'multi_crop' ? 'sample_cast_sheet.png' : 'sample_hero.png',
        false,
      );
    }
    setNotice({ kind: 'success', text: 'Sample artwork loaded onto preview stage.' });
  };

  // Draw interactive preview canvas (checkerboard + source image + crop boxes or parallax lines)
  const redrawPreviewCanvas = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark checkerboard grid
    const tile = 18;
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        ctx.fillStyle = ((x / tile + y / tile) & 1) === 0 ? '#18181b' : '#27272a';
        ctx.fillRect(x, y, tile, tile);
      }
    }

    const img = sourceImgRef.current;
    if (!img) {
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '600 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Upload an image or tap Sample Art', w / 2, h / 2 - 6);
      ctx.fillStyle = '#71717a';
      ctx.font = '12px sans-serif';
      ctx.fillText('Auto-compresses to WebP <= 400 KB for 60 FPS playback', w / 2, h / 2 + 18);
      return;
    }

    // Contain-fit source image cleanly inside canvas
    const natW = img.naturalWidth || img.width || 512;
    const natH = img.naturalHeight || img.height || 512;
    const imgAspect = natW / Math.max(1, natH);
    const boxAspect = w / Math.max(1, h);
    let dw = w;
    let dh = h;
    if (imgAspect > boxAspect) {
      dh = w / imgAspect;
    } else {
      dw = h * imgAspect;
    }
    const dx = (w - dw) / 2;
    const dy = (h - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);

    if (mode === 'multi_crop') {
      cropRegions.forEach((rawReg, idx) => {
        const reg = clampNormalizedCropRect(rawReg);
        const rx = dx + reg.x * dw;
        const ry = dy + reg.y * dh;
        const rw = reg.w * dw;
        const rh = reg.h * dh;
        const isSel = idx === selectedCropIndex;
        ctx.save();
        ctx.strokeStyle = isSel ? '#34d399' : '#f59e0b';
        ctx.lineWidth = isSel ? 2.5 : 1.5;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.fillStyle = isSel ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.08)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.fillStyle = isSel ? '#10b981' : '#f59e0b';
        ctx.fillRect(rx, Math.max(0, ry - 20), Math.min(rw, 160), 20);
        ctx.fillStyle = '#09090b';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${reg.label} (${reg.category})`, rx + 6, Math.max(14, ry - 6));
        ctx.restore();
      });
      if (draftDrawRect) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(
          dx + draftDrawRect.x * dw,
          dy + draftDrawRect.y * dh,
          draftDrawRect.w * dw,
          draftDrawRect.h * dh,
        );
        ctx.restore();
      }
    } else if (mode === 'parallax_scene') {
      const bands = computeParallaxBandRects(dw, dh, { skySplit, fgSplit });
      const drawGuide = (yNorm: number, label: string, color: string) => {
        const gy = dy + yNorm * dh;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(dx, gy);
        ctx.lineTo(dx + dw, gy);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(label, dx + 10, gy - 6);
        ctx.restore();
      };
      drawGuide(skySplit, `Far Sky -> Mid (${bands[0].parallaxSpeed}x / ${bands[1].parallaxSpeed}x)`, '#38bdf8');
      drawGuide(fgSplit, `Mid -> Foreground (${bands[1].parallaxSpeed}x / ${bands[2].parallaxSpeed}x)`, '#34d399');
    }
  }, [cropRegions, draftDrawRect, fgSplit, mode, selectedCropIndex, skySplit, sourceImageUrl, sourceImageVersion]);

  useEffect(() => {
    redrawPreviewCanvas();
  }, [redrawPreviewCanvas]);

  const toImageNormCoords = (e: PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const canvas = previewCanvasRef.current;
    const img = sourceImgRef.current;
    if (!canvas || !img) return null;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;

    const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const boxAspect = canvas.width / Math.max(1, canvas.height);
    let dw = canvas.width;
    let dh = canvas.height;
    if (imgAspect > boxAspect) dh = canvas.width / imgAspect;
    else dw = canvas.height * imgAspect;
    const dx = (canvas.width - dw) / 2;
    const dy = (canvas.height - dh) / 2;

    return {
      x: Math.max(0, Math.min(1, (px - dx) / Math.max(1, dw))),
      y: Math.max(0, Math.min(1, (py - dy) / Math.max(1, dh))),
    };
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'multi_crop' || !sourceImgRef.current) return;
    const pt = toImageNormCoords(e);
    if (!pt) return;

    // Check if user tapped inside an existing crop box to select it
    const hitIdx = cropRegions.findIndex((raw) => {
      const r = clampNormalizedCropRect(raw);
      return pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h;
    });
    if (hitIdx >= 0 && !e.shiftKey) {
      setSelectedCropIndex(hitIdx);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartNormRef.current = pt;
    setDraftDrawRect({ x: pt.x, y: pt.y, w: 0.02, h: 0.02 });
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'multi_crop' || !dragStartNormRef.current) return;
    const pt = toImageNormCoords(e);
    if (!pt) return;
    const start = dragStartNormRef.current;
    setDraftDrawRect({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      w: Math.abs(pt.x - start.x),
      h: Math.abs(pt.y - start.y),
    });
  };

  const handleCanvasPointerUp = () => {
    if (!dragStartNormRef.current || !draftDrawRect) return;
    dragStartNormRef.current = null;
    if (draftDrawRect.w >= 0.06 && draftDrawRect.h >= 0.06) {
      const nextNum = cropRegions.length + 1;
      const newBox = clampNormalizedCropRect({
        id: `subject_${nextNum}`,
        label: `Subject ${nextNum}`,
        category: 'character',
        facing: 'front',
        x: draftDrawRect.x,
        y: draftDrawRect.y,
        w: draftDrawRect.w,
        h: draftDrawRect.h,
        scale: 1,
      });
      setCropRegions((prev) => [...prev, newBox]);
      setSelectedCropIndex(cropRegions.length);
    }
    setDraftDrawRect(null);
  };

  // Single Auto-Rig execution
  const handleRunSingleAutoRig = async (saveVault: boolean, sendStudio = false) => {
    if (!sourceImageUrl) {
      setNotice({ kind: 'error', text: 'Please upload an image or load sample art first.' });
      return;
    }
    setBusyMessage('Processing transparent WebP rig...');
    setNotice(null);
    try {
      const out = await processSingleSubjectImageInBrowser({
        source: sourceImageUrl,
        id: singleId,
        label: singleLabel,
        category: singleCategory,
        facing: singleFacing,
        removeBackground: removeBg,
        bgTolerance,
        sourceFile: sourceFileName,
      });
      setSingleOutput(out);
      if (saveVault) {
        await saveRiggedAssetsToVault([out.vaultItem], { enableVault: true });
      }
      if (sendStudio) {
        sendSingleAssetsToMp4Studio([out], `${out.label} Rig Showcase`);
        return;
      }
      setNotice({
        kind: 'success',
        text: `Rigged "${out.label}" (${out.width}×${out.height}, ${Math.round(out.approxBytes / 1024)} KB) & saved to Shared Vault.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to process image rig.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  // Multi-Subject Crop execution
  const handleRunMultiCrop = async (sendStudio = false) => {
    if (!sourceImageUrl) {
      setNotice({ kind: 'error', text: 'Upload a multi-character/prop image first.' });
      return;
    }
    if (cropRegions.length === 0) {
      setNotice({ kind: 'error', text: 'Add at least 1 crop box before extracting.' });
      return;
    }
    setBusyMessage(`Extracting ${cropRegions.length} rigged layers...`);
    setNotice(null);
    try {
      const outputs = await processMultiSubjectCropsInBrowser({
        source: sourceImageUrl,
        regions: cropRegions,
        removeBackground: removeBg,
        bgTolerance,
        sourceFile: sourceFileName,
      });
      setMultiOutputs(outputs);
      await saveRiggedAssetsToVault(
        outputs.map((o) => o.vaultItem),
        { enableVault: true },
      );
      if (sendStudio) {
        sendSingleAssetsToMp4Studio(outputs, `Multi-Rig Scene (${outputs.length} assets)`);
        return;
      }
      setNotice({
        kind: 'success',
        text: `Extracted ${outputs.length} separate rigs to Shared Vault & enabled Vault sync.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Multi-crop extraction failed.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  // 2.5D Parallax Scene execution
  const handleRunParallaxSplit = async (sendStudio = false) => {
    if (!sourceImageUrl) {
      setNotice({ kind: 'error', text: 'Upload a full-scene background image first.' });
      return;
    }
    setBusyMessage('Splitting 2.5D parallax bands (far/mid/fg)...');
    setNotice(null);
    try {
      const out = await processFullSceneParallaxInBrowser({
        source: sourceImageUrl,
        id: sceneId,
        label: sceneLabel,
        skySplit,
        fgSplit,
        sourceFile: sourceFileName,
      });
      setParallaxOutput(out);
      await saveRiggedAssetsToVault([out.vaultItem], { enableVault: true });
      if (sendStudio) {
        sendSingleAssetsToMp4Studio([out], sceneLabel);
        return;
      }
      setNotice({
        kind: 'success',
        text: `Split "${out.label}" into 3 parallax depth bands (${Math.round(out.approxBytes / 1024)} KB total) in Shared Vault.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : '2.5D scene split failed.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  // Helper: convert 1..N BuiltRigAssetOutputs directly into a 1-shot MP4 Studio draft
  const sendSingleAssetsToMp4Studio = (assets: BuiltRigAssetOutput[], title: string) => {
    const brand = loadSavedBrandProfile();
    const bgAsset = assets.find((a) => a.category === 'backgrounds');
    const charAssets = assets.filter((a) => a.category === 'characters');
    const propAssets = assets.filter((a) => a.category === 'props');

    const slots: ImageStoryboardSlotSpec[] = assets.map((a) => ({
      slotId: a.id,
      type: a.category === 'backgrounds' ? 'full_scene' : a.category === 'props' ? 'prop' : 'character',
      label: a.label,
    }));
    const rigsMap: Record<string, BuiltRigAssetOutput> = {};
    assets.forEach((a) => {
      rigsMap[a.id] = a;
    });

    const primaryRef = bgAsset?.id || charAssets[0]?.id || propAssets[0]?.id || assets[0].id;
    const secondaryRefs = assets.filter((a) => a.id !== primaryRef).map((a) => a.id);

    const converted = convertImageStoryboardToBlueprintV5({
      doc: {
        schema: 'omniflow-image-storyboard-v1',
        title,
        aspectRatio: '9:16',
        renderMode: 'volumetric_25d',
        imageSlots: slots,
        shots: [
          {
            imageRef: primaryRef,
            secondaryRefs,
            durationSec: 5,
            title,
            narration: `${title} — ready for voiceover and 60 FPS export.`,
            lightingMood: 'golden_hour',
            cameraMove: 'zoom_in',
            ambientEffect: 'sun_dust',
            speakerId: charAssets[0]?.id,
          },
        ],
      },
      riggedAssetsBySlotId: rigsMap,
      brand,
    });

    onSendToMp4Studio({
      id: `rig_draft_${Date.now()}`,
      topicHint: title,
      storyboard: converted.storyboard,
      sourceLabel: 'Rig Studio',
      autoGenerateVoiceAndPreview: false,
    });
  };

  // Storyboard v1 live validation
  const storyboardValidation = useMemo(
    () => validateImageStoryboardV1(storyboardText),
    [storyboardText],
  );

  const processFileForSlot = useCallback(
    async (slot: ImageStoryboardSlotSpec, file: File) => {
      if (slot.type === 'full_scene') {
        return processFullSceneParallaxInBrowser({
          source: file,
          id: slot.slotId,
          label: slot.label || slot.slotId,
          sourceFile: file.name,
        });
      }
      return processSingleSubjectImageInBrowser({
        source: file,
        id: slot.slotId,
        label: slot.label || slot.slotId,
        category: slot.type === 'prop' ? 'prop' : 'character',
        facing: slot.facing || 'front',
        scale: slot.scale ?? 1,
        removeBackground: slot.removeBackground !== false,
        bgTolerance,
        sourceFile: file.name,
      });
    },
    [bgTolerance],
  );

  const mergePendingImageQueue = (existing: File[], incoming: File[]): File[] => {
    const map = new Map<string, File>();
    for (const f of existing) map.set(f.name.toLowerCase(), f);
    for (const f of incoming) map.set(f.name.toLowerCase(), f);
    return Array.from(map.values());
  };

  const applyImagesAgainstStoryboardDoc = useCallback(
    async (
      doc: ImageStoryboardV1Doc | null,
      incomingImages: File[],
      opts?: { jsonFileName?: string; resetExistingSlots?: boolean; skippedNames?: string[] },
    ) => {
      const skippedCount = opts?.skippedNames?.length ?? 0;
      const mergedQueue = mergePendingImageQueue(pendingSlotImages, incomingImages);

      if (!doc) {
        if (opts?.resetExistingSlots) {
          setSlotFilesBySlotId({});
          setSlotRigsBySlotId({});
        }
        setPendingSlotImages(mergedQueue);
        const msg = opts?.jsonFileName
          ? `Loaded "${opts.jsonFileName}" (fix JSON errors) · ${mergedQueue.length} image(s) queued for auto-match.`
          : `Loaded ${incomingImages.length} image(s) · Waiting for JSON v1 file (saved in queue for auto-match).`;
        setStoryboardStatus({ kind: 'info', text: msg });
        setNotice({ kind: 'success', text: msg });
        return;
      }

      if (mergedQueue.length === 0) {
        if (opts?.resetExistingSlots) {
          setSlotFilesBySlotId({});
          setSlotRigsBySlotId({});
        }
        if (opts?.jsonFileName) {
          const msg = `Loaded "${opts.jsonFileName}" (${doc.imageSlots.length} image slots ready).`;
          setStoryboardStatus({ kind: 'success', text: msg });
          setNotice({ kind: 'success', text: msg });
        }
        return;
      }

      setBusyMessage(`Matching & rigging ${mergedQueue.length} image(s)...`);
      try {
        const { matches, unmatchedFiles } = matchFilesToImageSlots(doc.imageSlots, mergedQueue);
        const nextFiles: Record<string, File> = opts?.resetExistingSlots ? {} : { ...slotFilesBySlotId };
        const nextRigs: Record<string, BuiltRigAssetOutput> = opts?.resetExistingSlots
          ? {}
          : { ...slotRigsBySlotId };
        let matchedCount = 0;

        for (const m of matches) {
          if (!m.file) continue;
          const slot = doc.imageSlots.find((s) => s.slotId === m.slotId);
          if (!slot) continue;
          nextFiles[slot.slotId] = m.file;
          nextRigs[slot.slotId] = await processFileForSlot(slot, m.file);
          matchedCount += 1;
        }

        setSlotFilesBySlotId(nextFiles);
        setSlotRigsBySlotId(nextRigs);
        setPendingSlotImages(unmatchedFiles);

        const totalMatchedSlots = Object.keys(nextRigs).length;
        let msg: string;
        let kind: 'success' | 'info' = 'success';
        if (opts?.jsonFileName && matchedCount > 0) {
          msg = `Loaded "${opts.jsonFileName}" and matched ${matchedCount}/${doc.imageSlots.length} image(s).`;
        } else if (opts?.jsonFileName) {
          msg = `Loaded "${opts.jsonFileName}".`;
          if (unmatchedFiles.length > 0) {
            msg += ` ${unmatchedFiles.length} queued image(s) still waiting for matching slot names.`;
            kind = 'info';
          }
        } else if (matchedCount > 0) {
          msg =
            incomingImages.length > 0
              ? `Loaded ${incomingImages.length} image(s) · Matched ${totalMatchedSlots}/${doc.imageSlots.length} slot(s).`
              : `Auto-matched ${matchedCount} queued image(s) · ${totalMatchedSlots}/${doc.imageSlots.length} slot(s) ready.`;
          if (unmatchedFiles.length > 0) {
            msg += ` (${unmatchedFiles.length} kept queued for your JSON v1 upload).`;
          }
        } else {
          kind = 'info';
          msg = `Loaded ${incomingImages.length} image(s) — Waiting for matching JSON v1 file (queued ${unmatchedFiles.length} image(s) for auto-match, or rename to slotId.png).`;
        }
        if (skippedCount > 0) {
          msg += ` Skipped ${skippedCount} unsupported file(s).`;
        }
        setStoryboardStatus({ kind, text: msg });
        setNotice({ kind: 'success', text: msg });
      } finally {
        setBusyMessage(null);
      }
    },
    [pendingSlotImages, processFileForSlot, slotFilesBySlotId, slotRigsBySlotId],
  );

  // Auto-match pending images whenever user pastes/edits valid Storyboard JSON in the textarea
  useEffect(() => {
    const doc = storyboardValidation.doc;
    if (!doc || pendingSlotImages.length === 0 || autoMatchBusyRef.current) return;
    const { matches } = matchFilesToImageSlots(doc.imageSlots, pendingSlotImages);
    const hasNewMatch = matches.some((m) => m.file && !slotRigsBySlotId[m.slotId]);
    if (!hasNewMatch) return;

    autoMatchBusyRef.current = true;
    void applyImagesAgainstStoryboardDoc(doc, []).finally(() => {
      autoMatchBusyRef.current = false;
    });
  }, [applyImagesAgainstStoryboardDoc, pendingSlotImages, slotRigsBySlotId, storyboardValidation.doc]);

  const handleUploadStoryboardJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    try {
      const pickedFiles = Array.from(input.files || []);
      if (pickedFiles.length === 0) return;

      const { jsonFiles, imageFiles, unsupportedFiles } = partitionUploadedStoryboardFiles(pickedFiles);
      const jsonFile = jsonFiles[0];

      if (!jsonFile && imageFiles.length === 0) {
        const errMsg = `Error: Unsupported file (${unsupportedFiles.map((f) => f.name).join(', ')}). Select a .json storyboard and/or PNG, JPG, WebP, or SVG images.`;
        setStoryboardStatus({ kind: 'error', text: errMsg });
        setNotice({ kind: 'error', text: errMsg });
        return;
      }

      setBusyMessage(jsonFile ? `Reading "${jsonFile.name}"...` : `Buffering ${imageFiles.length} image(s)...`);
      setNotice(null);

      // Eagerly buffer images into memory so Android SAF content:// grants never expire
      const bufferedImages: File[] = [];
      for (const imgFile of imageFiles) {
        bufferedImages.push(await bufferFileInMemory(imgFile));
      }

      let activeDoc = storyboardValidation.doc;
      if (jsonFile) {
        const txt = await jsonFile.text();
        setStoryboardText(txt);
        const parsedVal = validateImageStoryboardV1(txt);
        activeDoc = parsedVal.doc;
      }

      await applyImagesAgainstStoryboardDoc(activeDoc, bufferedImages, {
        jsonFileName: jsonFile?.name,
        resetExistingSlots: Boolean(jsonFile),
        skippedNames: unsupportedFiles.map((f) => f.name),
      });
    } catch (err) {
      const errMsg = err instanceof Error ? `Error: ${err.message}` : 'Error: Could not read selected files.';
      setStoryboardStatus({ kind: 'error', text: errMsg });
      setNotice({ kind: 'error', text: errMsg });
    } finally {
      setBusyMessage(null);
      input.value = '';
    }
  };

  const handleCopyAiStoryboardPrompt = async () => {
    const promptText = buildAiImageStoryboardPrompt();
    let copied = false;

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(promptText);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '0';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, promptText.length);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedPrompt(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedPrompt(false);
        copiedTimerRef.current = null;
      }, 2500);
      setNotice({
        kind: 'success',
        text: 'Copied AI Storyboard Prompt! Paste into Gemini, ChatGPT, or Claude.',
      });
    } else {
      setNotice({
        kind: 'error',
        text: 'Could not access clipboard on this browser. Please allow clipboard permission and retry.',
      });
    }
  };

  const handleBatchSlotImagesUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    try {
      const pickedFiles = Array.from(input.files || []);
      if (pickedFiles.length === 0) return;

      const { jsonFiles, imageFiles, unsupportedFiles } = partitionUploadedStoryboardFiles(pickedFiles);
      const jsonFile = jsonFiles[0];

      if (!jsonFile && imageFiles.length === 0) {
        const errMsg = `Error: No supported PNG, JPG, WebP, SVG, or JSON files found (${unsupportedFiles.map((f) => f.name).join(', ')}).`;
        setStoryboardStatus({ kind: 'error', text: errMsg });
        setNotice({ kind: 'error', text: errMsg });
        return;
      }

      setBusyMessage(`Reading ${pickedFiles.length} file(s) from device...`);
      setNotice(null);

      const bufferedImages: File[] = [];
      for (const imgFile of imageFiles) {
        bufferedImages.push(await bufferFileInMemory(imgFile));
      }

      let activeDoc = storyboardValidation.doc;
      if (jsonFile) {
        const txt = await jsonFile.text();
        setStoryboardText(txt);
        activeDoc = validateImageStoryboardV1(txt).doc;
      }

      await applyImagesAgainstStoryboardDoc(activeDoc, bufferedImages, {
        jsonFileName: jsonFile?.name,
        resetExistingSlots: Boolean(jsonFile),
        skippedNames: unsupportedFiles.map((f) => f.name),
      });
    } catch (err) {
      const errMsg = err instanceof Error ? `Error: ${err.message}` : 'Error: Batch image upload failed.';
      setStoryboardStatus({ kind: 'error', text: errMsg });
      setNotice({ kind: 'error', text: errMsg });
    } finally {
      setBusyMessage(null);
      input.value = '';
    }
  };

  const handleSingleSlotFileUpload = async (slot: ImageStoryboardSlotSpec, file: File) => {
    try {
      if (!isSupportedRigImageFile(file)) {
        const errMsg = `Error: Unsupported file "${file.name}". Choose a PNG, JPG, WebP, or SVG image.`;
        setStoryboardStatus({ kind: 'error', text: errMsg });
        setNotice({ kind: 'error', text: errMsg });
        return;
      }
      setBusyMessage(`Rigging "${slot.slotId}"...`);
      const buffered = await bufferFileInMemory(file);
      const rig = await processFileForSlot(slot, buffered);
      setSlotFilesBySlotId((prev) => ({ ...prev, [slot.slotId]: buffered }));
      setSlotRigsBySlotId((prev) => ({ ...prev, [slot.slotId]: rig }));
      const msg = `Attached "${buffered.name}" to slot "${slot.slotId}".`;
      setStoryboardStatus({ kind: 'success', text: msg });
      setNotice({ kind: 'success', text: msg });
    } catch (err) {
      const errMsg =
        err instanceof Error ? `Error: ${err.message}` : `Error: Failed to process "${file.name}".`;
      setStoryboardStatus({ kind: 'error', text: errMsg });
      setNotice({ kind: 'error', text: errMsg });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleBuildStoryboardToMp4Studio = async () => {
    if (!storyboardValidation.ok || !storyboardValidation.doc) {
      setNotice({
        kind: 'error',
        text: storyboardValidation.errors[0] || 'Fix JSON errors before building video.',
      });
      return;
    }
    setBusyMessage('Compiling omniflow-master-blueprint-v5...');
    try {
      const rigsList = Object.values(slotRigsBySlotId);
      if (rigsList.length > 0) {
        await saveRiggedAssetsToVault(
          rigsList.map((r) => r.vaultItem),
          { enableVault: true },
        );
      }
      const brand = loadSavedBrandProfile();
      const converted = convertImageStoryboardToBlueprintV5({
        doc: storyboardValidation.doc,
        riggedAssetsBySlotId: slotRigsBySlotId,
        brand,
      });
      onSendToMp4Studio({
        id: `sb_v1_${Date.now()}`,
        topicHint: storyboardValidation.doc.title || 'Image Storyboard',
        storyboard: converted.storyboard,
        sourceLabel: 'Rig Studio (Storyboard v1)',
        autoGenerateVoiceAndPreview: false,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSendVaultItemToMp4Studio = (item: CustomAssetVaultItem) => {
    const brand = loadSavedBrandProfile();
    const demoKey = item.id;
    const isBg = item.category === 'backgrounds';
    const isProp = item.category === 'props';
    const mediaMap: Record<string, string | { dataUri?: string; svg?: string; url?: string }> = {};
    if (item.mediaDeps) {
      Object.entries(item.mediaDeps).forEach(([k, v]) => {
        mediaMap[k] = v;
      });
    }
    const assetLib = {
      ...(isBg ? { backgrounds: { [demoKey]: item.payload as never } } : {}),
      ...(item.category === 'characters' ? { characters: { [demoKey]: item.payload as never } } : {}),
      ...(isProp ? { props: { [demoKey]: item.payload as never } } : {}),
      ...(Object.keys(mediaMap).length > 0 ? { media: mediaMap } : {}),
    };

    const shot = {
      narration: `${item.label} — ready in MP4 Studio.`,
      durationSec: 4.5,
      sceneType: 'custom' as const,
      renderMode: 'volumetric_25d' as const,
      background: isBg ? ('blank_canvas' as const) : ('minimal_studio' as const),
      ...(isBg ? { backgroundAssetRef: demoKey } : { canvasBaseColor: '#0F172A' }),
      characters:
        item.category === 'characters'
          ? [{ id: demoKey, characterId: demoKey, assetRef: demoKey, style: 'custom' as const, position: 'center' as const, action: 'speaking' as const }]
          : [],
      ...(isProp ? { props: [{ type: 'custom' as const, id: demoKey, propId: demoKey, assetRef: demoKey, position: 'center' as const }] } : {}),
      lightingMood: 'golden_hour' as const,
      cameraMove: 'zoom_in',
      ambientEffect: 'sun_dust' as const,
    };

    onSendToMp4Studio({
      id: `vault_rig_${Date.now()}`,
      topicHint: item.label,
      sourceLabel: 'Rig Studio Vault',
      autoGenerateVoiceAndPreview: false,
      storyboard: {
        schemaVersion: 'omniflow-master-blueprint-v5',
        renderMode: 'volumetric_25d',
        title: item.label,
        caption: item.label,
        visual: item.label,
        language: brand.language || 'hi',
        preset: brand.visualPreset || 'storytelling',
        tone: brand.tone || 'story',
        narration: shot.narration,
        elevenlabs_script: shot.narration,
        brand: {
          name: brand.brandName || '',
          logoUrl: brand.logoUrl || '',
          cta: brand.websiteCta || '',
        },
        format: { aspectRatio: '9:16', resolution: '1080p', fps: 60 },
        assetLibrary: assetLib,
        houses: [1, 4, 7, 10],
        slices: [],
        scenes: [
          {
            scene_type: 'cosmic_hook',
            camera_move: 'zoom_in',
            duration_sec: 4.5,
            durationSec: 4.5,
            kicker: item.label,
            caption: item.label,
            narration: shot.narration,
            elevenlabs_script: shot.narration,
            houses: [1, 4, 7, 10],
            accent_keyword: 'guru',
            title: item.label,
            visual: item.label,
            slices: [],
            authoredDurationLocked: true,
            customAnim: { blueprintShot: shot },
          },
        ],
      },
    });
  };

  const selectedCrop = cropRegions[selectedCropIndex] || null;

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Rig Studio</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Convert character cutouts, multi-subject sheets, 2.5D parallax scenes, or JSON v1 storyboards for MP4 Studio
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-400 tabular-nums">
          <span>{vaultItems.length} Vault assets</span>
          <span aria-hidden="true">·</span>
          <span className={vaultEnabled ? 'font-medium text-emerald-300' : 'text-zinc-400'}>
            {vaultEnabled ? 'Shared Link Active' : 'Vault Ready'}
          </span>
        </div>
      </div>

      {/* 4 Mode Segmented Controls */}
      <div
        role="tablist"
        aria-label="Rig Studio Modes"
        className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-900 p-1 sm:grid-cols-4"
      >
        {RIG_MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMode(m.id);
                setNotice(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-emerald-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Feedback Banner */}
      {(notice || busyMessage) && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            busyMessage
              ? 'border-zinc-700 bg-zinc-900 text-zinc-200'
              : notice?.kind === 'error'
                ? 'border-red-500/40 bg-red-950/25 text-red-200'
                : 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
          }`}
        >
          <span className="min-w-0">{busyMessage || notice?.text}</span>
          {!busyMessage && notice && (
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="shrink-0 rounded px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-100"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Visual Canvas Modes: Single / Multi-Crop / 2.5D Parallax */}
      {mode !== 'storyboard_v1' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left: Interactive Canvas Stage */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleUploadSourceImage}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-800 px-3.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Image</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleArtwork}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>Sample Art</span>
                </button>
              </div>
              <span className="text-[11px] text-zinc-400 truncate max-w-[200px]">
                {sourceImageUrl ? sourceFileName : 'No image selected'}
              </span>
            </div>

            <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
              <canvas
                ref={previewCanvasRef}
                width={640}
                height={480}
                data-testid="rig-studio-preview-canvas"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className="block w-full aspect-[4/3] cursor-crosshair touch-none"
              />
            </div>

            {mode === 'multi_crop' && (
              <p className="text-[11px] text-zinc-400">
                Drag directly across the preview canvas to draw a new crop box, or tap any existing box to edit its ID and category.
              </p>
            )}
          </div>

          {/* Right: Mode Controls */}
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-5">
            {mode === 'auto_rig' && (
              <>
                <h3 className="text-sm font-semibold text-zinc-100">Single Subject Auto-Rig</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="rig-single-cat" className="block text-[11px] text-zinc-400">
                      Type
                    </label>
                    <select
                      id="rig-single-cat"
                      value={singleCategory}
                      onChange={(e) => setSingleCategory(e.target.value as 'character' | 'prop')}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100"
                    >
                      <option value="character">Character</option>
                      <option value="prop">Prop</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rig-single-facing" className="block text-[11px] text-zinc-400">
                      Facing
                    </label>
                    <select
                      id="rig-single-facing"
                      value={singleFacing}
                      onChange={(e) => setSingleFacing(e.target.value as RigFacingDirection)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100"
                    >
                      <option value="front">Front</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rig-single-id" className="block text-[11px] text-zinc-400">
                      Asset ID
                    </label>
                    <input
                      id="rig-single-id"
                      type="text"
                      value={singleId}
                      onChange={(e) => setSingleId(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="rig-single-label" className="block text-[11px] text-zinc-400">
                      Display Name
                    </label>
                    <input
                      id="rig-single-label"
                      type="text"
                      value={singleLabel}
                      onChange={(e) => setSingleLabel(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100"
                    />
                  </div>
                </div>

                <div className="space-y-2 border-t border-zinc-800 pt-3">
                  <label className="flex min-h-[40px] cursor-pointer items-center justify-between text-xs text-zinc-200">
                    <span>Auto-remove solid edge backdrop</span>
                    <input
                      type="checkbox"
                      checked={removeBg}
                      onChange={(e) => setRemoveBg(e.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>
                  {removeBg && (
                    <div>
                      <div className="flex justify-between text-[11px] text-zinc-400 tabular-nums">
                        <span>Cutout Tolerance</span>
                        <span>{bgTolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={12}
                        max={95}
                        value={bgTolerance}
                        onChange={(e) => setBgTolerance(Number(e.target.value))}
                        className="mt-1 w-full accent-emerald-500"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleRunSingleAutoRig(true, false)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Save to Vault</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleRunSingleAutoRig(true, true)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Send to MP4 Studio</span>
                  </button>
                </div>

                {singleOutput && (
                  <div className="flex items-center gap-3 border-t border-zinc-800 pt-3">
                    <img
                      src={singleOutput.mediaDataUri}
                      alt={singleOutput.label}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-lg border border-zinc-700 bg-zinc-950 object-contain"
                    />
                    <div className="min-w-0 text-xs text-zinc-300 tabular-nums">
                      <p className="truncate font-medium text-zinc-100">{singleOutput.label}</p>
                      <p className="text-[11px] text-zinc-400">
                        {singleOutput.width}×{singleOutput.height} · {Math.round(singleOutput.approxBytes / 1024)} KB
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === 'multi_crop' && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Multi-Subject Boxes ({cropRegions.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = cropRegions.length;
                      setCropRegions((prev) => [
                        ...prev,
                        clampNormalizedCropRect({
                          id: `subject_${nextIdx + 1}`,
                          label: `Subject ${nextIdx + 1}`,
                          category: 'prop',
                          facing: 'front',
                          x: 0.25,
                          y: 0.25,
                          w: 0.35,
                          h: 0.4,
                          scale: 1,
                        }),
                      ]);
                      setSelectedCropIndex(nextIdx);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-zinc-800 px-2.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Box</span>
                  </button>
                </div>

                <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {cropRegions.map((reg, idx) => (
                    <div
                      key={`${reg.id}_${idx}`}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                        idx === selectedCropIndex
                          ? 'border-emerald-500/60 bg-emerald-950/20 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCropIndex(idx)}
                        className="min-w-0 flex-1 text-left truncate font-medium"
                      >
                        {reg.label} · {reg.category}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete '${reg.label}'`}
                        onClick={() => {
                          setCropRegions((prev) => prev.filter((_, i) => i !== idx));
                          setSelectedCropIndex((prev) => Math.max(0, prev - 1));
                        }}
                        className="rounded p-1.5 text-zinc-400 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {selectedCrop && (
                  <div className="space-y-2.5 border-t border-zinc-800 pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-zinc-400">Box ID</label>
                        <input
                          type="text"
                          value={selectedCrop.id}
                          onChange={(e) =>
                            setCropRegions((prev) =>
                              prev.map((r, i) =>
                                i === selectedCropIndex ? { ...r, id: e.target.value } : r,
                              ),
                            )
                          }
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-400">Category</label>
                        <select
                          value={selectedCrop.category}
                          onChange={(e) =>
                            setCropRegions((prev) =>
                              prev.map((r, i) =>
                                i === selectedCropIndex
                                  ? { ...r, category: e.target.value as 'character' | 'prop' }
                                  : r,
                              ),
                            )
                          }
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
                        >
                          <option value="character">Character</option>
                          <option value="prop">Prop</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400">Display Label</label>
                      <input
                        type="text"
                        value={selectedCrop.label}
                        onChange={(e) =>
                          setCropRegions((prev) =>
                            prev.map((r, i) =>
                              i === selectedCropIndex ? { ...r, label: e.target.value } : r,
                            ),
                          )
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleRunMultiCrop(false)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Save All to Vault</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleRunMultiCrop(true)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Send to MP4 Studio</span>
                  </button>
                </div>

                {multiOutputs.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-3">
                    {multiOutputs.map((out) => (
                      <div key={out.id} className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-1.5">
                        <img
                          src={out.mediaDataUri}
                          alt={out.label}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 rounded object-contain"
                        />
                        <span className="text-[11px] text-zinc-300">{out.id}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {mode === 'parallax_scene' && (
              <>
                <h3 className="text-sm font-semibold text-zinc-100">Full-Scene 2.5D Depth Split</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rig-scene-id" className="block text-[11px] text-zinc-400">
                      Background Ref ID
                    </label>
                    <input
                      id="rig-scene-id"
                      type="text"
                      value={sceneId}
                      onChange={(e) => setSceneId(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="rig-scene-label" className="block text-[11px] text-zinc-400">
                      Scene Name
                    </label>
                    <input
                      id="rig-scene-label"
                      type="text"
                      value={sceneLabel}
                      onChange={(e) => setSceneLabel(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100"
                    />
                  </div>
                </div>

                <div className="space-y-3 border-t border-zinc-800 pt-3 tabular-nums">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Far Horizon Split</span>
                      <span>{Math.round(skySplit * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={60}
                      value={Math.round(skySplit * 100)}
                      onChange={(e) => {
                        const next = Number(e.target.value) / 100;
                        setSkySplit(next);
                        if (fgSplit < next + 0.14) setFgSplit(Math.min(0.92, next + 0.14));
                      }}
                      className="mt-1 w-full accent-sky-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Foreground Ground Split</span>
                      <span>{Math.round(fgSplit * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={45}
                      max={90}
                      value={Math.round(fgSplit * 100)}
                      onChange={(e) => {
                        const next = Number(e.target.value) / 100;
                        setFgSplit(Math.max(skySplit + 0.12, next));
                      }}
                      className="mt-1 w-full accent-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleRunParallaxSplit(false)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Save 2.5D Scene</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyMessage)}
                    onClick={() => void handleRunParallaxSplit(true)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Open in MP4 Studio</span>
                  </button>
                </div>

                {parallaxOutput && (
                  <p className="border-t border-zinc-800 pt-2 text-[11px] text-emerald-300 tabular-nums">
                    Split ready: 3 layers (far 0.15x · mid 0.55x · fg 0.95x) · {Math.round(parallaxOutput.approxBytes / 1024)} KB
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* Mode 4: Dedicated Image-to-Video Storyboard v1 Pipeline */
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left: JSON Input */}
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-100">
                Storyboard JSON (omniflow-image-storyboard-v1)
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={storyboardJsonInputRef}
                  type="file"
                  multiple
                  onChange={handleUploadStoryboardJson}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyAiStoryboardPrompt()}
                  title="Copy prompt for Gemini, ChatGPT, or Claude to generate omniflow-image-storyboard-v1 JSON + matching slotId.png image prompts"
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    copiedPrompt
                      ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                      : 'border-violet-500/50 bg-violet-500/15 text-violet-200 hover:border-violet-400/75 hover:bg-violet-500/25'
                  }`}
                >
                  {copiedPrompt ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                  )}
                  <span>{copiedPrompt ? 'Copied!' : 'Copy AI Storyboard Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => storyboardJsonInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-zinc-800 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStoryboardText(createSampleImageStoryboardV1Json());
                    setSlotFilesBySlotId({});
                    setSlotRigsBySlotId({});
                    setNotice({ kind: 'success', text: 'Sample omniflow-image-storyboard-v1 loaded.' });
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>Sample JSON</span>
                </button>
              </div>
            </div>

            {copiedPrompt && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-3 py-2 text-xs font-medium text-emerald-200"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>Copied! Paste into Gemini, ChatGPT, or Claude to generate JSON + slotId.png images.</span>
              </div>
            )}

            <textarea
              value={storyboardText}
              onChange={(e) => setStoryboardText(e.target.value)}
              rows={15}
              spellCheck={false}
              aria-label="Image Storyboard JSON v1"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
            />

            {!storyboardValidation.ok && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/25 p-2.5 text-xs text-red-200">
                {storyboardValidation.errors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            )}
            {storyboardValidation.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5 text-[11px] text-amber-200">
                {storyboardValidation.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}
          </div>

          {/* Right: Slot Matching Checklist + Build CTA */}
          <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Image Slots ({storyboardValidation.doc?.imageSlots.length ?? 0})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Drop all matching AI images at once or attach each slot individually
                </p>
              </div>
              <input
                ref={batchImagesInputRef}
                type="file"
                multiple
                onChange={handleBatchSlotImagesUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={Boolean(busyMessage)}
                onClick={() => batchImagesInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-zinc-800 px-3 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Batch Match Images</span>
              </button>
            </div>

            {storyboardStatus && (
              <div
                role="status"
                aria-live="polite"
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  storyboardStatus.kind === 'error'
                    ? 'border-red-500/40 bg-red-950/25 text-red-200'
                    : storyboardStatus.kind === 'info'
                      ? 'border-sky-500/40 bg-sky-950/25 text-sky-200'
                      : 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                }`}
              >
                <span className="min-w-0">{storyboardStatus.text}</span>
                <button
                  type="button"
                  onClick={() => setStoryboardStatus(null)}
                  className="shrink-0 text-[11px] text-zinc-400 hover:text-zinc-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {pendingSlotImages.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                <span className="min-w-0 truncate">
                  Queued ({pendingSlotImages.length}): {pendingSlotImages.map((f) => f.name).join(', ')} — waiting for matching JSON v1
                </span>
                <button
                  type="button"
                  onClick={() => setPendingSlotImages([])}
                  className="shrink-0 text-amber-300 underline hover:text-amber-100"
                >
                  Clear
                </button>
              </div>
            )}

            {storyboardValidation.doc ? (
              <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {storyboardValidation.doc.imageSlots.map((slot) => {
                  const matchedRig = slotRigsBySlotId[slot.slotId];
                  const matchedFile = slotFilesBySlotId[slot.slotId];
                  return (
                    <div
                      key={slot.slotId}
                      className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-zinc-100 truncate">
                            {slot.label || slot.slotId}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-400">{slot.type}</span>
                          {matchedRig && (
                            <>
                              <span className="text-zinc-500">·</span>
                              <span className="inline-flex items-center gap-1 text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Matched
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate">
                          ID: {slot.slotId}
                          {matchedFile ? ` · ${matchedFile.name}` : ' · Optional upload (offline demo rig ready)'}
                        </p>
                        {slot.prompt && (
                          <p className="text-[11px] text-zinc-500 line-clamp-2">{slot.prompt}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {matchedRig?.mediaDataUri && (
                          <img
                            src={matchedRig.mediaDataUri}
                            alt={slot.slotId}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded border border-zinc-800 object-contain"
                          />
                        )}
                        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap">
                          <Upload className="h-3 w-3" />
                          <span>{matchedRig ? 'Replace' : 'Attach'}</span>
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => {
                              const input = e.currentTarget;
                              try {
                                const f = input.files?.[0];
                                if (f) void handleSingleSlotFileUpload(slot, f);
                              } finally {
                                input.value = '';
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-400">Load valid storyboard JSON to inspect slots.</p>
            )}

            <button
              type="button"
              disabled={!storyboardValidation.ok || Boolean(busyMessage)}
              onClick={() => void handleBuildStoryboardToMp4Studio()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Film className="h-4 w-4" />
              <span>
                Build v5 Blueprint ({storyboardValidation.doc?.shots.length ?? 0} shots) &amp; Open in MP4 Studio
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Shared Vault Linked Strip */}
      <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Shared Rig Vault ({vaultItems.length})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Any rig saved here automatically syncs into MP4 Studio&apos;s 1-Tap Rig Picker
            </p>
          </div>
        </div>

        {vaultItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 px-4 py-6 text-center text-xs text-zinc-400">
            No custom rigs saved yet. Upload an image above and tap Save to Vault, or build a Storyboard v1 project.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {vaultItems.map((item) => {
              const firstMedia = item.mediaDeps
                ? Object.values(item.mediaDeps)[0]
                : undefined;
              const thumbSrc =
                typeof firstMedia === 'string'
                  ? firstMedia
                  : firstMedia?.dataUri || firstMedia?.svg || firstMedia?.url;
              return (
                <div
                  key={item.compositeKey}
                  className="flex items-center justify-between gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950 p-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={item.label}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 shrink-0 rounded border border-zinc-800 bg-zinc-900 object-contain"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-zinc-800 bg-zinc-900 text-xs text-zinc-500">
                        Rig
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-100">{item.label}</p>
                      <p className="truncate text-[11px] text-zinc-400 tabular-nums">
                        {CATEGORY_LABEL[item.category]} · {item.id}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSendVaultItemToMp4Studio(item)}
                      className="min-h-[36px] rounded-lg bg-zinc-800 px-2.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 whitespace-nowrap"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete '${item.label}'`}
                      onClick={() => void deleteCustomAssetVaultItem(item.compositeKey)}
                      className="min-h-[36px] rounded-lg p-2 text-zinc-400 hover:text-red-400"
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
    </div>
  );
}
