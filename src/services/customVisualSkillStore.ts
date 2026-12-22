import {
  CustomMotionPreset,
  CustomParticleStyle,
  SceneLayoutMode,
} from './mp4DirectorService';

export interface CustomUploadedGraphic {
  id: string;
  name: string;
  dataUrl: string;
  mimeType: 'image/svg+xml' | 'image/png' | 'image/webp' | 'image/jpeg';
  motionPreset: CustomMotionPreset;
  triggerKeywords: string[];
  scale: number;
  opacity: number;
  createdAt: string;
}

export interface CustomVisualSkillProfile {
  id: string;
  name: string;
  sourceFileName: string;
  description: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  glowColor: string;
  particles: CustomParticleStyle;
  zoomIntensity: number;
  motionSpeed: number;
  defaultLayoutMode?: SceneLayoutMode;
  preferredMotionPreset: CustomMotionPreset;
  triggerKeywords: string[];
  createdAt: string;
}

const DB_NAME = 'omniflow_mp4_visual_skills_db_v1';
const DB_VERSION = 1;
const STORE_GRAPHICS = 'custom_graphics';
const STORE_SKILLS = 'visual_skills';
const STORAGE_ACTIVE_SKILL_KEY = 'omniflow_active_visual_skill_id_v1';
export const CUSTOM_VISUAL_SKILLS_CHANGED_EVENT = 'omniflow:custom-visual-skills-changed';

function openVisualSkillsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_GRAPHICS)) {
        db.createObjectStore(STORE_GRAPHICS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SKILLS)) {
        db.createObjectStore(STORE_SKILLS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open visual skills IndexedDB'));
  });
}

function notifyVisualSkillsChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CUSTOM_VISUAL_SKILLS_CHANGED_EVENT));
    }
  } catch {
    // ignore
  }
}

/**
 * Strictly sanitizes AI-generated or user-uploaded SVG markup before encoding
 * into a data URL for Canvas 2D / Image rendering.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = String(rawSvg || '').trim();
  const svgMatch = trimmed.match(/<svg[\s\S]*?<\/svg>/i);
  let clean = svgMatch ? svgMatch[0] : trimmed;
  if (!/<svg[\s>]/i.test(clean)) {
    return '';
  }

  // Strip dangerous tags completely
  clean = clean
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/<link[\s\S]*?>/gi, '')
    .replace(/<style[\s\S]*?@import[\s\S]*?<\/style>/gi, '');

  // Strip inline JS event handlers (onload, onclick, onerror, etc.)
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript: / data:text/html / external http(s) hrefs
  clean = clean.replace(
    /\s(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:text|https?:|\/\/)[^"]*"|'\s*(?:javascript:|data:text|https?:|\/\/)[^']*')/gi,
    '',
  );
  clean = clean.replace(/url\(\s*['"]?\s*(?:javascript:|https?:|\/\/)[^)]*\)/gi, 'none');

  // Ensure XMLNS and viewBox exist so Image/Canvas draws cleanly at any scale
  clean = clean.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    let nextAttrs = attrs || '';
    if (!/\bxmlns\s*=/i.test(nextAttrs)) {
      nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/\bviewBox\s*=/i.test(nextAttrs)) {
      nextAttrs += ' viewBox="0 0 240 240"';
    }
    return `<svg${nextAttrs}>`;
  });

  // Cap pathological SVG sizes at 120KB
  if (clean.length > 120_000) {
    return '';
  }
  return clean;
}

export function svgToSafeDataUrl(rawSvg: string): string {
  const sanitized = sanitizeSvgMarkup(rawSvg);
  if (!sanitized) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitized)}`;
}

/**
 * Downscales uploaded PNG/WebP graphics to maxDim (default 1024px) to protect
 * mobile RAM, Auto-Memory Guard, and JSON Vault backup sizes.
 */
export async function processUploadedGraphicFile(
  file: File,
  maxDim = 1024,
): Promise<{
  dataUrl: string;
  mimeType: CustomUploadedGraphic['mimeType'];
}> {
  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');

  if (isSvg) {
    const rawText = await file.text();
    const safeUrl = svgToSafeDataUrl(rawText);
    if (!safeUrl) {
      throw new Error('Invalid or empty SVG file. Please upload a valid .svg graphic.');
    }
    return { dataUrl: safeUrl, mimeType: 'image/svg+xml' };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Downscale via offscreen canvas if larger than maxDim
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode uploaded graphic image'));
    el.src = rawDataUrl;
  });

  const w = img.naturalWidth || img.width || 512;
  const h = img.naturalHeight || img.height || 512;
  const targetMime: CustomUploadedGraphic['mimeType'] =
    file.type === 'image/webp' || lowerName.endsWith('.webp')
      ? 'image/webp'
      : file.type === 'image/jpeg' || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
        ? 'image/jpeg'
        : 'image/png';

  if (w <= maxDim && h <= maxDim && rawDataUrl.length < 900_000) {
    return { dataUrl: rawDataUrl, mimeType: targetMime };
  }

  const scale = Math.min(maxDim / w, maxDim / h, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, Math.round(w * scale));
  canvas.height = Math.max(64, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl, mimeType: targetMime };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const outMime = targetMime === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  const outUrl = canvas.toDataURL(outMime, 0.88);
  return {
    dataUrl: outUrl.startsWith('data:image/') ? outUrl : canvas.toDataURL('image/png'),
    mimeType: outUrl.startsWith('data:image/webp')
      ? 'image/webp'
      : outUrl.startsWith('data:image/jpeg')
        ? 'image/jpeg'
        : 'image/png',
  };
}

// ---------- Custom Graphics IndexedDB CRUD ----------

export async function loadCustomGraphics(): Promise<CustomUploadedGraphic[]> {
  try {
    const db = await openVisualSkillsDb();
    const items = await new Promise<CustomUploadedGraphic[]>((resolve, reject) => {
      const tx = db.transaction(STORE_GRAPHICS, 'readonly');
      const req = tx.objectStore(STORE_GRAPHICS).getAll();
      req.onsuccess = () => resolve((req.result as CustomUploadedGraphic[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function saveCustomGraphic(
  graphic: CustomUploadedGraphic,
): Promise<CustomUploadedGraphic[]> {
  try {
    const db = await openVisualSkillsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GRAPHICS, 'readwrite');
      tx.objectStore(STORE_GRAPHICS).put(graphic);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyVisualSkillsChanged();
  } catch {
    // ignore storage error
  }
  return loadCustomGraphics();
}

export async function deleteCustomGraphic(id: string): Promise<CustomUploadedGraphic[]> {
  try {
    const db = await openVisualSkillsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GRAPHICS, 'readwrite');
      tx.objectStore(STORE_GRAPHICS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyVisualSkillsChanged();
  } catch {
    // ignore
  }
  return loadCustomGraphics();
}

// ---------- Visual Skill Profiles IndexedDB CRUD ----------

export async function loadVisualSkillProfiles(): Promise<CustomVisualSkillProfile[]> {
  try {
    const db = await openVisualSkillsDb();
    const items = await new Promise<CustomVisualSkillProfile[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SKILLS, 'readonly');
      const req = tx.objectStore(STORE_SKILLS).getAll();
      req.onsuccess = () => resolve((req.result as CustomVisualSkillProfile[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function saveVisualSkillProfile(
  profile: CustomVisualSkillProfile,
): Promise<CustomVisualSkillProfile[]> {
  try {
    const db = await openVisualSkillsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SKILLS, 'readwrite');
      tx.objectStore(STORE_SKILLS).put(profile);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyVisualSkillsChanged();
  } catch {
    // ignore
  }
  return loadVisualSkillProfiles();
}

export async function deleteVisualSkillProfile(id: string): Promise<CustomVisualSkillProfile[]> {
  try {
    const db = await openVisualSkillsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SKILLS, 'readwrite');
      tx.objectStore(STORE_SKILLS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    if (loadActiveVisualSkillId() === id) {
      saveActiveVisualSkillId(null);
    }
    notifyVisualSkillsChanged();
  } catch {
    // ignore
  }
  return loadVisualSkillProfiles();
}

export async function replaceAllCustomVisualsAndSkills(params: {
  customGraphics?: CustomUploadedGraphic[];
  visualSkills?: CustomVisualSkillProfile[];
}): Promise<{ restoredGraphics: number; restoredSkills: number }> {
  let restoredGraphics = 0;
  let restoredSkills = 0;
  try {
    const db = await openVisualSkillsDb();
    if (Array.isArray(params.customGraphics) && params.customGraphics.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_GRAPHICS, 'readwrite');
        const store = tx.objectStore(STORE_GRAPHICS);
        for (const item of params.customGraphics!) {
          if (item && item.id && item.dataUrl) {
            store.put(item);
            restoredGraphics += 1;
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    if (Array.isArray(params.visualSkills) && params.visualSkills.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_SKILLS, 'readwrite');
        const store = tx.objectStore(STORE_SKILLS);
        for (const item of params.visualSkills!) {
          if (item && item.id && item.name) {
            store.put(item);
            restoredSkills += 1;
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    db.close();
    notifyVisualSkillsChanged();
  } catch {
    // ignore
  }
  return { restoredGraphics, restoredSkills };
}

export function loadActiveVisualSkillId(): string | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_ACTIVE_SKILL_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveActiveVisualSkillId(id: string | null): void {
  try {
    if (!id) {
      window.localStorage.removeItem(STORAGE_ACTIVE_SKILL_KEY);
    } else {
      window.localStorage.setItem(STORAGE_ACTIVE_SKILL_KEY, id);
    }
    notifyVisualSkillsChanged();
  } catch {
    // ignore
  }
}

/**
 * Matches a shot's Hindi/English text against uploaded custom graphics' triggerKeywords.
 */
export function matchCustomGraphicForShotText(
  shotText: string,
  graphics: CustomUploadedGraphic[] | undefined,
  explicitGraphicId?: string,
): CustomUploadedGraphic | null {
  if (!graphics || graphics.length === 0) return null;
  if (explicitGraphicId) {
    const explicit = graphics.find((g) => g.id === explicitGraphicId);
    if (explicit) return explicit;
  }
  const haystack = String(shotText || '').toLowerCase();
  if (!haystack.trim()) return null;

  for (const g of graphics) {
    if (!Array.isArray(g.triggerKeywords) || g.triggerKeywords.length === 0) continue;
    for (const kw of g.triggerKeywords) {
      const cleanKw = String(kw || '').trim().toLowerCase();
      if (cleanKw.length >= 2 && haystack.includes(cleanKw)) {
        return g;
      }
    }
  }
  return null;
}

export function parseTriggerKeywordsInput(raw: string): string[] {
  return Array.from(
    new Set(
      String(raw || '')
        .split(/[,|\n;]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2),
    ),
  ).slice(0, 16);
}
