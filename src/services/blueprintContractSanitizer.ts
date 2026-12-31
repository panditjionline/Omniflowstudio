/**
 * OmniFlow Two-Layer Un-Bypassable AI Control & Post-Import Blueprint Sanitizer
 *
 * Layer 1: Compact, self-enforcing `_aiStrictContract` embedded at the top of every
 *          exported, saved, or generated OmniFlow Blueprint JSON (safely ignored during rendering).
 * Layer 2: Deterministic `sanitizeAndNormalizeBlueprint(doc, options)` guardrail run automatically
 *          on upload, paste, import, AI patch, local compilation, and pre-render so malformed AI
 *          or manual edits never break spatial lanes, facial Z-order, captions, or MP4 rendering.
 *
 * Also manages the shared `Offline / Local-Only Mode` toggle state across Pro Mode & MP4 Studio.
 */

import {
  isEmptyOrPunctuationOnlyDialogue,
  normalizeDevanagariDigits,
  type BlueprintAssetLibrary,
  type BlueprintCharacterSpec,
  type BlueprintCustomShape,
  type BlueprintCustomShapePartRole,
  type BlueprintPropSpec,
  type BlueprintShotSpec,
  type BlueprintSpeechBubbleSpec,
  type NormalizedStoryboardDoc,
  type RenderAspectRatio,
  type StoryboardSceneItem,
} from './mp4DirectorService';
import { stripJsonAndSchemaArtifacts } from './ttsService';
import { expandWebgl3dAssetRefs } from './addons/webgl3d/model3dAssetExpander';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  clampUnifiedCharScale,
  createCompactAiBuilderContract,
  deriveNarrationFromDialogueTurns,
  normalizeBlueprint,
  stripOutOfBoundsNegativeYPolygons,
} from './blueprintSchemaValidator';
import {
  ensureRemixSafeLocalStorageMigration,
  STUDIO_REMIX_SAFE_DEFAULTS,
} from '../data/creatorPresets';

import {
  findKeyInMapCaseInsensitive,
  mergeVaultIntoAssetLibrary,
} from './customAssetVaultService';
import { collectBlueprintImportGuardrailWarnings } from './blueprintGuardrails';
import {
  applyDirectorEmotionToCharacter,
  expandDirectorHorsesAndCrowdOnShot,
  wireDirectorHoldingPropOnShot,
} from './parametricSynthesisEngine';

export { normalizeBlueprint };

/**
 * Normalizes a character or prop `speechBubble` field (plain string or structured spec)
 * and scrubs any raw JSON/schema artifacts cleanly.
 */
export function normalizeSpeechBubbleSpec(raw: unknown): BlueprintSpeechBubbleSpec | undefined {
  if (typeof raw === 'string') {
    const cleaned = normalizeDevanagariDigits(stripJsonAndSchemaArtifacts(raw).trim()).slice(0, 140);
    return cleaned ? { text: cleaned, style: 'speech', placement: 'auto' } : undefined;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const rawText = typeof rec.text === 'string' ? rec.text : typeof rec.label === 'string' ? rec.label : '';
  const cleaned = normalizeDevanagariDigits(stripJsonAndSchemaArtifacts(rawText).trim()).slice(0, 140);
  if (!cleaned) return undefined;
  const rawStyle = String(rec.style ?? '').trim().toLowerCase();
  const style: BlueprintSpeechBubbleSpec['style'] =
    rawStyle === 'thought' || rawStyle === 'shout' || rawStyle === 'speech' ? rawStyle : 'speech';
  const rawPlace = String(rec.placement ?? rec.position ?? '').trim().toLowerCase();
  const placement: BlueprintSpeechBubbleSpec['placement'] =
    rawPlace === 'above' || rawPlace === 'left' || rawPlace === 'right' || rawPlace === 'auto'
      ? rawPlace
      : 'auto';
  const colorOk = (v: unknown): string | undefined =>
    typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([^)]+\))$/i.test(v.trim()) ? v.trim() : undefined;
  const bgColor = colorOk(rec.bgColor);
  const textColor = colorOk(rec.textColor);
  const borderColor = colorOk(rec.borderColor);
  return {
    text: cleaned,
    style,
    placement,
    ...(bgColor ? { bgColor } : {}),
    ...(textColor ? { textColor } : {}),
    ...(borderColor ? { borderColor } : {}),
  };
}

/**
 * Normalizes a plain key or JSON-Pointer `$ref` string (e.g. `#/assetLibrary/characters/hero_1`,
 * `characters/hero_1`, or `hero_1`) into a clean assetLibrary lookup key.
 */
export function normalizeAssetRefKey(rawRef: unknown): string | undefined {
  if (typeof rawRef !== 'string') return undefined;
  let cleaned = rawRef.trim();
  if (!cleaned) return undefined;
  cleaned = cleaned
    .replace(/^#\//, '')
    .replace(/^assetLibrary[/.]/i, '')
    .replace(/^(backgrounds|characters|props)[/.]/i, '')
    .trim();
  return cleaned ? cleaned.slice(0, 64) : undefined;
}

/**
 * Expands root-level `assetLibrary` (`$ref` / `assetRef` / `backgroundAssetRef` / `backgroundRef`)
 * onto shots cleanly while letting per-shot overrides (`x`, `y`, `scale`, `action`, extra shapes/layers)
 * win and keeping custom geometry strictly prioritized over preset fallbacks.
 */
export function resolveBlueprintAssetLibraryShots(
  shots: BlueprintShotSpec[],
  assetLibrary?: BlueprintAssetLibrary,
): BlueprintShotSpec[] {
  if (!assetLibrary || !Array.isArray(shots) || shots.length === 0) return shots;
  return shots.map((shot) => {
    let nextShot: BlueprintShotSpec = { ...shot };

    // 1. Background asset reference (`backgroundAssetRef` | `backgroundRef` | `$ref`)
    const bgRefKey =
      normalizeAssetRefKey(nextShot.backgroundAssetRef) ||
      normalizeAssetRefKey(nextShot.backgroundRef) ||
      normalizeAssetRefKey(nextShot.$ref);
    const resolvedBgDef = bgRefKey
      ? findKeyInMapCaseInsensitive(assetLibrary.backgrounds, bgRefKey)
      : undefined;
    if (bgRefKey && resolvedBgDef) {
      const bgDef = resolvedBgDef;
      const libBgShapes = bgDef.backgroundShapes || [];
      const shotBgShapes = nextShot.backgroundShapes || [];
      const isNormalizedBgShapeList = (list: BlueprintShotSpec['backgroundShapes']): boolean => {
        if (!Array.isArray(list) || list.length === 0) return false;
        let maxAbs = 0;
        let maxDim = 0;
        for (const sh of list) {
          if (!sh) continue;
          const k = String(sh.kind || sh.type || (sh.d ? 'path' : sh.text ? 'text' : '')).toLowerCase();
          const xs = [sh.x, sh.cx, sh.x1, sh.x2].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
          const ys = [sh.y, sh.cy, sh.y1, sh.y2].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
          for (const v of [...xs, ...ys]) {
            if (v < -0.05) return false;
            maxAbs = Math.max(maxAbs, Math.abs(v));
          }
          const dimR = k === 'badge' || k === 'text' ? 0 : Math.abs(sh.outerRadius ?? sh.r ?? 0);
          maxDim = Math.max(maxDim, Math.abs(sh.w ?? 0), Math.abs(sh.h ?? 0), dimR);
        }
        return maxAbs <= 1.25 && maxDim <= 2.2;
      };
      const scaleNormShapesToPct = (list: NonNullable<BlueprintShotSpec['backgroundShapes']>) =>
        list.map((sh) => {
          const next = { ...sh };
          const k = String(next.kind || next.type || (next.d ? 'path' : next.text ? 'text' : '')).toLowerCase();
          if (typeof next.x === 'number') next.x = next.x * 100;
          if (typeof next.y === 'number') next.y = next.y * 100;
          if (typeof next.cx === 'number') next.cx = next.cx * 100;
          if (typeof next.cy === 'number') next.cy = next.cy * 100;
          if (typeof next.x1 === 'number') next.x1 = next.x1 * 100;
          if (typeof next.y1 === 'number') next.y1 = next.y1 * 100;
          if (typeof next.x2 === 'number') next.x2 = next.x2 * 100;
          if (typeof next.y2 === 'number') next.y2 = next.y2 * 100;
          if (typeof next.w === 'number') next.w = next.w * 100;
          if (typeof next.h === 'number') next.h = next.h * 100;
          if (typeof next.rx === 'number' && k !== 'badge' && k !== 'text') next.rx = next.rx * 100;
          if (typeof next.ry === 'number' && k !== 'badge' && k !== 'text') next.ry = next.ry * 100;
          if (typeof next.r === 'number' && k !== 'badge' && k !== 'text') next.r = next.r * 100;
          if (typeof next.outerRadius === 'number') next.outerRadius = next.outerRadius * 100;
          if (typeof next.innerRadius === 'number') next.innerRadius = next.innerRadius * 100;
          if (Array.isArray(next.points)) {
            next.points = next.points.map((pt) =>
              Array.isArray(pt) && pt.length >= 2
                ? [pt[0] * 100, pt[1] * 100] as [number, number]
                : pt && typeof pt === 'object' && 'x' in pt && 'y' in pt
                  ? { x: (pt as { x: number; y: number }).x * 100, y: (pt as { x: number; y: number }).y * 100 }
                  : pt,
            );
          }
          return next;
        });
      const libIsNorm =
        libBgShapes.length > 0 &&
        resolveBackgroundShapeCoordSpaceAndAnchor(
          libBgShapes as unknown as ReadonlyArray<Record<string, unknown>>,
          libBgShapes[0] as unknown as Record<string, unknown>,
        ).coordSpace === 'normalized' &&
        isNormalizedBgShapeList(libBgShapes);
      const shotIsNorm =
        shotBgShapes.length > 0 &&
        resolveBackgroundShapeCoordSpaceAndAnchor(
          shotBgShapes as unknown as ReadonlyArray<Record<string, unknown>>,
          shotBgShapes[0] as unknown as Record<string, unknown>,
        ).coordSpace === 'normalized' &&
        isNormalizedBgShapeList(shotBgShapes);
      const shouldUnifyToPct = libBgShapes.length > 0 && shotBgShapes.length > 0 && libIsNorm !== shotIsNorm;
      const normLibBgShapes = shouldUnifyToPct && libIsNorm ? scaleNormShapesToPct(libBgShapes) : libBgShapes;
      const normShotBgShapes = shouldUnifyToPct && shotIsNorm ? scaleNormShapesToPct(shotBgShapes) : shotBgShapes;
      const maxBgBudget = BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes;
      const keptShotBgShapes = normShotBgShapes.slice(0, maxBgBudget);
      const libBgBudget = Math.max(0, maxBgBudget - keptShotBgShapes.length);
      const rawMergedBgShapes = [
        ...normLibBgShapes.slice(0, libBgBudget),
        ...keptShotBgShapes,
      ];
      const mergedBgShapes = stripOutOfBoundsNegativeYPolygons(rawMergedBgShapes).shapes;
      const mergedLayers = [
        ...(bgDef.layers || []),
        ...(nextShot.layers || []),
      ]
        .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxLayersPerShot)
        .map((ly) =>
          ly && Array.isArray(ly.shapes)
            ? { ...ly, shapes: stripOutOfBoundsNegativeYPolygons(ly.shapes).shapes }
            : ly,
        );
      const shouldForceBlankCanvas =
        bgDef.background === 'blank_canvas' ||
        mergedBgShapes.length > 0 ||
        !nextShot.background;
      nextShot = {
        ...nextShot,
        backgroundAssetRef: bgRefKey,
        background: shouldForceBlankCanvas
          ? 'blank_canvas'
          : (nextShot.background || bgDef.background || 'blank_canvas'),
        ...(nextShot.canvasBaseColor || bgDef.canvasBaseColor
          ? { canvasBaseColor: nextShot.canvasBaseColor || bgDef.canvasBaseColor }
          : {}),
        ...(nextShot.canvasGradient || bgDef.canvasGradient
          ? { canvasGradient: nextShot.canvasGradient || bgDef.canvasGradient }
          : {}),
        ...(nextShot.skyTop || bgDef.skyTop ? { skyTop: nextShot.skyTop || bgDef.skyTop } : {}),
        ...(nextShot.skyBottom || bgDef.skyBottom ? { skyBottom: nextShot.skyBottom || bgDef.skyBottom } : {}),
        ...(nextShot.horizonColor || bgDef.horizonColor
          ? { horizonColor: nextShot.horizonColor || bgDef.horizonColor }
          : {}),
        ...(nextShot.groundColor || bgDef.groundColor
          ? { groundColor: nextShot.groundColor || bgDef.groundColor }
          : {}),
        ...(nextShot.sunPosition !== undefined || bgDef.sunPosition !== undefined
          ? { sunPosition: nextShot.sunPosition ?? bgDef.sunPosition }
          : {}),
        ...(nextShot.terrainStyle || bgDef.terrainStyle
          ? { terrainStyle: nextShot.terrainStyle || bgDef.terrainStyle }
          : {}),
        ...(nextShot.customScenePrompt || bgDef.customScenePrompt
          ? { customScenePrompt: nextShot.customScenePrompt || bgDef.customScenePrompt }
          : {}),
        ...(mergedBgShapes.length > 0 ? { backgroundShapes: mergedBgShapes } : {}),
        ...(mergedLayers.length > 0 ? { layers: mergedLayers } : {}),
      };
    }

    // 2. Character asset references (`assetRef` | `$ref` | `characterId`)
    if (Array.isArray(nextShot.characters) && nextShot.characters.length > 0 && assetLibrary.characters) {
      nextShot.characters = nextShot.characters.map((ch) => {
        const refKey =
          normalizeAssetRefKey(ch.assetRef) ||
          normalizeAssetRefKey(ch.$ref) ||
          normalizeAssetRefKey(ch.characterId) ||
          normalizeAssetRefKey(ch.id);
        const charDef = refKey
          ? findKeyInMapCaseInsensitive(assetLibrary.characters, refKey)
          : undefined;
        if (!charDef) return ch;
        const mergedAppearance =
          charDef.appearance || ch.appearance
            ? { ...(charDef.appearance || {}), ...(ch.appearance || {}) }
            : undefined;
        const resolvedCustomShapes =
          ch.customShapes && ch.customShapes.length > 0
            ? ch.customShapes
            : charDef.customShapes && charDef.customShapes.length > 0
              ? charDef.customShapes.map((s) => ({ ...s }))
              : undefined;
        const resolvedViews =
          ch.views || charDef.views
            ? {
                ...(charDef.views?.front?.length ? { front: charDef.views.front.map((s) => ({ ...s })) } : {}),
                ...(charDef.views?.side?.length ? { side: charDef.views.side.map((s) => ({ ...s })) } : {}),
                ...(charDef.views?.back?.length ? { back: charDef.views.back.map((s) => ({ ...s })) } : {}),
                ...(ch.views?.front?.length ? { front: ch.views.front } : {}),
                ...(ch.views?.side?.length ? { side: ch.views.side } : {}),
                ...(ch.views?.back?.length ? { back: ch.views.back } : {}),
              }
            : undefined;
        const hasResolvedViews = Boolean(
          resolvedViews && (resolvedViews.front?.length || resolvedViews.side?.length || resolvedViews.back?.length),
        );
        const resolvedPartKeyframes =
          ch.partKeyframes && ch.partKeyframes.length > 0
            ? ch.partKeyframes
            : charDef.partKeyframes && charDef.partKeyframes.length > 0
              ? charDef.partKeyframes.map((kf) => ({ ...kf }))
              : undefined;
        // Custom geometry from assetLibrary takes priority unless shot/char explicitly specifies a spriteUrl or library pose pack
        const hasExplicitSpritePack = Boolean(
          ch.spriteUrl ||
            ch.baseSpriteId ||
            ch.libraryPosePackId ||
            charDef.baseSpriteId ||
            charDef.libraryPosePackId,
        );
        const resolvedStyle =
          ((resolvedCustomShapes && resolvedCustomShapes.length > 0) || hasResolvedViews) &&
          !hasExplicitSpritePack
            ? (ch.style === 'custom' || !ch.style || charDef.style === 'custom' ? 'custom' : ch.style)
            : (ch.style || charDef.style);
        return {
          ...charDef,
          ...ch,
          assetRef: refKey,
          role: ch.role || charDef.role || 'educator',
          style: resolvedStyle || 'illustrated',
          ...(mergedAppearance ? { appearance: mergedAppearance } : {}),
          ...(resolvedCustomShapes ? { customShapes: resolvedCustomShapes } : {}),
          ...(hasResolvedViews ? { views: resolvedViews } : {}),
          ...(resolvedPartKeyframes ? { partKeyframes: resolvedPartKeyframes } : {}),
        };
      });
    }

    // 3. Prop asset references (`assetRef` | `$ref` | `propId`)
    if (Array.isArray(nextShot.props) && nextShot.props.length > 0 && assetLibrary.props) {
      nextShot.props = nextShot.props.map((prop) => {
        const refKey =
          normalizeAssetRefKey(prop.assetRef) ||
          normalizeAssetRefKey(prop.$ref) ||
          normalizeAssetRefKey(prop.propId) ||
          normalizeAssetRefKey(prop.id);
        const propDef = refKey
          ? findKeyInMapCaseInsensitive(assetLibrary.props, refKey)
          : undefined;
        if (!propDef) return prop;
        const resolvedCustomShapes =
          prop.customShapes && prop.customShapes.length > 0
            ? prop.customShapes
            : propDef.customShapes && propDef.customShapes.length > 0
              ? propDef.customShapes.map((s) => ({ ...s }))
              : undefined;
        const resolvedViews =
          prop.views || propDef.views
            ? {
                ...(propDef.views?.front?.length ? { front: propDef.views.front.map((s) => ({ ...s })) } : {}),
                ...(propDef.views?.side?.length ? { side: propDef.views.side.map((s) => ({ ...s })) } : {}),
                ...(propDef.views?.back?.length ? { back: propDef.views.back.map((s) => ({ ...s })) } : {}),
                ...(prop.views?.front?.length ? { front: prop.views.front } : {}),
                ...(prop.views?.side?.length ? { side: prop.views.side } : {}),
                ...(prop.views?.back?.length ? { back: prop.views.back } : {}),
              }
            : undefined;
        const hasResolvedViews = Boolean(
          resolvedViews && (resolvedViews.front?.length || resolvedViews.side?.length || resolvedViews.back?.length),
        );
        const resolvedPartKeyframes =
          prop.partKeyframes && prop.partKeyframes.length > 0
            ? prop.partKeyframes
            : propDef.partKeyframes && propDef.partKeyframes.length > 0
              ? propDef.partKeyframes.map((kf) => ({ ...kf }))
              : undefined;
        const resolvedType =
          ((resolvedCustomShapes && resolvedCustomShapes.length > 0) || hasResolvedViews) && prop.type !== 'kundali_wheel'
            ? 'custom'
            : propDef.type && (!prop.type || prop.type === 'custom')
              ? propDef.type
              : (prop.type || propDef.type || 'custom');
        return {
          ...propDef,
          ...prop,
          assetRef: refKey,
          type: resolvedType,
          ...(resolvedCustomShapes ? { customShapes: resolvedCustomShapes } : {}),
          ...(hasResolvedViews ? { views: resolvedViews } : {}),
          ...(resolvedPartKeyframes ? { partKeyframes: resolvedPartKeyframes } : {}),
        };
      });
    }

    // 4. Media asset references on `kind: "image"` shapes (`#/assetLibrary/media/<id>` or `media:<id>`)
    if (assetLibrary.media && Object.keys(assetLibrary.media).length > 0) {
      const mediaEntries = Object.entries(assetLibrary.media);
      const resolveMediaSrc = (raw?: string): string | undefined => {
        if (!raw || typeof raw !== 'string') return raw;
        const trimmed = raw.trim();
        const refMatch =
          trimmed.match(/^#\/assetLibrary\/media\/([^/\s]+)$/i) ||
          trimmed.match(/^media:([^\s]+)$/i);
        if (!refMatch) return raw;
        const key = refMatch[1];
        let entry = assetLibrary.media?.[key];
        if (!entry) {
          const lowerKey = key.toLowerCase();
          const matched = mediaEntries.find(([k]) => k.toLowerCase() === lowerKey);
          entry = matched ? matched[1] : undefined;
        }
        if (!entry) return raw;
        return typeof entry === 'string' ? entry : (entry.dataUri || entry.svg || entry.url || raw);
      };
      const mapShapeList = (list?: BlueprintCustomShape[], depth = 0): BlueprintCustomShape[] | undefined => {
        if (!Array.isArray(list) || list.length === 0 || depth > BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth) return list;
        return list.map((sh) => {
          const nextSrc = resolveMediaSrc(sh.src);
          const nextSheetSrc = sh.spriteSheet?.src ? resolveMediaSrc(sh.spriteSheet.src) : undefined;
          const nextSpriteSheet =
            sh.spriteSheet && nextSheetSrc !== sh.spriteSheet.src
              ? { ...sh.spriteSheet, src: nextSheetSrc }
              : sh.spriteSheet;
          const nextClip =
            depth < BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth && sh.clipChildren
              ? mapShapeList(sh.clipChildren, depth + 1)
              : undefined;
          const nextChildren =
            depth < BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth && sh.children
              ? mapShapeList(sh.children, depth + 1)
              : undefined;
          if (
            nextSrc === sh.src &&
            nextSpriteSheet === sh.spriteSheet &&
            !nextClip &&
            !nextChildren
          ) {
            return sh;
          }
          return {
            ...sh,
            ...(nextSrc !== undefined ? { src: nextSrc } : {}),
            ...(nextSpriteSheet !== undefined ? { spriteSheet: nextSpriteSheet } : {}),
            ...(nextClip ? { clipChildren: nextClip } : {}),
            ...(nextChildren ? { children: nextChildren } : {}),
          };
        });
      };
      const mapMultiViews = (views?: BlueprintCharacterSpec['views']) => {
        if (!views) return views;
        return {
          ...(views.front?.length ? { front: mapShapeList(views.front) } : {}),
          ...(views.side?.length ? { side: mapShapeList(views.side) } : {}),
          ...(views.back?.length ? { back: mapShapeList(views.back) } : {}),
        };
      };
      if (nextShot.backgroundShapes?.length) {
        nextShot.backgroundShapes = mapShapeList(nextShot.backgroundShapes);
      }
      if (nextShot.characters?.length) {
        nextShot.characters = nextShot.characters.map((ch) => {
          const nextSpriteUrl = ch.spriteUrl ? resolveMediaSrc(ch.spriteUrl) : ch.spriteUrl;
          const nextSheetSrc = ch.spriteSheet?.src ? resolveMediaSrc(ch.spriteSheet.src) : undefined;
          const nextSpriteSheet =
            ch.spriteSheet && nextSheetSrc !== ch.spriteSheet.src
              ? { ...ch.spriteSheet, src: nextSheetSrc }
              : ch.spriteSheet;
          return {
            ...ch,
            ...(nextSpriteUrl !== undefined ? { spriteUrl: nextSpriteUrl } : {}),
            ...(nextSpriteSheet !== undefined ? { spriteSheet: nextSpriteSheet } : {}),
            ...(ch.customShapes?.length ? { customShapes: mapShapeList(ch.customShapes) } : {}),
            ...(ch.views ? { views: mapMultiViews(ch.views) } : {}),
          };
        });
      }
      if (nextShot.props?.length) {
        nextShot.props = nextShot.props.map((pr) => {
          const nextSpriteUrl = pr.spriteUrl ? resolveMediaSrc(pr.spriteUrl) : pr.spriteUrl;
          const nextSheetSrc = pr.spriteSheet?.src ? resolveMediaSrc(pr.spriteSheet.src) : undefined;
          const nextSpriteSheet =
            pr.spriteSheet && nextSheetSrc !== pr.spriteSheet.src
              ? { ...pr.spriteSheet, src: nextSheetSrc }
              : pr.spriteSheet;
          return {
            ...pr,
            ...(nextSpriteUrl !== undefined ? { spriteUrl: nextSpriteUrl } : {}),
            ...(nextSpriteSheet !== undefined ? { spriteSheet: nextSpriteSheet } : {}),
            ...(pr.customShapes?.length ? { customShapes: mapShapeList(pr.customShapes) } : {}),
            ...(pr.views ? { views: mapMultiViews(pr.views) } : {}),
          };
        });
      }
      if (nextShot.layers?.length) {
        nextShot.layers = nextShot.layers.map((ly) => ({
          ...ly,
          ...(ly.imageUrl ? { imageUrl: resolveMediaSrc(ly.imageUrl) } : {}),
          ...(ly.shapes?.length ? { shapes: mapShapeList(ly.shapes) } : {}),
        }));
      }
    }

    // 5. Recursively resolve assetLibrary references inside `splitScreen.panels[]`
    if (nextShot.splitScreen && Array.isArray(nextShot.splitScreen.panels) && nextShot.splitScreen.panels.length > 0) {
      type SplitPanelItem = NonNullable<NonNullable<BlueprintShotSpec['splitScreen']>['panels']>[number];
      nextShot.splitScreen = {
        ...nextShot.splitScreen,
        panels: nextShot.splitScreen.panels.map((rawPanel) => {
          const panelAsShot: BlueprintShotSpec = {
            narration: nextShot.narration,
            ...(nextShot.emotion ? { emotion: nextShot.emotion } : {}),
            ...(rawPanel.background ? { background: rawPanel.background } : {}),
            ...(rawPanel.backgroundAssetRef ? { backgroundAssetRef: rawPanel.backgroundAssetRef } : {}),
            ...(rawPanel.canvasBaseColor ? { canvasBaseColor: rawPanel.canvasBaseColor } : {}),
            ...(rawPanel.canvasGradient ? { canvasGradient: rawPanel.canvasGradient } : {}),
            ...(rawPanel.backgroundShapes ? { backgroundShapes: rawPanel.backgroundShapes } : {}),
            ...(rawPanel.characters ? { characters: rawPanel.characters } : {}),
            ...(rawPanel.props ? { props: rawPanel.props } : {}),
            ...(rawPanel.layers ? { layers: rawPanel.layers } : {}),
          };
          const [resolvedPanelShot] = resolveBlueprintAssetLibraryShots([panelAsShot], assetLibrary);
          const nextPanel: SplitPanelItem = {
            ...rawPanel,
            ...(resolvedPanelShot.background ? { background: resolvedPanelShot.background } : {}),
            ...(resolvedPanelShot.backgroundAssetRef ? { backgroundAssetRef: resolvedPanelShot.backgroundAssetRef } : {}),
            ...(resolvedPanelShot.canvasBaseColor ? { canvasBaseColor: resolvedPanelShot.canvasBaseColor } : {}),
            ...(resolvedPanelShot.canvasGradient ? { canvasGradient: resolvedPanelShot.canvasGradient } : {}),
            ...(resolvedPanelShot.backgroundShapes ? { backgroundShapes: resolvedPanelShot.backgroundShapes } : {}),
            ...(resolvedPanelShot.characters ? { characters: resolvedPanelShot.characters } : {}),
            ...(resolvedPanelShot.props ? { props: resolvedPanelShot.props } : {}),
            ...(resolvedPanelShot.layers ? { layers: resolvedPanelShot.layers } : {}),
          };
          return nextPanel;
        }),
      };
    }

    if (Array.isArray(nextShot.characters) && nextShot.characters.length > 0) {
      nextShot.characters = nextShot.characters.map((ch) =>
        applyDirectorEmotionToCharacter(ch, nextShot.emotion),
      );
    }
    nextShot = wireDirectorHoldingPropOnShot(nextShot, assetLibrary);
    nextShot = expandDirectorHorsesAndCrowdOnShot(nextShot);

    // 6. Opt-in WebGL3D reusable model expansion (`assetLibrary.models3d` -> `meshes[].assetRef`)
    if (assetLibrary.models3d && typeof assetLibrary.models3d === 'object' && !Array.isArray(assetLibrary.models3d)) {
      const sRec = nextShot as unknown as Record<string, unknown>;
      const wKey = sRec.webgl3d !== undefined ? 'webgl3d' : sRec.scene3d !== undefined ? 'scene3d' : '';
      if (wKey && sRec[wKey] && typeof sRec[wKey] === 'object') {
        const exp = expandWebgl3dAssetRefs(sRec[wKey], assetLibrary.models3d as Record<string, unknown>, `$.shots.${wKey}`);
        if (exp.didExpand) {
          nextShot = { ...nextShot, [wKey]: exp.config } as BlueprintShotSpec;
        }
      }
    }

    return nextShot;
  });
}

export interface AiStrictContractSpec {
  version: 'omniflow-strict-contract-v1';
  schemaLock: {
    schemaVersion: 'omniflow-master-blueprint-v4';
    preserveFields: string[];
    rule: string;
  };
  spatialLanes: {
    aspect16x9: {
      twoCharactersX: [number, number];
      threeCharactersX: [number, number, number];
    };
    aspect9x16: {
      twoCharactersX: [number, number];
      threeCharactersX: [number, number, number];
    };
    safeXRange: [number, number];
    flyingSkyYRange: [number, number];
    propFaceRule: string;
  };
  facialZOrderLock: {
    order: string[];
    rule: string;
  };
  verbatimAudioCaptionLock: {
    paceWordsPerSec: [number, number];
    rule: string;
  };
  studioRigAndPrimitives?: {
    humanoid16Joints: string[];
    handPoses: string[];
    creatureRigTypes: string[];
    lightingControls: string[];
    proceduralPrimitives: string[];
    gravityAndFloating?: {
      defaultGravityRule: string;
      levitationOverride: string;
      groundedCharYRange: [number, number];
    };
    characterTurningAndAudio?: {
      facing: string[];
      turnDegRange: [number, number];
      turnActions: string[];
      hairStyles: string[];
      sfxPresets: string[];
      sfxVolumeRange: [number, number];
      voicePitchRange: [number, number];
      voiceRateRange: [number, number];
    };
    waterlineAndShoreGrounding?: {
      noStandingOnWaterRule: string;
      shoreBoatBridgeRule: string;
      inWaterSubmersionRule: string;
      divineWalkOnWaterOverride: string;
      waterActions: string[];
      waterCharacterFlags: string[];
    };
    framingAndLayering?: {
      autoFitHeightBand: string;
      safeAreaClampingRule: string;
      labelAndBubbleBindingRule: string;
      deterministicZIndexRule: string;
      entityFields: string[];
    };
    fxAndProps?: {
      ambientEffects: string[];
      heldProps: string[];
      particleShapes: string[];
      surfaceDeformModes: string[];
    };
  };
}

/**
 * Layer 1: Returns the compact, machine-and-LLM-readable `_aiStrictContract`
 * embedded at the top of exported, saved, and compiled OmniFlow JSON blueprints.
 */
export function createAiStrictContract(): AiStrictContractSpec {
  return {
    version: 'omniflow-strict-contract-v1',
    schemaLock: {
      schemaVersion: 'omniflow-master-blueprint-v4',
      preserveFields: ['shots[]', 'x', 'y', 'scale', 'customShapes', 'partRole', 'durationSec'],
      rule: 'Keep schemaVersion "omniflow-master-blueprint-v4" intact; NEVER drop existing shots[], x, y, scale, customShapes, partRole, or durationSec when editing or polishing.',
    },
    spatialLanes: {
      aspect16x9: {
        twoCharactersX: [0.25, 0.75],
        threeCharactersX: [0.18, 0.5, 0.82],
      },
      aspect9x16: {
        twoCharactersX: [0.26, 0.74],
        threeCharactersX: [0.19, 0.5, 0.81],
      },
      safeXRange: [0.12, 0.88],
      flyingSkyYRange: [0.22, 0.36],
      propFaceRule:
        'Keep non-enclosure props on layer:"behind_character" and never cross any character head/face box; reserve front_overlay strictly for enclosure props (car, suv, doorway, shop_counter).',
    },
    facialZOrderLock: {
      order: ['head', 'decor', 'eyebrows', 'eyes', 'mouth'],
      rule: 'In customShapes, render head base first, eyebrows/eyes next, and mouth strictly last; never draw vertical lines or torso/crown shapes across the center face box.',
    },
    verbatimAudioCaptionLock: {
      paceWordsPerSec: [2.4, 2.8],
      rule: 'Keep narration and caption 100% aligned in natural spoken language with zero raw JSON keys, braces, or technical tags, paced at ~2.4–2.8 words/sec so durationSec matches speech length.',
    },
    studioRigAndPrimitives: {
      humanoid16Joints: [
        'waistDeg',
        'chestDeg',
        'neckDeg',
        'headTiltDeg',
        'leftArmDeg',
        'rightArmDeg',
        'leftWristDeg',
        'rightWristDeg',
        'leftKneeDeg',
        'rightKneeDeg',
        'leftAnkleDeg',
        'rightAnkleDeg',
      ],
      handPoses: [
        'open_palm',
        'pointing_finger',
        'relaxed',
        'fist',
        'namaste',
        'thumbs_up',
        'pinch_explain',
      ],
      creatureRigTypes: ['humanoid', 'quadruped', 'avian', 'serpentine'],
      lightingControls: ['rimLightIntensity', 'shadowOpacity', 'depthHaze'],
      proceduralPrimitives: [
        'clipMask+clipChildren',
        'kind:connector(fromId,toId,connectorStyle)',
        'particleEmitters[]',
        'surfaceDeform(liquid|cloth|flame)',
        'physics(squashStretch,bounceDamping)',
      ],
      gravityAndFloating: {
        defaultGravityRule:
          'Heavy/world props (rock, mountain, tree, house, car, suv, bike, table, bed, shop_counter, doorway, grounded customShapes) default to gravity: true and lock their bottom base cleanly onto footY with a single flush contact shadow.',
        levitationOverride:
          'Set floating: true (or gravity: false, action: "flying" | "jumping", or explicit sky/upward fromY->toY) to temporarily disable ground-locking for intentional airborne flight, jumping arcs, or levitating props.',
        groundedCharYRange: [0.78, 0.88],
      },
      characterTurningAndAudio: {
        facing: ['front', 'left', 'right', 'back'],
        turnDegRange: [-180, 180],
        turnActions: ['turning', 'spinning', 'jumping'],
        hairStyles: ['short', 'medium', 'spiky', 'long', 'bun', 'ponytail', 'two_braids', 'curly', 'bald', 'turban', 'traditional_shikha'],
        sfxPresets: ['temple_bell', 'thunder', 'whoosh', 'sword', 'wind', 'sparkle', 'footsteps', 'none'],
        sfxVolumeRange: [0, 1],
        voicePitchRange: [BLUEPRINT_CONTRACT_BOUNDS.voicePitch.min, BLUEPRINT_CONTRACT_BOUNDS.voicePitch.max],
        voiceRateRange: [BLUEPRINT_CONTRACT_BOUNDS.voiceRate.min, BLUEPRINT_CONTRACT_BOUNDS.voiceRate.max],
      },
      waterlineAndShoreGrounding: {
        noStandingOnWaterRule:
          'Whenever a scene contains a water body (river, lake, ocean, pond, or a surfaceDeform:"liquid" layer), ground characters (gender:"male"|"female") and land props must NOT stand on top of open water by default.',
        shoreBoatBridgeRule:
          'Auto-snap standing or walking characters and land props onto the dry shore/bank ground zone or onto a boat/bridge prop when present in the scene.',
        inWaterSubmersionRule:
          'Set inWater: true or action: "swimming" for characters inside water so the renderer clips/occludes the lower body cleanly below the animated waterline wave with concentric water-ripple rings around the waist/chest.',
        divineWalkOnWaterOverride:
          'Allow standing or hovering directly above open water ONLY when explicitly flagged with walkOnWater: true or floating: true in JSON.',
        waterActions: ['swimming'],
        waterCharacterFlags: ['inWater', 'walkOnWater', 'floating'],
      },
      framingAndLayering: {
        autoFitHeightBand:
          'Grounded solo characters auto-frame cleanly inside 48%–58% of viewport height (44%–52% for duos, 36%–44% for trios) while strictly fitting custom crowns/shapes beneath top HUD & above bottom captions (set autoFit: false only to opt out).',
        safeAreaClampingRule:
          'Keep characters, static props, name pills, prop labels, and speech bubbles strictly inside aspect-aware 9:16 & 16:9 safe margins so edges, top HUD, and bottom karaoke captions never clip subjects.',
        labelAndBubbleBindingRule:
          'Use character/prop speechBubble (string or { text, style:"speech"|"thought"|"shout", placement }) or layer attachTo:"<characterId|propId>" so labels and dialogue bubbles anchor directly to their subject with automatic pairwise collision avoidance.',
        deterministicZIndexRule:
          'Use optional numeric zIndex (-100..200) on characters and props for exact interleaving; defaults sort deterministically as rear scenic (-20) -> behind_character props (-10) -> characters (back:10, mid:25, front:40, tie-broken by footY) -> front_overlay (+60) -> unified annotations.',
        entityFields: [
          'zIndex',
          'speechBubble',
          'attachTo',
          'offsetX',
          'offsetY',
          'autoFit',
          'hideNamePill',
          'showNamePill',
          'namePillPosition',
        ],
      },
      fxAndProps: {
        ambientEffects: [
          'none',
          'sun_dust',
          'rain',
          'snow',
          'sparks',
          'petals',
          'speed_lines',
          'flower_shower',
          'lightning',
          'fireflies',
          'divine_aura',
          'confetti',
          'mist',
        ],
        heldProps: [
          'none',
          'phone',
          'book',
          'laptop',
          'bag',
          'mic',
          'stick',
          'tool',
          'sword',
          'trishul',
          'bow',
          'shield',
          'diya',
          'lotus',
          'wand',
        ],
        particleShapes: [
          'circle',
          'ellipse',
          'star',
          'leaf',
          'petal',
          'spark',
          'bubble',
          'polygon',
          'flower',
          'confetti',
          'ember',
          'snowflake',
          'heart',
        ],
        surfaceDeformModes: ['liquid', 'cloth', 'flame'],
      },
    },
  };
}

// ============================================================================
// Shared Offline / Local-Only Mode State (Zero Internet / Zero API Key)
// ============================================================================

const STORAGE_OFFLINE_LOCAL_ONLY_KEY = 'omniflow_offline_local_only_mode_v1';
export const OFFLINE_LOCAL_ONLY_CHANGED_EVENT = 'omniflow:offline-local-only-changed';

export function loadOfflineLocalOnlyMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_OFFLINE_LOCAL_ONLY_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveOfflineLocalOnlyMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_OFFLINE_LOCAL_ONLY_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(
      new CustomEvent(OFFLINE_LOCAL_ONLY_CHANGED_EVENT, { detail: { enabled } }),
    );
  } catch {
    // ignore storage errors
  }
}

// ============================================================================
// Shared Auto-Fix & Guardrail JSON Mode State (ON = Auto-Fix, OFF = Strict Untouched)
// ============================================================================

const STORAGE_AUTO_FIX_JSON_KEY = 'omniflow_auto_fix_sanitize_json_v1';
export const AUTO_FIX_JSON_CHANGED_EVENT = 'omniflow:auto-fix-json-changed';

export function loadAutoFixSanitizeJsonMode(): boolean {
  if (typeof window === 'undefined') return STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson;
  try {
    ensureRemixSafeLocalStorageMigration();
    const raw = window.localStorage.getItem(STORAGE_AUTO_FIX_JSON_KEY);
    if (raw === null || raw === '') return STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson;
    if (raw === 'false' || raw === '0') return false;
    if (raw === 'true' || raw === '1') return true;
    return STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson;
  } catch {
    return STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson;
  }
}

export function saveAutoFixSanitizeJsonMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_AUTO_FIX_JSON_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(
      new CustomEvent(AUTO_FIX_JSON_CHANGED_EVENT, { detail: { enabled } }),
    );
  } catch {
    // ignore storage errors
  }
}

// ============================================================================
// Optional Channel Brand Preservation Across Blueprint Imports
// (Default ON so external AI JSONs omitting brandName/footerHandle keep channel brand; explicit "" still hides)
// ============================================================================

const STORAGE_PRESERVE_BRAND_KEY = 'omniflow_preserve_brand_on_import_v1';
export const PRESERVE_BRAND_ON_IMPORT_CHANGED_EVENT = 'omniflow:preserve-brand-on-import-changed';

export function loadPreserveBrandOnImport(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_PRESERVE_BRAND_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function savePreserveBrandOnImport(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PRESERVE_BRAND_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(
      new CustomEvent(PRESERVE_BRAND_ON_IMPORT_CHANGED_EVENT, { detail: { enabled } }),
    );
  } catch {
    // ignore storage errors
  }
}

// ============================================================================
// Unified Coordinate Space & Anchor Resolver (Zero-Lockdown, Non-Destructive)
// ============================================================================

export type BackgroundCoordSpace = 'normalized' | 'percent' | 'centered_local';
export type ShapeAnchorMode = 'center' | 'top_left';

/**
 * Classifies an entire `backgroundShapes[]` array ONCE (no per-shape guesswork) and resolves
 * each shape's effective anchor (`"center"` vs `"top_left"`) without mutating or deleting shapes.
 * Explicit user-authored `shape.anchor` is always respected first.
 */
export function resolveBackgroundShapeCoordSpaceAndAnchor(
  shapes: ReadonlyArray<Record<string, unknown>>,
  shape: Record<string, unknown>,
): {
  coordSpace: BackgroundCoordSpace;
  scaleToPct: number;
  anchor: ShapeAnchorMode;
  explicitAnchor: boolean;
} {
  let maxCoord = 0;
  let maxDim = 0;
  let negCount = 0;

  for (const s of shapes) {
    if (!s || typeof s !== 'object') continue;
    const x = typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : typeof s.cx === 'number' && Number.isFinite(s.cx) ? s.cx : 0;
    const y = typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : typeof s.cy === 'number' && Number.isFinite(s.cy) ? s.cy : 0;
    const w = typeof s.w === 'number' && Number.isFinite(s.w) ? Math.abs(s.w) : 0;
    const h = typeof s.h === 'number' && Number.isFinite(s.h) ? Math.abs(s.h) : 0;
    if (x < -2 || y < -2) negCount++;
    maxCoord = Math.max(maxCoord, Math.abs(x), Math.abs(y), x + w, y + h);
    maxDim = Math.max(maxDim, w, h);
  }

  let coordSpace: BackgroundCoordSpace = 'percent';
  if (negCount >= 2 && maxCoord <= 60) {
    coordSpace = 'centered_local';
  } else if (maxCoord > 0.05 && maxCoord <= 1.25 && maxDim <= 1.25 && negCount === 0) {
    coordSpace = 'normalized';
  }

  const scaleToPct = coordSpace === 'normalized' ? 100 : 1;
  const rawAnchor = typeof shape.anchor === 'string' ? shape.anchor.trim().toLowerCase() : '';
  if (rawAnchor === 'center' || rawAnchor === 'middle') {
    return { coordSpace, scaleToPct, anchor: 'center', explicitAnchor: true };
  }
  if (rawAnchor === 'top_left' || rawAnchor === 'top-left' || rawAnchor === 'topleft') {
    return { coordSpace, scaleToPct, anchor: 'top_left', explicitAnchor: true };
  }

  const kind = String(shape.kind ?? shape.type ?? '').trim().toLowerCase();
  if (kind === 'badge' || kind === 'text' || kind === 'circle' || kind === 'ellipse' || kind === 'star') {
    return { coordSpace, scaleToPct, anchor: 'center', explicitAnchor: false };
  }
  const sx = typeof shape.x === 'number' && Number.isFinite(shape.x) ? shape.x * scaleToPct : NaN;
  const sy = typeof shape.y === 'number' && Number.isFinite(shape.y) ? shape.y * scaleToPct : NaN;
  const sw = typeof shape.w === 'number' && Number.isFinite(shape.w) ? shape.w * scaleToPct : NaN;
  const sh = typeof shape.h === 'number' && Number.isFinite(shape.h) ? shape.h * scaleToPct : NaN;
  const isFullBandTopLeft =
    (kind === 'rect' || kind === 'rounded_rect') &&
    Number.isFinite(sx) &&
    Number.isFinite(sy) &&
    Number.isFinite(sw) &&
    Number.isFinite(sh) &&
    ((sx <= 1 && sw >= 98) || (sy <= 1 && sh >= 98));
  return {
    coordSpace,
    scaleToPct,
    anchor: isFullBandTopLeft ? 'top_left' : 'center',
    explicitAnchor: false,
  };
}

export interface PreflightExportParityInput {
  previewBrandName: string;
  exportBrandName: string;
  previewFooterHandle: string;
  exportFooterHandle: string;
  previewAspectRatio: string;
  exportAspectRatio: string;
  previewResolution: string;
  exportResolution: string;
  hasMasteredVoiceAudio: boolean;
  audioPeakLinear?: number | null;
  offlineSilentMode?: boolean;
}

export interface PreflightExportParitySummary {
  ok: boolean;
  mismatches: string[];
  warnings: string[];
}

/**
 * Pure preflight parity verifier comparing live Preview state against MP4 Export config
 * (brand identity, footer handle, frame geometry, and mastered audio peak safety).
 */
export function computePreflightExportParitySummary(
  input: PreflightExportParityInput,
): PreflightExportParitySummary {
  const mismatches: string[] = [];
  const warnings: string[] = [];

  if (input.previewBrandName.trim() !== input.exportBrandName.trim()) {
    mismatches.push(
      `Brand name mismatch (preview: "${input.previewBrandName.trim()}", export: "${input.exportBrandName.trim()}").`,
    );
  }
  if (input.previewFooterHandle.trim() !== input.exportFooterHandle.trim()) {
    mismatches.push(
      `Footer handle mismatch (preview: "${input.previewFooterHandle.trim()}", export: "${input.exportFooterHandle.trim()}").`,
    );
  }
  if (input.previewAspectRatio !== input.exportAspectRatio) {
    mismatches.push(
      `Aspect ratio mismatch (preview: ${input.previewAspectRatio}, export: ${input.exportAspectRatio}).`,
    );
  }
  if (input.previewResolution !== input.exportResolution) {
    warnings.push(
      `Export resolution (${input.exportResolution}) differs from preview (${input.previewResolution}); layout uses proportional scaling.`,
    );
  }
  if (typeof input.audioPeakLinear === 'number' && Number.isFinite(input.audioPeakLinear)) {
    if (input.audioPeakLinear > 0.99) {
      warnings.push(
        `Audio peak (${input.audioPeakLinear.toFixed(2)}) is near clipping — limiter normalization recommended.`,
      );
    } else if (input.audioPeakLinear < 0.02 && input.hasMasteredVoiceAudio && !input.offlineSilentMode) {
      warnings.push('Mastered voiceover audio peak is very low (< 0.02); verify audio track before exporting.');
    }
  } else if (!input.hasMasteredVoiceAudio && !input.offlineSilentMode) {
    warnings.push('No voiceover audio attached yet — export will run in BGM-only / silent mode unless audio is generated or uploaded.');
  }

  return {
    ok: mismatches.length === 0,
    mismatches,
    warnings,
  };
}

// ============================================================================
// Layer 2: Deterministic Post-Import Auto-Sanitizer & Guardrail
// ============================================================================

const ENCLOSURE_PROP_TYPES = new Set<string>(['car', 'suv', 'doorway', 'shop_counter']);

const VALID_PART_ROLES = new Set<string>([
  'head',
  'hair',
  'eyebrows',
  'eyes',
  'mouth',
  'snout',
  'jaw',
  'horns',
  'pelvis',
  'mid_spine',
  'chest',
  'neck',
  'body_mid',
  'torso',
  'left_arm',
  'right_arm',
  'left_upper_arm',
  'right_upper_arm',
  'left_forearm',
  'right_forearm',
  'left_hand',
  'right_hand',
  'left_leg',
  'right_leg',
  'left_thigh',
  'right_thigh',
  'left_shin',
  'right_shin',
  'left_foot',
  'right_foot',
  'front_left_leg',
  'front_right_leg',
  'back_left_leg',
  'back_right_leg',
  'cape',
  'wing',
  'wings',
  'left_wing',
  'right_wing',
  'left_wing_tip',
  'right_wing_tip',
  'tail',
  'tail_tip',
  'wheel',
  'front_wheel',
  'back_wheel',
  'rear_wheel',
  'spokes',
  'flag',
  'cloth',
  'banner',
  'ribbon',
  'decor',
]);

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function countWords(text: string): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

function defaultPositionToX(pos?: string): number {
  if (pos === 'left') return 0.25;
  if (pos === 'right') return 0.75;
  return 0.5;
}

function xToLogicalPosition(x: number): 'left' | 'center' | 'right' {
  if (x <= 0.36) return 'left';
  if (x >= 0.64) return 'right';
  return 'center';
}

// ============================================================================
// Universal Waterline & Shore Geometry Analyzer (0..1 Normalized Stage Space)
// ============================================================================

export interface NormalizedWaterRect {
  leftX: number;
  rightX: number;
  topY: number;
  bottomY: number;
  zIndex: number;
  hasLiquidDeform: boolean;
  deformAmp: number;
  deformSpeed: number;
}

export interface NormalizedDryShoreZone {
  leftX: number;
  rightX: number;
  topY: number;
  bottomY: number;
  zIndex: number;
  footY: number;
}

export interface ShotWaterBodyAnalysis {
  hasWaterBody: boolean;
  /** Primary unified water region bounds in normalized 0..1 stage space */
  waterLeftX: number;
  waterRightX: number;
  waterTopY: number;
  waterBottomY: number;
  waterZIndex: number;
  deformAmp: number;
  deformSpeed: number;
  waterRects: NormalizedWaterRect[];
  dryShoreZones: NormalizedDryShoreZone[];
  /** Best dry shore/bank landing X & footY when snapping a character or land prop out of water */
  preferredShoreZones: Array<{ leftX: number; rightX: number; footY: number }>;
}

const WATER_SCENE_CUE_RE =
  /\b(river|lake|ocean|pond|sea|stream|ganga|yamuna|waterfall|riverbank|lakeside|seashore|beach|coast|lagoon|ghat|swimming|swim|wading|boat|raft|bridge)\b|नदी|गंगा|यमुना|तालाब|समुद्र|सागर|झील|घाट|किनारे|तैर|नाव|नौका|पुल/i;

const EXPLICIT_WATER_ENV_RE =
  /\b(river|lake|ocean|pond|sea|riverbank|lakeside|seashore|beach|lagoon|ghat)\b|नदी|गंगा|तालाब|समुद्र|सागर|झील|घाट/i;

export const BOAT_OR_BRIDGE_PROP_RE =
  /\b(boat|ship|raft|canoe|kayak|ferry|yacht|vessel|sailboat|catamaran|naav|nao|bridge|pul|dock|pier|jetty|ghat|deck)\b|नाव|नौका|जहाज|पुल|घाट/i;

export const WATER_NATIVE_PROP_RE =
  /\b(boat|ship|raft|canoe|kayak|ferry|yacht|vessel|sailboat|catamaran|naav|nao|bridge|pul|dock|pier|jetty|ghat|deck|lotus|lily|lilypad|waterlily|fish|whale|dolphin|duck|swan|turtle|buoy|floating_diya|diya|lamp)\b|नाव|नौका|जहाज|पुल|कमल|मछली|दीया/i;

function parseColorRgb(raw?: string): [number, number, number] | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  const hex6 = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (hex6) {
    const h = hex6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const hex3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (hex3) {
    const h = hex3[1];
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  const rgba = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i.exec(s);
  if (rgba) {
    return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])];
  }
  return null;
}

function getShapeSampleColors(sh: BlueprintCustomShape): string[] {
  const cols: string[] = [];
  if (typeof sh.fill === 'string' && sh.fill !== 'none') cols.push(sh.fill);
  if (sh.fillGradient && typeof sh.fillGradient === 'object' && Array.isArray(sh.fillGradient.stops)) {
    for (const st of sh.fillGradient.stops) {
      if (typeof st?.color === 'string') cols.push(st.color);
    }
  } else if (sh.fill && typeof sh.fill === 'object' && Array.isArray(sh.fill.stops)) {
    for (const st of sh.fill.stops) {
      if (typeof st?.color === 'string') cols.push(st.color);
    }
  }
  if (cols.length === 0 && typeof sh.stroke === 'string') cols.push(sh.stroke);
  return cols;
}

function isWaterHueColor(raw?: string): boolean {
  const rgb = parseColorRgb(raw);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  // Crisp cyan / turquoise / river-blue / deep-ocean blue (excludes dark slate/night skies & purple cosmic hues)
  const isAquaTeal = b >= 115 && g >= 95 && b > r + 24 && g > r + 10;
  const isRiverOceanBlue = b >= 130 && b > r + 36 && b >= g - 12 && r < 145;
  return isAquaTeal || isRiverOceanBlue;
}

function isDryLandHueColor(raw?: string): boolean {
  const rgb = parseColorRgb(raw);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  // Grass green, earth brown, sand/tan, warm ochre, stone/bank grey (never bright blue/cyan water)
  const isGrass = g >= 75 && g > r + 10 && g > b + 12;
  const isEarthSand = r >= 70 && r >= b + 18 && g >= b + 4;
  const isStoneBank = Math.abs(r - g) <= 22 && Math.abs(g - b) <= 22 && r >= 55 && r <= 205;
  return isGrass || isEarthSand || isStoneBank;
}

function isWaveMotionShape(sh: BlueprintCustomShape): boolean {
  if (!sh.motion) return false;
  if (typeof sh.motion === 'string') return sh.motion === 'wave';
  return sh.motion.type === 'wave';
}

function extractShapeNormBounds(
  sh: BlueprintCustomShape,
  usesCentered: boolean,
  centeredDivisor: number,
  usesNormalizedUnit = false,
  isTopLeftRect = false,
): { leftX: number; rightX: number; topY: number; bottomY: number } | null {
  const denom = usesCentered ? centeredDivisor : usesNormalizedUnit ? 1 : 100;
  const mapX = (v: number) => (usesCentered ? 0.5 + v / denom : v / denom);
  const mapY = (v: number) => (usesCentered ? 0.5 + v / denom : v / denom);
  const mapW = (v: number) => Math.abs(v) / denom;
  const mapH = (v: number) => Math.abs(v) / denom;

  const kind = sh.kind || sh.type || 'rect';
  if (Array.isArray(sh.points) && sh.points.length >= 2) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of sh.points) {
      const ptx = Array.isArray(pt) ? pt[0] : pt?.x;
      const pty = Array.isArray(pt) ? pt[1] : pt?.y;
      if (typeof ptx === 'number' && Number.isFinite(ptx)) {
        const nx = mapX(ptx);
        if (nx < minX) minX = nx;
        if (nx > maxX) maxX = nx;
      }
      if (typeof pty === 'number' && Number.isFinite(pty)) {
        const ny = mapY(pty);
        if (ny < minY) minY = ny;
        if (ny > maxY) maxY = ny;
      }
    }
    if (Number.isFinite(minX) && Number.isFinite(minY)) {
      return {
        leftX: clampNum(minX, 0, 1),
        rightX: clampNum(maxX, 0, 1),
        topY: clampNum(minY, 0, 1),
        bottomY: clampNum(maxY, 0, 1),
      };
    }
  }

  const cx = typeof sh.x === 'number' && Number.isFinite(sh.x) ? mapX(sh.x) : 0.5;
  const cy = typeof sh.y === 'number' && Number.isFinite(sh.y) ? mapY(sh.y) : 0.5;
  if (kind === 'rect' || kind === 'rounded_rect' || kind === 'ellipse') {
    const nw = mapW(sh.w ?? (usesNormalizedUnit ? 0.2 : 20));
    const nh = mapH(sh.h ?? (usesNormalizedUnit ? 0.12 : 12));
    if (isTopLeftRect && (kind === 'rect' || kind === 'rounded_rect')) {
      return {
        leftX: clampNum(cx, 0, 1),
        rightX: clampNum(cx + nw, 0, 1),
        topY: clampNum(cy, 0, 1),
        bottomY: clampNum(cy + nh, 0, 1),
      };
    }
    const hw = nw * 0.5;
    const hh = nh * 0.5;
    return {
      leftX: clampNum(cx - hw, 0, 1),
      rightX: clampNum(cx + hw, 0, 1),
      topY: clampNum(cy - hh, 0, 1),
      bottomY: clampNum(cy + hh, 0, 1),
    };
  }
  if (kind === 'circle' || kind === 'arc' || kind === 'ring') {
    const rad = mapW(sh.r ?? (usesNormalizedUnit ? 0.1 : 10));
    return {
      leftX: clampNum(cx - rad, 0, 1),
      rightX: clampNum(cx + rad, 0, 1),
      topY: clampNum(cy - rad, 0, 1),
      bottomY: clampNum(cy + rad, 0, 1),
    };
  }
  if ((kind === 'path' || kind === 'bezier') && typeof sh.d === 'string' && sh.d.trim()) {
    const nums = sh.d.match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) || [];
    if (nums.length >= 4) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const nx = cx + nums[i] / denom;
        const ny = cy + nums[i + 1] / denom;
        if (nx < minX) minX = nx;
        if (nx > maxX) maxX = nx;
        if (ny < minY) minY = ny;
        if (ny > maxY) maxY = ny;
      }
      if (Number.isFinite(minX) && Number.isFinite(minY)) {
        return {
          leftX: clampNum(minX, 0, 1),
          rightX: clampNum(maxX, 0, 1),
          topY: clampNum(minY, 0, 1),
          bottomY: clampNum(maxY, 0, 1),
        };
      }
    }
    // Fallback band anchored around (cx, cy) when path coordinates are relative/compact
    return {
      leftX: clampNum(cx - 0.45, 0, 1),
      rightX: clampNum(cx + 0.45, 0, 1),
      topY: clampNum(cy - 0.08, 0, 1),
      bottomY: clampNum(cy + 0.14, 0, 1),
    };
  }
  return null;
}

export function isBoatOrBridgeProp(prop: BlueprintPropSpec): boolean {
  const text = `${prop.type || ''} ${prop.label || ''} ${prop.propId || ''} ${prop.id || ''}`;
  return BOAT_OR_BRIDGE_PROP_RE.test(text);
}

export function isWaterNativeProp(prop: BlueprintPropSpec): boolean {
  if (prop.type === 'lotus' || prop.type === 'diya') return true;
  const text = `${prop.type || ''} ${prop.label || ''} ${prop.propId || ''} ${prop.id || ''}`;
  return WATER_NATIVE_PROP_RE.test(text);
}

/**
 * Deterministically detects water bodies (`surfaceDeform: "liquid"`, animated water bands,
 * or explicit river/lake/ocean/pond worlds) and dry shore/bank zones in 0..1 stage space.
 * Returns null when the shot has no water body so all non-water presets remain 100% untouched.
 */
export function analyzeShotWaterZoneNorm(shot: BlueprintShotSpec): ShotWaterBodyAnalysis | null {
  const sceneContextText = `${shot.background || ''} ${shot.customScenePrompt || ''} ${shot.visual || ''} ${shot.title || ''} ${shot.narration || ''}`;
  const hasWaterSceneCue = WATER_SCENE_CUE_RE.test(sceneContextText);
  const envText = `${shot.background || ''} ${shot.customScenePrompt || ''}`;
  const hasExplicitWaterEnv = EXPLICIT_WATER_ENV_RE.test(envText);

  const waterRects: NormalizedWaterRect[] = [];
  const dryShoreZones: NormalizedDryShoreZone[] = [];

  // Helper to scan a list of backgroundShapes in shared coordinate space
  const scanShapeList = (shapes: BlueprintCustomShape[], baseZ = 0) => {
    if (!Array.isArray(shapes) || shapes.length === 0) return;
    let minCoordX = Infinity;
    let maxCoordX = -Infinity;
    let minCoordY = Infinity;
    let maxCoordY = -Infinity;
    let maxBgDim = 0;
    let hasTopLeftEdgeBand = false;
    for (const sh of shapes) {
      const x = typeof sh.x === 'number' && Number.isFinite(sh.x) ? sh.x : 0;
      const y = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : 0;
      if (x < minCoordX) minCoordX = x;
      if (x > maxCoordX) maxCoordX = x;
      if (y < minCoordY) minCoordY = y;
      if (y > maxCoordY) maxCoordY = y;
      maxBgDim = Math.max(maxBgDim, Math.abs(sh.w ?? 0), Math.abs(sh.h ?? 0), Math.abs(sh.outerRadius ?? sh.r ?? 0));
      const kind = sh.kind || sh.type;
      if ((kind === 'rect' || kind === 'rounded_rect') && typeof sh.w === 'number' && typeof sh.h === 'number') {
        const rw = Math.abs(sh.w);
        const rh = Math.abs(sh.h);
        if (
          x >= -2 &&
          y >= -2 &&
          x + rw <= 106 &&
          y + rh <= 106 &&
          ((x <= 2 && y > 2 && y + rh > 52) ||
            (y <= 2 && x > 2 && x + rw > 52) ||
            (x <= 2 && y <= 2 && rw >= 85 && rh > 10 && rh < 95) ||
            (x <= 2 && y <= 2 && rh >= 85 && rw > 10 && rw < 95))
        ) {
          hasTopLeftEdgeBand = true;
        }
      }
      if (Array.isArray(sh.points)) {
        for (const pt of sh.points) {
          const ptx = Array.isArray(pt) ? pt[0] : pt.x;
          const pty = Array.isArray(pt) ? pt[1] : pt.y;
          if (ptx < minCoordX) minCoordX = ptx;
          if (ptx > maxCoordX) maxCoordX = ptx;
          if (pty < minCoordY) minCoordY = pty;
          if (pty > maxCoordY) maxCoordY = pty;
        }
      }
    }
    const hasMeaningfulNegative = minCoordX < -2 || minCoordY < -2;
    const maxAbsCoord = Math.max(
      Math.abs(minCoordX),
      Math.abs(maxCoordX),
      Math.abs(minCoordY),
      Math.abs(maxCoordY),
    );
    const usesNormalizedUnit =
      !hasMeaningfulNegative &&
      minCoordX >= -0.05 &&
      minCoordY >= -0.05 &&
      maxCoordX <= 1.25 &&
      maxCoordY <= 1.25 &&
      maxBgDim <= 2.2;
    const usesCentered =
      !usesNormalizedUnit &&
      (hasMeaningfulNegative ||
        (!hasTopLeftEdgeBand && maxCoordX <= 52 && maxCoordY <= 52 && minCoordX <= 2 && minCoordY <= 2));
    const centeredDivisor = usesCentered && maxAbsCoord <= 54 ? 100 : 200;

    // Match 2D engine's top-left rect detection when in 0..100 or 0..1 stage space
    const spaceMax = usesNormalizedUnit ? 1 : 100;
    let hasCenterAnchoredRect = false;
    let hasAnyClearlyTopLeftRect = false;
    const isClearlyTopLeft = (sh: BlueprintCustomShape): boolean => {
      const kind = sh.kind || sh.type;
      if (kind !== 'rect' && kind !== 'rounded_rect') return false;
      if (typeof sh.w !== 'number' || typeof sh.h !== 'number') return false;
      const rw = Math.abs(sh.w);
      const rh = Math.abs(sh.h);
      if (rw <= 0 || rh <= 0) return false;
      const rx = typeof sh.x === 'number' && Number.isFinite(sh.x) ? sh.x : 0;
      const ry = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : 0;
      if (rx < -0.02 * spaceMax || ry < -0.02 * spaceMax) return false;
      if (rx + rw > 1.06 * spaceMax || ry + rh > 1.06 * spaceMax) return false;
      return (
        (rx <= 0.02 * spaceMax && rw >= 0.2 * spaceMax) ||
        (ry <= 0.02 * spaceMax && rh >= 0.2 * spaceMax) ||
        (rx >= 0 && rx - rw * 0.5 < -0.02 * spaceMax) ||
        (ry >= 0 && ry - rh * 0.5 < -0.02 * spaceMax) ||
        (ry + rh >= 0.96 * spaceMax && ry >= 0.1 * spaceMax && ry + rh * 0.5 < 0.94 * spaceMax)
      );
    };
    if (!usesCentered) {
      for (const sh of shapes) {
        const kind = sh.kind || sh.type;
        if (kind !== 'rect' && kind !== 'rounded_rect') continue;
        if (typeof sh.w !== 'number' || typeof sh.h !== 'number') continue;
        const rx = typeof sh.x === 'number' && Number.isFinite(sh.x) ? sh.x : 0;
        const ry = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : 0;
        const rw = Math.abs(sh.w);
        const rh = Math.abs(sh.h);
        if (rx >= 0.08 * spaceMax && ry >= 0.08 * spaceMax && (rx + rw > 1.06 * spaceMax || ry + rh > 1.06 * spaceMax)) {
          hasCenterAnchoredRect = true;
        }
        if (isClearlyTopLeft(sh)) {
          hasAnyClearlyTopLeftRect = true;
        }
      }
    }
    const layerUsesTopLeftRects = !usesCentered && hasAnyClearlyTopLeftRect && !hasCenterAnchoredRect;

    shapes.forEach((sh, idx) => {
      const kind = sh.kind || sh.type || 'rect';
      if (kind === 'text' || kind === 'badge' || kind === 'connector' || kind === 'line' || kind === 'arrow') {
        return;
      }
      const rx = typeof sh.x === 'number' && Number.isFinite(sh.x) ? sh.x : 0;
      const ry = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : 0;
      const rw = typeof sh.w === 'number' ? Math.abs(sh.w) : 0;
      const rh = typeof sh.h === 'number' ? Math.abs(sh.h) : 0;
      const fitsTopLeftInStage =
        rx >= -0.02 * spaceMax &&
        ry >= -0.02 * spaceMax &&
        rx + rw <= 1.06 * spaceMax &&
        ry + rh <= 1.06 * spaceMax;
      const treatAsTopLeft =
        !usesCentered &&
        (kind === 'rect' || kind === 'rounded_rect') &&
        (layerUsesTopLeftRects ? fitsTopLeftInStage : isClearlyTopLeft(sh));
      const bounds = extractShapeNormBounds(sh, usesCentered, centeredDivisor, usesNormalizedUnit, treatAsTopLeft);
      if (!bounds) return;
      const spanW = bounds.rightX - bounds.leftX;
      const spanH = bounds.bottomY - bounds.topY;
      if (spanW < 0.08 || spanH < 0.025) return;

      const z = (typeof sh.zIndex === 'number' && Number.isFinite(sh.zIndex) ? sh.zIndex : idx * 0.01) + baseZ;
      const colors = getShapeSampleColors(sh);
      const hasWaterHue = colors.some((c) => isWaterHueColor(c));
      const hasDryLandHue = !hasWaterHue && colors.some((c) => isDryLandHueColor(c));
      const isLiquidDeform = sh.surfaceDeform === 'liquid';
      const isLowerBand = bounds.bottomY >= 0.56 && bounds.topY >= 0.36;
      const isBroadSurface = spanW >= 0.22;

      if (
        isLiquidDeform ||
        (isLowerBand && isBroadSurface && hasWaterHue && (isWaveMotionShape(sh) || hasWaterSceneCue))
      ) {
        waterRects.push({
          leftX: bounds.leftX,
          rightX: bounds.rightX,
          topY: bounds.topY,
          bottomY: bounds.bottomY,
          zIndex: z,
          hasLiquidDeform: isLiquidDeform,
          deformAmp: clampNum(sh.deformAmp ?? 1, 0.2, 4),
          deformSpeed: clampNum(sh.deformSpeed ?? 2.6, 0.4, 8),
        });
      } else if (isLowerBand && spanW >= 0.14 && hasDryLandHue && bounds.topY >= 0.44) {
        const footY = clampNum(bounds.topY + Math.min(0.06, spanH * 0.35), 0.56, 0.86);
        dryShoreZones.push({
          leftX: bounds.leftX,
          rightX: bounds.rightX,
          topY: bounds.topY,
          bottomY: bounds.bottomY,
          zIndex: z,
          footY,
        });
      }
    });
  };

  if (Array.isArray(shot.backgroundShapes) && shot.backgroundShapes.length > 0) {
    scanShapeList(shot.backgroundShapes, 0);
  }

  if (Array.isArray(shot.layers) && shot.layers.length > 0) {
    for (const layer of shot.layers) {
      if (!layer) continue;
      const lz = typeof layer.zDepth === 'number' && Number.isFinite(layer.zDepth) ? layer.zDepth : 0;
      if (Array.isArray(layer.shapes) && layer.shapes.length > 0) {
        const lcx = clampNum(layer.x ?? 0.5, 0, 1);
        const lcy = clampNum(layer.y ?? 0.5, 0, 1);
        const lw = clampNum(layer.w ?? 1, 0.05, 2);
        const lh = clampNum(layer.h ?? 1, 0.05, 2);
        for (const sh of layer.shapes) {
          const isLiquidDeform = sh.surfaceDeform === 'liquid';
          const colors = getShapeSampleColors(sh);
          const hasWaterHue = colors.some((c) => isWaterHueColor(c));
          if (isLiquidDeform || (hasWaterHue && lcy >= 0.52 && (isWaveMotionShape(sh) || hasWaterSceneCue))) {
            waterRects.push({
              leftX: clampNum(lcx - lw * 0.5, 0, 1),
              rightX: clampNum(lcx + lw * 0.5, 0, 1),
              topY: clampNum(lcy - lh * 0.5, 0, 1),
              bottomY: clampNum(lcy + lh * 0.5, 0, 1),
              zIndex: lz,
              hasLiquidDeform: isLiquidDeform,
              deformAmp: clampNum(sh.deformAmp ?? 1, 0.2, 4),
              deformSpeed: clampNum(sh.deformSpeed ?? 2.6, 0.4, 8),
            });
          }
        }
      }
    }
  }

  // Fallback when explicit river/lake/ocean/pond background/customScenePrompt is authored without explicit water shapes
  if (waterRects.length === 0 && hasExplicitWaterEnv) {
    waterRects.push({
      leftX: 0,
      rightX: 1,
      topY: 0.72,
      bottomY: 1.0,
      zIndex: 0,
      hasLiquidDeform: false,
      deformAmp: 1.0,
      deformSpeed: 2.4,
    });
  }

  if (waterRects.length === 0) return null;

  // Prefer explicit `surfaceDeform: "liquid"` bounds if present; otherwise unify all detected water rects
  const primaryRects = waterRects.some((r) => r.hasLiquidDeform)
    ? waterRects.filter((r) => r.hasLiquidDeform)
    : waterRects;

  let waterLeftX = 1;
  let waterRightX = 0;
  let waterTopY = 1;
  let waterBottomY = 0;
  let waterZIndex = -Infinity;
  let deformAmp = 1.0;
  let deformSpeed = 2.6;

  for (const r of primaryRects) {
    if (r.leftX < waterLeftX) waterLeftX = r.leftX;
    if (r.rightX > waterRightX) waterRightX = r.rightX;
    if (r.topY < waterTopY) waterTopY = r.topY;
    if (r.bottomY > waterBottomY) waterBottomY = r.bottomY;
    if (r.zIndex >= waterZIndex) {
      waterZIndex = r.zIndex;
      deformAmp = r.deformAmp;
      deformSpeed = r.deformSpeed;
    }
  }

  // Compute preferred dry shore/bank zones (explicit dry shapes first, then open left/right banks, then upper embankment)
  const preferredShoreZones: Array<{ leftX: number; rightX: number; footY: number }> = [];
  for (const dz of dryShoreZones) {
    if (dz.rightX - dz.leftX >= 0.14) {
      preferredShoreZones.push({
        leftX: clampNum(dz.leftX + 0.04, 0.12, 0.88),
        rightX: clampNum(dz.rightX - 0.04, 0.12, 0.88),
        footY: clampNum(dz.footY, 0.56, 0.86),
      });
    }
  }
  if (waterLeftX >= 0.18) {
    preferredShoreZones.push({
      leftX: 0.12,
      rightX: clampNum(waterLeftX - 0.03, 0.14, 0.86),
      footY: clampNum(Math.min(0.82, Math.max(0.68, waterTopY + 0.04)), 0.58, 0.86),
    });
  }
  if (waterRightX <= 0.82) {
    preferredShoreZones.push({
      leftX: clampNum(waterRightX + 0.03, 0.14, 0.86),
      rightX: 0.88,
      footY: clampNum(Math.min(0.82, Math.max(0.68, waterTopY + 0.04)), 0.58, 0.86),
    });
  }
  if (preferredShoreZones.length === 0) {
    // Full-width water band: use upper dry bank / embankment cleanly above the waterline
    preferredShoreZones.push({
      leftX: 0.14,
      rightX: 0.86,
      footY: clampNum(waterTopY - 0.015, 0.56, 0.78),
    });
  }

  return {
    hasWaterBody: true,
    waterLeftX,
    waterRightX,
    waterTopY,
    waterBottomY,
    waterZIndex: Number.isFinite(waterZIndex) ? waterZIndex : 0,
    deformAmp,
    deformSpeed,
    waterRects,
    dryShoreZones,
    preferredShoreZones,
  };
}

export function isPointInOpenWaterNorm(
  nx: number,
  ny: number,
  water: ShotWaterBodyAnalysis,
): boolean {
  // Check if a dry shore/bank polygon drawn ABOVE the water covers this foot point
  for (const dz of water.dryShoreZones) {
    if (
      dz.zIndex >= water.waterZIndex &&
      nx >= dz.leftX &&
      nx <= dz.rightX &&
      ny >= dz.topY - 0.01 &&
      ny <= dz.bottomY
    ) {
      return false;
    }
  }
  return water.waterRects.some(
    (wr) => nx >= wr.leftX && nx <= wr.rightX && ny >= wr.topY + 0.008 && ny <= wr.bottomY,
  );
}

function getPartRoleTier(role?: BlueprintCustomShapePartRole): number {
  switch (role) {
    case 'cape':
    case 'wing':
    case 'wings':
    case 'left_wing':
    case 'right_wing':
    case 'left_wing_tip':
    case 'right_wing_tip':
    case 'tail':
    case 'tail_tip':
      return 10;
    case 'back_left_leg':
    case 'back_right_leg':
      return 18;
    case 'left_leg':
    case 'right_leg':
    case 'left_thigh':
    case 'right_thigh':
    case 'left_shin':
    case 'right_shin':
    case 'left_foot':
    case 'right_foot':
    case 'front_left_leg':
    case 'front_right_leg':
      return 20;
    case 'pelvis':
      return 26;
    case 'mid_spine':
    case 'body_mid':
    case 'torso':
      return 30;
    case 'chest':
      return 33;
    case 'decor':
      return 36;
    case 'left_arm':
    case 'right_arm':
    case 'left_upper_arm':
    case 'right_upper_arm':
    case 'left_forearm':
    case 'right_forearm':
    case 'left_hand':
    case 'right_hand':
      return 40;
    case 'neck':
      // Strict back-to-front sculpted hierarchy: torso -> neck -> head -> hair -> eyes/mouth
      return 45;
    case 'head':
      return 50;
    case 'hair':
      return 53;
    case 'horns':
    case 'snout':
    case 'jaw':
      return 55;
    case 'eyebrows':
      return 70;
    case 'eyes':
      return 80;
    case 'mouth':
      return 90;
    default:
      return 60; // untagged shapes sit safely after head base, strictly BEFORE eyebrows/eyes/mouth
  }
}

/**
 * Protects `style: "custom"` character faces:
 * 1. Recovers invalid/missing `partRole` safely without discarding geometry.
 * 2. Detects accidental vertical lines crossing the head/face center box and demotes/moves them behind the head.
 * 3. Sorts `customShapes[]` so `head` renders before `decor`, then `eyebrows`, `eyes`, and `mouth` strictly last.
 */
function sanitizeCustomCharacterShapes(
  shapes: BlueprintCustomShape[],
  charLabel: string,
  repairs: string[],
): BlueprintCustomShape[] {
  if (!Array.isArray(shapes) || shapes.length === 0) return shapes;

  // Estimate head bounding box in local shape coordinates (supports circular AND non-circular polygon/path/rounded_rect heads)
  const estimateShapeCenterAndRadii = (s: BlueprintCustomShape): { cx: number; cy: number; rx: number; ry: number } | null => {
    const k = s.kind || s.type;
    if ((k === 'polygon' || k === 'path' || k === 'bezier') && Array.isArray(s.points) && s.points.length >= 3) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const pt of s.points) {
        if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[1] > maxY) maxY = pt[1];
        }
      }
      if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
        return {
          cx: (minX + maxX) * 0.5,
          cy: (minY + maxY) * 0.5,
          rx: (maxX - minX) * 0.5,
          ry: (maxY - minY) * 0.5,
        };
      }
    }
    if ((k === 'path' || k === 'bezier') && typeof s.d === 'string' && s.d.trim()) {
      const tokens = s.d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
      if (tokens && tokens.length > 0) {
        let cmd = '';
        let idx = 0;
        let curX = 0;
        let curY = 0;
        let startX = 0;
        let startY = 0;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const ox = typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : 0;
        const oy = typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : 0;
        const track = (px: number, py: number) => {
          if (!Number.isFinite(px) || !Number.isFinite(py)) return;
          const vx = ox + px;
          const vy = oy + py;
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy;
          if (vy > maxY) maxY = vy;
        };
        while (idx < tokens.length) {
          const tk = tokens[idx];
          if (/^[a-zA-Z]$/.test(tk)) {
            cmd = tk;
            idx++;
            if (cmd === 'Z' || cmd === 'z') {
              curX = startX;
              curY = startY;
            }
            continue;
          }
          const isRel = cmd === cmd.toLowerCase();
          const upper = cmd.toUpperCase();
          if (upper === 'H') {
            const n = Number.parseFloat(tk);
            if (Number.isFinite(n)) {
              curX = isRel ? curX + n : n;
              track(curX, curY);
            }
            idx++;
          } else if (upper === 'V') {
            const n = Number.parseFloat(tk);
            if (Number.isFinite(n)) {
              curY = isRel ? curY + n : n;
              track(curX, curY);
            }
            idx++;
          } else if (upper === 'C') {
            const nums = [0, 1, 2, 3, 4, 5].map((k2) => Number.parseFloat(tokens[idx + k2] ?? ''));
            if (nums.every(Number.isFinite)) {
              const bx = isRel ? curX : 0;
              const by = isRel ? curY : 0;
              track(bx + nums[0], by + nums[1]);
              track(bx + nums[2], by + nums[3]);
              curX = bx + nums[4];
              curY = by + nums[5];
              track(curX, curY);
            }
            idx += 6;
          } else if (upper === 'S' || upper === 'Q') {
            const nums = [0, 1, 2, 3].map((k2) => Number.parseFloat(tokens[idx + k2] ?? ''));
            if (nums.every(Number.isFinite)) {
              const bx = isRel ? curX : 0;
              const by = isRel ? curY : 0;
              track(bx + nums[0], by + nums[1]);
              curX = bx + nums[2];
              curY = by + nums[3];
              track(curX, curY);
            }
            idx += 4;
          } else if (upper === 'A') {
            const ax = Number.parseFloat(tokens[idx + 5] ?? '');
            const ay = Number.parseFloat(tokens[idx + 6] ?? '');
            if (Number.isFinite(ax) && Number.isFinite(ay)) {
              curX = isRel ? curX + ax : ax;
              curY = isRel ? curY + ay : ay;
              track(curX, curY);
            }
            idx += 7;
          } else {
            const x = Number.parseFloat(tk);
            const y = Number.parseFloat(tokens[idx + 1] ?? '');
            if (Number.isFinite(x) && Number.isFinite(y)) {
              curX = isRel ? curX + x : x;
              curY = isRel ? curY + y : y;
              if (upper === 'M') {
                startX = curX;
                startY = curY;
                cmd = isRel ? 'l' : 'L';
              }
              track(curX, curY);
            }
            idx += 2;
          }
        }
        if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
          return {
            cx: (minX + maxX) * 0.5,
            cy: (minY + maxY) * 0.5,
            rx: (maxX - minX) * 0.5,
            ry: (maxY - minY) * 0.5,
          };
        }
      }
    }
    if (typeof s.y === 'number') {
      const cx = typeof s.x === 'number' ? s.x : 0;
      const rx = typeof s.r === 'number' ? s.r : typeof s.w === 'number' ? s.w * 0.5 : 20;
      const ry = typeof s.r === 'number' ? s.r : typeof s.h === 'number' ? s.h * 0.5 : 20;
      return { cx, cy: s.y, rx, ry };
    }
    return null;
  };

  const isValidHeadKind = (k?: string): boolean =>
    k === 'circle' || k === 'ellipse' || k === 'rounded_rect' || k === 'rect' || k === 'polygon' || k === 'path' || k === 'bezier' || k === 'image';

  const headShape =
    shapes.find((s) => s.partRole === 'head') ||
    shapes.find((s) => {
      const k = s.kind || s.type;
      if (!isValidHeadKind(k)) return false;
      const box = estimateShapeCenterAndRadii(s);
      if (!box) return false;
      // Head lives near top of local entity space (either normalized -0.8..-0.15 or pixel -110..-15) and has meaningful size
      const isNormalized = Math.abs(box.cy) <= 1.2 && box.rx <= 0.6 && box.ry <= 0.6;
      return isNormalized
        ? box.cy < -0.14 && Math.max(box.rx, box.ry) >= 0.08
        : box.cy < -15 && Math.max(box.rx, box.ry) >= 9;
    });

  const headBox = headShape ? estimateShapeCenterAndRadii(headShape) : null;
  const headCx = headBox ? headBox.cx : 0;
  const headCy = headBox ? headBox.cy : -58;
  const headRx = headBox ? Math.max(8, headBox.rx) : 22;
  const headRy = headBox ? Math.max(8, headBox.ry) : 22;

  let fixedCenterLine = false;
  const cleanedShapes: BlueprintCustomShape[] = shapes.map((rawShape, idx) => {
    const shape: BlueprintCustomShape = { ...rawShape };
    const k = shape.kind || shape.type;
    if (!shape.kind && shape.type) {
      shape.kind = shape.type;
    }

    // Alias lower-body garment roles -> 'pelvis' BEFORE VALID_PART_ROLES check so sarees/skirts are never stripped
    if (shape.partRole) {
      const normRole = String(shape.partRole)
        .trim()
        .replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      if (
        /^(?:(?:lower|bottom|waist|pleated|drape|robe|saree|sari|skirt|lehenga|dhoti|ghagh?ra|petticoat|lungi|gown|dress)_)?(?:skirt|saree|sari|lehenga|dhoti|ghagh?ra|petticoat|lungi|gown|dress|pleats?|waist_cloth|lower_garment|bottom_garment|lower_body)(?:_(?:skirt|saree|sari|lower|bottom|base|panel|drape|pleats?|folds?|wrap|hem|cloth|layer|front|body))*$/.test(
          normRole,
        )
      ) {
        shape.partRole = 'pelvis';
      } else if (!VALID_PART_ROLES.has(shape.partRole)) {
        delete shape.partRole;
      }
    }

    // Detect accidental vertical line bisecting the center of the face box
    if (
      k === 'line' &&
      shape.partRole !== 'mouth' &&
      shape.partRole !== 'eyebrows' &&
      shape.partRole !== 'eyes' &&
      typeof shape.x === 'number' &&
      typeof shape.y === 'number' &&
      typeof shape.x2 === 'number' &&
      typeof shape.y2 === 'number'
    ) {
      const dx = Math.abs(shape.x2 - shape.x);
      const dy = Math.abs(shape.y2 - shape.y);
      const isNearVertical = dy > 8 && dx <= Math.max(6, dy * 0.32);
      const midX = (shape.x + shape.x2) * 0.5;
      const minY = Math.min(shape.y, shape.y2);
      const maxY = Math.max(shape.y, shape.y2);
      const crossesFaceCenterX = Math.abs(midX - headCx) < headRx * 0.55;
      const overlapsFaceY = maxY > headCy - headRy * 0.65 && minY < headCy + headRy * 0.65;
      if (isNearVertical && crossesFaceCenterX && overlapsFaceY) {
        fixedCenterLine = true;
        // Demote behind head & suppress opacity so it never draws a vertical slash over eyes/mouth
        shape.zIndex = Math.min(shape.zIndex ?? -5, -5);
        shape.opacity = 0;
      }
    }

    // Infer missing `head` role on the detected primary top head contour (circular OR polygon/path/rounded_rect)
    if (!shape.partRole && headShape && rawShape === headShape) {
      shape.partRole = 'head';
    } else if (!headShape && idx === 0 && !shape.partRole && isValidHeadKind(k) && typeof shape.y === 'number' && shape.y < -20) {
      shape.partRole = 'head';
    }

    return shape;
  });

  if (fixedCenterLine) {
    repairs.push(`Protected face box on "${charLabel}" by suppressing a vertical center-face line.`);
  }

  // Enforce strict facial Z-order while preserving author ordering within the same role tier
  const indexed = cleanedShapes.map((shape, origIdx) => ({
    shape,
    origIdx,
    tier: getPartRoleTier(shape.partRole),
    z: typeof shape.zIndex === 'number' && Number.isFinite(shape.zIndex) ? shape.zIndex : 0,
  }));

  const hasFacialParts = indexed.some(
    (item) =>
      item.shape.partRole === 'head' ||
      item.shape.partRole === 'eyebrows' ||
      item.shape.partRole === 'eyes' ||
      item.shape.partRole === 'mouth',
  );

  if (!hasFacialParts) {
    return cleanedShapes;
  }

  const sorted = [...indexed].sort((a, b) => {
    // Only reorder when facial hierarchy would be violated (e.g., mouth before head/eyes or head after eyes)
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.z !== b.z) return a.z - b.z;
    return a.origIdx - b.origIdx;
  });

  const orderChanged = sorted.some((item, i) => item.origIdx !== i);
  if (orderChanged) {
    repairs.push(
      `Enforced facial Z-order (head → decor → eyebrows → eyes → mouth) on "${charLabel}".`,
    );
  }

  return sorted.map((item) => item.shape);
}

/**
 * Sanitizes and normalizes a single `BlueprintShotSpec` deterministically:
 * - Safe-zone clamping & multi-character lane separation (16:9 & 9:16)
 * - Airborne `flying` sky corridor clamping (`y: 0.22..0.36`)
 * - Non-enclosure prop face-clearance (`layer: "behind_character"`)
 * - Custom character facial Z-order & center-face line protection
 * - Verbatim speech/caption JSON-artifact scrub
 */
export function sanitizeBlueprintShotSpec(
  shot: BlueprintShotSpec,
  options?: {
    aspectRatio?: RenderAspectRatio;
    shotIndex?: number;
    repairs?: string[];
    warnings?: string[];
    hasLockedExternalAudio?: boolean;
    enabled?: boolean;
    forceRun?: boolean;
  },
): BlueprintShotSpec {
  const shouldSanitize =
    options?.forceRun === true
      ? true
      : (options?.enabled ?? loadAutoFixSanitizeJsonMode());
  if (!shouldSanitize) {
    return { ...shot };
  }

  const aspectRatio: RenderAspectRatio = options?.aspectRatio || '9:16';
  const isPortrait = aspectRatio === '9:16' || aspectRatio === '4:5';
  const shotLabel = `Shot #${(options?.shotIndex ?? 0) + 1}`;
  const repairs = options?.repairs ?? [];
  const warnings = options?.warnings ?? [];

  let nextShot: BlueprintShotSpec = { ...shot };

  // 1. Filter empty/punctuation-only dialogueTurns[] & normalize Devanagari digits, then derive narration & scrub JSON artifacts
  if (Array.isArray(nextShot.dialogueTurns)) {
    const beforeLen = nextShot.dialogueTurns.length;
    nextShot.dialogueTurns = nextShot.dialogueTurns
      .filter((t) => t && !isEmptyOrPunctuationOnlyDialogue(t.text))
      .map((t) => ({
        ...t,
        text: normalizeDevanagariDigits(t.text),
      }));
    if (nextShot.dialogueTurns.length < beforeLen) {
      repairs.push(
        `${shotLabel}: stripped ${beforeLen - nextShot.dialogueTurns.length} empty or punctuation-only dialogue turn(s).`,
      );
    }
  }
  if ((!nextShot.narration || !nextShot.narration.trim()) && Array.isArray(nextShot.dialogueTurns) && nextShot.dialogueTurns.length > 0) {
    const derived = deriveNarrationFromDialogueTurns(nextShot.dialogueTurns);
    if (derived) {
      nextShot.narration = normalizeDevanagariDigits(derived);
      repairs.push(`${shotLabel}: derived narration from dialogueTurns[] so shot renders with full audio.`);
    }
  }
  if (typeof nextShot.narration === 'string') {
    const cleanNarr = normalizeDevanagariDigits(stripJsonAndSchemaArtifacts(nextShot.narration));
    if (cleanNarr !== nextShot.narration.trim()) {
      repairs.push(`${shotLabel}: sanitized shot narration.`);
    }
    nextShot.narration = cleanNarr;
  }
  if (typeof nextShot.captionText === 'string') {
    const cleanCap = normalizeDevanagariDigits(stripJsonAndSchemaArtifacts(nextShot.captionText));
    if (cleanCap !== nextShot.captionText.trim()) {
      repairs.push(`${shotLabel}: sanitized shot caption.`);
    }
    nextShot.captionText = cleanCap || (nextShot.narration ? nextShot.narration.slice(0, 90) : '');
  }
  if (typeof nextShot.title === 'string') nextShot.title = normalizeDevanagariDigits(nextShot.title);
  if (typeof nextShot.badge === 'string') nextShot.badge = normalizeDevanagariDigits(nextShot.badge);
  const shotRec = nextShot as unknown as Record<string, unknown>;
  if (typeof shotRec.kicker === 'string') shotRec.kicker = normalizeDevanagariDigits(shotRec.kicker);

  // Analyze water body presence once per shot for universal Waterline & Shore Grounding rule
  const waterAnalysis = analyzeShotWaterZoneNorm(nextShot);
  const boatOrBridgeProp = Array.isArray(nextShot.props)
    ? nextShot.props.find((p) => isBoatOrBridgeProp(p))
    : undefined;
  const seatableVehicleProps = Array.isArray(nextShot.props)
    ? nextShot.props.filter((p) => {
        const pt = String(p.type || '').toLowerCase();
        const pid = `${p.id || ''} ${p.propId || ''} ${p.label || ''}`.toLowerCase();
        if (/(harness|reins|yoke)/.test(pid)) return false;
        return (
          pt === 'vehicle' ||
          pt === 'chariot' ||
          pt === 'car' ||
          pt === 'suv' ||
          pt === 'bike' ||
          /(vehicle|chariot|rath|carriage|car|suv|wagon)/.test(pid)
        );
      })
    : [];

  if (Array.isArray(nextShot.characters) && nextShot.characters.length > 0) {
    nextShot.characters = nextShot.characters.map((ch) =>
      applyDirectorEmotionToCharacter(ch, nextShot.emotion),
    );
  }
  nextShot = wireDirectorHoldingPropOnShot(nextShot);
  nextShot = expandDirectorHorsesAndCrowdOnShot(nextShot);

  // Re-sync derived references after holding/horse/crowd expansion
  const nonVehicleSeatProps = Array.isArray(nextShot.props)
    ? nextShot.props.filter((p) => {
        const pt = String(p.type || '').toLowerCase();
        return (
          pt === 'chair' ||
          pt === 'sofa' ||
          pt === 'throne' ||
          pt === 'bench' ||
          pt === 'bed' ||
          pt === 'stool' ||
          pt === 'furniture'
        );
      })
    : [];

  // 2. Character normalization, safe-zone clamping, lane separation & facial Z-order protection
  if (Array.isArray(nextShot.characters) && nextShot.characters.length > 0) {
    // Detect intentionally authored multi-row grounded layouts (e.g., 4 chars at y:0.55 + 4 at y:0.80)
    // so lockFeetToGround does NOT collapse elevated upper rows down onto [0.78, 0.88].
    const hasAuthoredMultiRowGroundSanitizer = (() => {
      const eligibleYs: number[] = [];
      for (const rc of nextShot.characters) {
        if (rc.insideProp) continue;
        if (rc.action === 'flying' || rc.floating === true || rc.gravity === false) continue;
        if (rc.inWater === true || rc.action === 'swimming' || rc.walkOnWater === true) continue;
        if (rc.pose === 'seated' || rc.action === 'driving' || rc.action === 'jumping') continue;
        if (
          typeof rc.fromY === 'number' &&
          typeof rc.toY === 'number' &&
          Number.isFinite(rc.fromY) &&
          Number.isFinite(rc.toY) &&
          Math.abs(rc.fromY - rc.toY) > 0.04
        ) {
          continue;
        }
        if (typeof rc.y === 'number' && Number.isFinite(rc.y)) {
          eligibleYs.push(rc.y);
        }
      }
      if (eligibleYs.length < 3) return false;
      eligibleYs.sort((a, b) => a - b);
      const clusters: Array<{ mean: number; count: number }> = [];
      for (const yv of eligibleYs) {
        const match = clusters.find((c) => Math.abs(c.mean - yv) <= 0.06);
        if (match) {
          match.mean = (match.mean * match.count + yv) / (match.count + 1);
          match.count += 1;
        } else {
          clusters.push({ mean: yv, count: 1 });
        }
      }
      return (
        clusters.length >= 2 &&
        clusters.some((c) => c.count >= 2) &&
        clusters[clusters.length - 1].mean - clusters[0].mean >= 0.12
      );
    })();

    const chars: BlueprintCharacterSpec[] = nextShot.characters.map((rawChar, cIdx) => {
      const ch: BlueprintCharacterSpec = { ...rawChar };
      const charLabel = ch.name || ch.characterId || ch.id || `${shotLabel} Char #${cIdx + 1}`;

      // Clamp scale & optional numeric zIndex safely using unified BLUEPRINT_CONTRACT_BOUNDS
      if (typeof ch.scale === 'number' && Number.isFinite(ch.scale)) {
        const clampedScale = clampUnifiedCharScale(ch.scale);
        if (Math.abs(clampedScale - ch.scale) > 0.005) {
          ch.scale = clampedScale;
          repairs.push(`${shotLabel}: clamped scale of "${charLabel}" into unified range (${BLUEPRINT_CONTRACT_BOUNDS.charScale.min}–${BLUEPRINT_CONTRACT_BOUNDS.charScale.max}).`);
        }
      }
      if (typeof ch.zIndex === 'number' && Number.isFinite(ch.zIndex)) {
        ch.zIndex = Math.round(clampNum(ch.zIndex, -100, 200));
      }
      if (ch.speechBubble !== undefined) {
        const cleanBubble = normalizeSpeechBubbleSpec(ch.speechBubble);
        if (cleanBubble) {
          ch.speechBubble = cleanBubble;
        } else {
          delete ch.speechBubble;
        }
      }

      // Clamp explicit X and travel X inside safe screen zone (expands to 0.06..0.94 for 8+ character crowds)
      const totalCharsInShot = nextShot.characters?.length || 0;
      const safeMinX = totalCharsInShot >= 8 ? 0.06 : totalCharsInShot >= 4 ? 0.08 : 0.12;
      const safeMaxX = totalCharsInShot >= 8 ? 0.94 : totalCharsInShot >= 4 ? 0.92 : 0.88;
      if (typeof ch.x === 'number' && Number.isFinite(ch.x)) {
        const clampedX = round3(clampNum(ch.x, safeMinX, safeMaxX));
        if (Math.abs(clampedX - ch.x) > 0.005) {
          ch.x = clampedX;
          repairs.push(`${shotLabel}: clamped "${charLabel}" X inside safe zone (${safeMinX}..${safeMaxX}).`);
        }
      }
      if (typeof ch.fromX === 'number' && Number.isFinite(ch.fromX)) {
        ch.fromX = round3(clampNum(ch.fromX, safeMinX, safeMaxX));
      }
      if (typeof ch.toX === 'number' && Number.isFinite(ch.toX)) {
        ch.toX = round3(clampNum(ch.toX, safeMinX, safeMaxX));
      }

      // Airborne `flying` / `floating` sky corridor vs `jumping` arc vs `inWater`/`swimming` vs `walkOnWater` vs grounded `footY` clamping
      const isAirborne = ch.action === 'flying' || ch.floating === true || ch.gravity === false;
      const isInWaterChar = ch.inWater === true || ch.action === 'swimming';
      const isWalkOnWaterChar = ch.walkOnWater === true;
      const isGroundDepthWalk =
        !isAirborne &&
        !isInWaterChar &&
        !isWalkOnWaterChar &&
        ch.action !== 'jumping' &&
        typeof ch.fromY === 'number' &&
        typeof ch.toY === 'number' &&
        Number.isFinite(ch.fromY) &&
        Number.isFinite(ch.toY) &&
        Math.min(ch.fromY, ch.toY) >= 0.48 &&
        (ch.facing === 'front' ||
          ch.facing === 'back' ||
          ch.pose === 'back_view' ||
          ch.action === 'walking' ||
          ch.action === 'running');
      const hasUpwardJumpTrajectory =
        ch.action === 'jumping' ||
        (!isGroundDepthWalk &&
          typeof ch.fromY === 'number' &&
          typeof ch.toY === 'number' &&
          Number.isFinite(ch.fromY) &&
          Number.isFinite(ch.toY) &&
          Math.abs(ch.fromY - ch.toY) > 0.04);
      if (isAirborne) {
        const curY = typeof ch.y === 'number' && Number.isFinite(ch.y) ? ch.y : 0.28;
        const clampedFlyY = round3(clampNum(curY, 0.2, 0.42));
        if (ch.y === undefined || Math.abs(clampedFlyY - curY) > 0.005) {
          ch.y = clampedFlyY;
          repairs.push(`${shotLabel}: placed airborne "${charLabel}" in upper sky corridor (y: 0.20..0.42).`);
        }
        if (typeof ch.fromY === 'number' && Number.isFinite(ch.fromY)) {
          ch.fromY = round3(clampNum(ch.fromY, 0.16, 0.44));
        }
        if (typeof ch.toY === 'number' && Number.isFinite(ch.toY)) {
          ch.toY = round3(clampNum(ch.toY, 0.16, 0.44));
        }
      } else if (isInWaterChar) {
        // Keep submerged/swimming character anchored inside the water depth band cleanly
        if (typeof ch.y === 'number' && Number.isFinite(ch.y)) {
          const minWaterY = waterAnalysis ? Math.max(0.62, waterAnalysis.waterTopY + 0.04) : 0.68;
          const maxWaterY = waterAnalysis ? Math.min(0.92, Math.max(minWaterY, waterAnalysis.waterBottomY)) : 0.90;
          ch.y = round3(clampNum(ch.y, minWaterY, maxWaterY));
        }
      } else if (isWalkOnWaterChar) {
        // Explicit divine/superhero walkOnWater override: preserve water-surface elevation cleanly
        if (typeof ch.y === 'number' && Number.isFinite(ch.y)) {
          ch.y = round3(clampNum(ch.y, 0.54, 0.88));
        }
      } else if (isGroundDepthWalk) {
        // Keep front/back Z-depth ground walks clamped to safe stage ground depth [0.56..0.88]
        if (typeof ch.fromY === 'number' && Number.isFinite(ch.fromY)) {
          ch.fromY = round3(clampNum(ch.fromY, 0.56, 0.88));
        }
        if (typeof ch.toY === 'number' && Number.isFinite(ch.toY)) {
          ch.toY = round3(clampNum(ch.toY, 0.56, 0.88));
        }
      } else if (hasUpwardJumpTrajectory) {
        // Preserve jump launch/apex/landing coordinates inside full vertical safe stage bounds
        if (typeof ch.fromY === 'number' && Number.isFinite(ch.fromY)) {
          ch.fromY = round3(clampNum(ch.fromY, 0.18, 0.88));
        }
        if (typeof ch.toY === 'number' && Number.isFinite(ch.toY)) {
          ch.toY = round3(clampNum(ch.toY, 0.18, 0.88));
        }
      } else if (!ch.insideProp && typeof ch.y === 'number' && Number.isFinite(ch.y)) {
        const effX = ch.x ?? ch.fromX ?? defaultPositionToX(ch.position);
        const isGroundHumanoid = ch.rigType !== 'avian';
        if (waterAnalysis && isGroundHumanoid && isPointInOpenWaterNorm(effX, ch.y, waterAnalysis)) {
          // Universal Waterline & Shore Grounding: snap standing/walking characters off open water onto boat/bridge or dry shore
          if (boatOrBridgeProp) {
            const bx =
              typeof boatOrBridgeProp.x === 'number' && Number.isFinite(boatOrBridgeProp.x)
                ? boatOrBridgeProp.x
                : defaultPositionToX(boatOrBridgeProp.position);
            const by =
              typeof boatOrBridgeProp.y === 'number' && Number.isFinite(boatOrBridgeProp.y)
                ? boatOrBridgeProp.y
                : Math.max(0.58, waterAnalysis.waterTopY + 0.02);
            ch.x = round3(clampNum(bx, 0.14, 0.86));
            ch.y = round3(clampNum(by - 0.02, 0.56, 0.84));
            ch.position = xToLogicalPosition(ch.x);
            repairs.push(`${shotLabel}: snapped "${charLabel}" onto boat/bridge surface instead of open water.`);
          } else if (waterAnalysis.preferredShoreZones.length > 0) {
            let bestZone = waterAnalysis.preferredShoreZones[0];
            let bestDist = Infinity;
            for (const zone of waterAnalysis.preferredShoreZones) {
              const clampedZx = clampNum(effX, zone.leftX, zone.rightX);
              const d = Math.hypot(clampedZx - effX, zone.footY - ch.y);
              if (d < bestDist) {
                bestDist = d;
                bestZone = zone;
              }
            }
            const nextX = round3(clampNum(effX, bestZone.leftX, bestZone.rightX));
            const nextY = round3(clampNum(bestZone.footY, 0.56, 0.86));
            if (Math.abs(nextX - effX) > 0.008) {
              ch.x = nextX;
              ch.position = xToLogicalPosition(nextX);
            }
            ch.y = nextY;
            repairs.push(`${shotLabel}: snapped "${charLabel}" onto dry shore/bank ground instead of open water.`);
          }
        } else if (ch.pose === 'seated' || ch.action === 'driving') {
          // Preserve elevated seat coordinates on moving chariots, vehicles, thrones, and mounts
          ch.y = round3(clampNum(ch.y, 0.45, 0.88));
        } else if (!waterAnalysis && ch.lockFeetToGround !== false && !String(ch.characterId || '').startsWith('auto_crowd_')) {
          if (hasAuthoredMultiRowGroundSanitizer) {
            // Preserve intentional multi-row grid elevations (e.g., upper row y: 0.55, lower row y: 0.80)
            const clampedRowY = round3(clampNum(ch.y, 0.35, 0.88));
            if (Math.abs(clampedRowY - ch.y) > 0.005) {
              ch.y = clampedRowY;
              repairs.push(`${shotLabel}: clamped multi-row "${charLabel}" Y safely inside [0.35..0.88].`);
            }
          } else {
            // Keep single-row grounded hero characters planted strictly on the ground plane
            const clampedFootY = round3(clampNum(ch.y, 0.78, 0.88));
            if (Math.abs(clampedFootY - ch.y) > 0.005) {
              ch.y = clampedFootY;
              repairs.push(`${shotLabel}: grounded "${charLabel}" Y cleanly onto stage footY.`);
            }
          }
        }
      }

      // Auto-Seat Alignment: when seated/driving alongside a vehicle/chariot and seatOffset is NOT locked,
      // keep character `x` near vehicle's `x` (within ±0.06) and clamp seat Y cleanly inside vehicle cabin bounds
      if ((ch.pose === 'seated' || ch.action === 'driving') && ch.seatOffset === undefined && seatableVehicleProps.length > 0) {
        const effX = ch.x ?? ch.fromX ?? defaultPositionToX(ch.position);
        const nearestVehicle = seatableVehicleProps.reduce((best, cand) => {
          const bx = best.x ?? best.fromX ?? defaultPositionToX(best.position);
          const cx = cand.x ?? cand.fromX ?? defaultPositionToX(cand.position);
          return Math.abs(cx - effX) < Math.abs(bx - effX) ? cand : best;
        }, seatableVehicleProps[0]);
        const vehicleX =
          typeof nearestVehicle.x === 'number' && Number.isFinite(nearestVehicle.x)
            ? nearestVehicle.x
            : typeof nearestVehicle.fromX === 'number' && Number.isFinite(nearestVehicle.fromX)
              ? nearestVehicle.fromX
              : defaultPositionToX(nearestVehicle.position);
        const nearestNonVehicleDist = nonVehicleSeatProps.reduce((minD, np) => {
          const npx = typeof np.x === 'number' && Number.isFinite(np.x) ? np.x : defaultPositionToX(np.position);
          return Math.min(minD, Math.abs(npx - effX));
        }, Infinity);
        const shouldPairWithVehicle = Math.abs(vehicleX - effX) <= nearestNonVehicleDist;
        const vehicleY =
          typeof nearestVehicle.y === 'number' && Number.isFinite(nearestVehicle.y)
            ? nearestVehicle.y
            : 0.78;
        const minCabinY = Math.max(0.45, vehicleY - 0.28);
        const maxCabinY = Math.min(0.86, vehicleY - 0.01);
        const needsSeatSnapY =
          typeof ch.y !== 'number' ||
          !Number.isFinite(ch.y) ||
          ch.y < minCabinY ||
          ch.y > maxCabinY;
        const hasRiderTravelX =
          typeof ch.fromX === 'number' &&
          Number.isFinite(ch.fromX) &&
          typeof ch.toX === 'number' &&
          Number.isFinite(ch.toX);
        const needsSeatSnapX =
          shouldPairWithVehicle &&
          !hasRiderTravelX &&
          (ch.x === undefined || Math.abs(effX - vehicleX) > 0.06);
        if (needsSeatSnapY || needsSeatSnapX) {
          if (needsSeatSnapY) {
            ch.y = round3(clampNum(vehicleY - 0.08, 0.45, 0.86));
          }
          if (needsSeatSnapX) {
            ch.x = round3(clampNum(clampNum(effX, vehicleX - 0.06, vehicleX + 0.06), safeMinX, safeMaxX));
          }
          repairs.push(
            `${shotLabel}: aligned seated "${charLabel}" onto "${nearestVehicle.type}" seat (±0.06 X, cabin Y).`,
          );
        }
      }

      // Protect custom character shapes (facial Z-order & center-face line guard)
      if (Array.isArray(ch.customShapes) && ch.customShapes.length > 0) {
        ch.customShapes = sanitizeCustomCharacterShapes(ch.customShapes, charLabel, repairs);
      }
      if (ch.views && typeof ch.views === 'object') {
        const nextViews = { ...ch.views };
        for (const vk of ['front', 'side', 'back', 'three_quarter', 'left', 'right'] as const) {
          const vs = (nextViews as Record<string, unknown>)[vk];
          if (Array.isArray(vs) && vs.length > 0) {
            (nextViews as Record<string, unknown>)[vk] = sanitizeCustomCharacterShapes(
              vs as BlueprintCustomShape[],
              `${charLabel} (${vk})`,
              repairs,
            );
          }
        }
        ch.views = nextViews;
      }

      return ch;
    });

    // Multi-character horizontal lane collision separation (grounded dry-land main characters not inside vehicles, seated/driving, in water, or auto_crowd background rows)
    const groundedIndices = chars
      .map((c, idx) => ({ c, idx }))
      .filter(
        ({ c }) =>
          !String(c.characterId || '').startsWith('auto_crowd_') &&
          c.action !== 'flying' &&
          c.floating !== true &&
          c.gravity !== false &&
          c.inWater !== true &&
          c.action !== 'swimming' &&
          c.pose !== 'seated' &&
          c.action !== 'driving' &&
          !c.insideProp,
      );

    if (groundedIndices.length >= 2) {
      const separateRowLanes = (rowEntries: typeof groundedIndices) => {
        if (rowEntries.length < 2) return;
        const count = rowEntries.length;
        let targetLanes: number[];
        let minGap: number;
        if (count === 2) {
          targetLanes = isPortrait ? [0.26, 0.74] : [0.25, 0.75];
          minGap = isPortrait ? 0.28 : 0.32;
        } else if (count === 3) {
          targetLanes = isPortrait ? [0.19, 0.5, 0.81] : [0.18, 0.5, 0.82];
          minGap = isPortrait ? 0.22 : 0.24;
        } else if (count >= 8) {
          // 8–24+ crowd: spread cleanly across 0.06..0.94 so no characters stack on 0.82
          const span = 0.94 - 0.06;
          targetLanes = Array.from({ length: count }, (_, i) => round3(0.06 + (i / (count - 1)) * span));
          minGap = round3((span / (count - 1)) * 0.65);
        } else {
          // 4–7 characters: spread evenly across 0.10..0.90
          const span = 0.90 - 0.10;
          targetLanes = Array.from({ length: count }, (_, i) => round3(0.10 + (i / (count - 1)) * span));
          minGap = round3((span / (count - 1)) * 0.72);
        }

        const sortedByX = [...rowEntries].sort((a, b) => {
          const ax = a.c.x ?? a.c.fromX ?? defaultPositionToX(a.c.position);
          const bx = b.c.x ?? b.c.fromX ?? defaultPositionToX(b.c.position);
          return ax - bx;
        });

        let hasOverlap = false;
        for (let i = 0; i < sortedByX.length - 1; i++) {
          const ax = sortedByX[i].c.x ?? sortedByX[i].c.fromX ?? defaultPositionToX(sortedByX[i].c.position);
          const bx =
            sortedByX[i + 1].c.x ??
            sortedByX[i + 1].c.fromX ??
            defaultPositionToX(sortedByX[i + 1].c.position);
          if (Math.abs(bx - ax) < minGap) {
            hasOverlap = true;
            break;
          }
        }

        if (hasOverlap) {
          sortedByX.forEach((entry, laneIdx) => {
            const laneX = targetLanes[Math.min(laneIdx, targetLanes.length - 1)];
            entry.c.x = laneX;
            entry.c.position = xToLogicalPosition(laneX);
          });
          repairs.push(
            `${shotLabel}: separated ${rowEntries.length} overlapping characters into clean ${aspectRatio} lanes.`,
          );
        }

        // Confine walkers (`fromX -> toX`) inside their own lane corridor so they never cross companions
        const edgeMin = count >= 8 ? 0.06 : count >= 4 ? 0.08 : 0.12;
        const edgeMax = count >= 8 ? 0.94 : count >= 4 ? 0.92 : 0.88;
        const corridorPad = count >= 8 ? 0.01 : count >= 4 ? 0.02 : 0.04;
        sortedByX.forEach((entry, laneIdx) => {
          const ch = entry.c;
          if (typeof ch.fromX !== 'number' && typeof ch.toX !== 'number') return;
          const leftBound =
            laneIdx === 0
              ? edgeMin
              : ((sortedByX[laneIdx - 1].c.x ?? targetLanes[laneIdx - 1]) +
                  (ch.x ?? targetLanes[laneIdx])) *
                  0.5 +
                corridorPad;
          const rightBound =
            laneIdx === sortedByX.length - 1
              ? edgeMax
              : ((ch.x ?? targetLanes[laneIdx]) +
                  (sortedByX[laneIdx + 1].c.x ?? targetLanes[Math.min(laneIdx + 1, targetLanes.length - 1)])) *
                  0.5 -
                corridorPad;
          const safeMin = Math.min(leftBound, rightBound);
          const safeMax = Math.max(leftBound, rightBound);
          if (typeof ch.fromX === 'number') {
            ch.fromX = round3(clampNum(ch.fromX, safeMin, safeMax));
          }
          if (typeof ch.toX === 'number') {
            ch.toX = round3(clampNum(ch.toX, safeMin, safeMax));
          }
        });
      };

      if (hasAuthoredMultiRowGroundSanitizer) {
        const rows: Array<{ meanY: number; entries: typeof groundedIndices }> = [];
        for (const entry of groundedIndices) {
          const ey = typeof entry.c.y === 'number' && Number.isFinite(entry.c.y) ? entry.c.y : 0.82;
          const matchedRow = rows.find((r) => Math.abs(r.meanY - ey) <= 0.06);
          if (matchedRow) {
            const n = matchedRow.entries.length;
            matchedRow.meanY = (matchedRow.meanY * n + ey) / (n + 1);
            matchedRow.entries.push(entry);
          } else {
            rows.push({ meanY: ey, entries: [entry] });
          }
        }
        for (const row of rows) {
          separateRowLanes(row.entries);
        }
      } else {
        separateRowLanes(groundedIndices);
      }
    }

    // Auto-Facing Dialogue: explicit `facing` ALWAYS wins; omitted `facing` on standing characters in `talking`/`speaking`/`explaining` auto-orients speakers toward counterpart
    const standingNamedChars = chars.filter(
      (c) =>
        !String(c.characterId || '').startsWith('auto_crowd_') &&
        c.pose !== 'seated' &&
        c.pose !== 'back_view' &&
        c.action !== 'driving',
    );
    if (standingNamedChars.length >= 2) {
      const hasTalkingShot =
        Boolean(nextShot.dialogue || (Array.isArray(nextShot.dialogueTurns) && nextShot.dialogueTurns.length > 0)) ||
        standingNamedChars.some(
          (c) => c.action === 'talking' || c.action === 'speaking' || c.action === 'explaining',
        );
      if (hasTalkingShot) {
        let orientedCount = 0;
        for (const ch of standingNamedChars) {
          if (ch.facing || ch.turnDeg !== undefined || ch.turnYaw !== undefined) continue;
          const myX = ch.x ?? ch.fromX ?? defaultPositionToX(ch.position);
          let nearestPeer: BlueprintCharacterSpec | null = null;
          let bestDist = Infinity;
          for (const peer of standingNamedChars) {
            if (peer === ch) continue;
            const peerX = peer.x ?? peer.fromX ?? defaultPositionToX(peer.position);
            const dx = Math.abs(peerX - myX);
            if (dx >= 0.04 && dx < bestDist) {
              bestDist = dx;
              nearestPeer = peer;
            }
          }
          if (nearestPeer) {
            const peerX = nearestPeer.x ?? nearestPeer.fromX ?? defaultPositionToX(nearestPeer.position);
            ch.facing = myX <= peerX ? 'right' : 'left';
            orientedCount++;
          }
        }
        if (orientedCount > 0) {
          repairs.push(`${shotLabel}: auto-oriented standing dialogue character(s) to face counterpart.`);
        }
      }
    }

    nextShot.characters = chars;
  }

  // 3. Universal Prop Safe-Area Clamping, Z-Index Normalization & Face-Clearance Guardrail
  if (Array.isArray(nextShot.props) && nextShot.props.length > 0) {
    const hasChars = Array.isArray(nextShot.characters) && nextShot.characters.length > 0;
    const charBoxes = hasChars
      ? (nextShot.characters || []).map((ch) => {
          const cx = ch.x ?? ch.fromX ?? defaultPositionToX(ch.position);
          const cyFoot = ch.action === 'flying' ? (ch.y ?? 0.28) : (ch.y ?? 0.82);
          const scale = ch.scale ?? 1.0;
          const halfW = (isPortrait ? 0.14 : 0.095) * clampNum(scale, 0.65, 1.5);
          const headTop = Math.max(0.08, cyFoot - 0.38 * clampNum(scale, 0.65, 1.4));
          const torsoBot = Math.max(headTop + 0.1, cyFoot - 0.1 * clampNum(scale, 0.65, 1.4));
          return { cx, halfW, headTop, torsoBot };
        })
      : [];
    const hideHud = nextShot.hideHud === true;
    const safePropMinY = hideHud ? 0.06 : isPortrait ? 0.16 : 0.12;
    const safePropMaxY = hideHud ? 0.94 : 0.86;

    nextShot.props = nextShot.props.map((rawProp) => {
      const prop: BlueprintPropSpec = { ...rawProp };
      if (typeof prop.zIndex === 'number' && Number.isFinite(prop.zIndex)) {
        prop.zIndex = Math.round(clampNum(prop.zIndex, -100, 200));
      }
      if (prop.speechBubble !== undefined) {
        const cleanBubble = normalizeSpeechBubbleSpec(prop.speechBubble);
        if (cleanBubble) {
          prop.speechBubble = cleanBubble;
        } else {
          delete prop.speechBubble;
        }
      }
      const hasPropTravel =
        typeof prop.fromX === 'number' ||
        typeof prop.toX === 'number' ||
        typeof prop.fromY === 'number' ||
        typeof prop.toY === 'number';
      if (!hasPropTravel && !prop.attachTo) {
        if (typeof prop.x === 'number' && Number.isFinite(prop.x) && prop.x >= 0 && prop.x <= 1) {
          const cxProp = round3(clampNum(prop.x, 0.08, 0.92));
          if (Math.abs(cxProp - prop.x) > 0.005) {
            prop.x = cxProp;
            repairs.push(`${shotLabel}: clamped prop "${prop.type}" X inside safe zone (0.08..0.92).`);
          }
        }
        if (
          prop.lockFeetToGround === true &&
          typeof prop.y === 'number' &&
          Number.isFinite(prop.y) &&
          prop.y >= 0 &&
          prop.y <= 1
        ) {
          const cyProp = round3(clampNum(prop.y, safePropMinY, safePropMaxY));
          if (Math.abs(cyProp - prop.y) > 0.005) {
            prop.y = cyProp;
            repairs.push(`${shotLabel}: clamped prop "${prop.type}" Y inside safe zone.`);
          }
        }
      }

      const isEnclosure = ENCLOSURE_PROP_TYPES.has(prop.type);
      // Exempt socket-attached props (held weapons, staffs, diyas, crowns, capes) from face-clearance demotion
      if (hasChars && prop.layer === 'front_overlay' && !isEnclosure && !prop.attachTo) {
        const px =
          typeof prop.x === 'number'
            ? prop.x
            : prop.position === 'left' || prop.position === 'top_left' || prop.position === 'bottom_left'
              ? 0.22
              : prop.position === 'right' || prop.position === 'top_right' || prop.position === 'bottom_right'
                ? 0.78
                : 0.5;
        const py =
          typeof prop.y === 'number'
            ? prop.y
            : prop.position === 'top_left' || prop.position === 'top_right'
              ? 0.26
              : prop.position === 'bottom_left' || prop.position === 'bottom_right'
                ? 0.72
                : 0.62;
        const propHalfW = 0.09 * clampNum(prop.scale ?? 1, 0.4, 3.5);
        const propHalfH = 0.11 * clampNum(prop.scale ?? 1, 0.4, 3.5);
        const hitsFaceOrTorso = charBoxes.some(
          (cb) =>
            px + propHalfW > cb.cx - cb.halfW &&
            px - propHalfW < cb.cx + cb.halfW &&
            py + propHalfH > cb.headTop &&
            py - propHalfH < cb.torsoBot,
        );
        if (hitsFaceOrTorso) {
          prop.layer = 'behind_character';
          repairs.push(
            `${shotLabel}: moved non-enclosure prop "${prop.type}" to behind_character so it never crosses a character's face.`,
          );
        }
      }
      return prop;
    });
  }

  // 3b. Strip out-of-bounds negative-Y polygon/polyline shapes from stage backgrounds & layers
  if (Array.isArray(nextShot.backgroundShapes) && nextShot.backgroundShapes.length > 0) {
    const stripBgRes = stripOutOfBoundsNegativeYPolygons(nextShot.backgroundShapes);
    if (stripBgRes.strippedCount > 0) {
      nextShot.backgroundShapes = stripBgRes.shapes;
      repairs.push(`${shotLabel}: stripped ${stripBgRes.strippedCount} out-of-bounds negative-Y background polygon(s).`);
    }
  }
  if (Array.isArray(nextShot.layers) && nextShot.layers.length > 0) {
    nextShot.layers = nextShot.layers.map((ly, lIdx) => {
      if (!ly || !Array.isArray(ly.shapes) || ly.shapes.length === 0) return ly;
      const stripLayerRes = stripOutOfBoundsNegativeYPolygons(ly.shapes);
      if (stripLayerRes.strippedCount > 0) {
        repairs.push(`${shotLabel} layer #${lIdx + 1}: stripped ${stripLayerRes.strippedCount} out-of-bounds negative-Y polygon(s).`);
        return { ...ly, shapes: stripLayerRes.shapes };
      }
      return ly;
    });
  }

  // 4. Shot-level duration fallback ONLY when authored durationSec is missing/invalid (never overwrite explicit JSON durationSec!)
  const minValidShotDur = options?.hasLockedExternalAudio ? 0.25 : 0.5;
  const hasExplicitShotDur =
    typeof nextShot.durationSec === 'number' &&
    Number.isFinite(nextShot.durationSec) &&
    nextShot.durationSec >= minValidShotDur;
  if (!hasExplicitShotDur && !options?.hasLockedExternalAudio && typeof nextShot.narration === 'string' && nextShot.narration.trim()) {
    const words = countWords(nextShot.narration);
    if (words >= 4) {
      nextShot.durationSec = round1(clampNum(words / 2.6 + 0.45, 2.0, 15.0));
    }
  }

  return nextShot;
}

export interface BlueprintSanitizeResult {
  normalized: NormalizedStoryboardDoc;
  repairs: string[];
  warnings: string[];
  contractAttached: boolean;
}

/**
 * Layer 2 Master Guardrail:
 * Deterministically normalizes and protects an entire `NormalizedStoryboardDoc`
 * on every upload, paste, import, AI patch, local compilation, and pre-render pass.
 */
export function sanitizeAndNormalizeBlueprint(
  inputDoc: NormalizedStoryboardDoc,
  options?: {
    aspectRatio?: RenderAspectRatio;
    hasLockedExternalAudio?: boolean;
    enabled?: boolean;
    forceRun?: boolean;
  },
): BlueprintSanitizeResult {
  const shouldSanitize =
    options?.forceRun === true
      ? true
      : (options?.enabled ?? loadAutoFixSanitizeJsonMode());
  const rawScenes = Array.isArray(inputDoc.scenes) ? inputDoc.scenes : [];
  const docAssetLibrary = (inputDoc as NormalizedStoryboardDoc & { assetLibrary?: BlueprintAssetLibrary }).assetLibrary;
  const effectiveAssetLibrary = mergeVaultIntoAssetLibrary(docAssetLibrary);

  // Always expand root `assetLibrary` (`$ref` / `assetRef` / `backgroundAssetRef`) + optional IndexedDB Vault
  // (when Vault toggle is ON) onto embedded blueprintShots so custom geometry works seamlessly in BOTH modes.
  const scenesWithResolvedAssets: StoryboardSceneItem[] = effectiveAssetLibrary
    ? rawScenes.map((scene) => {
        if (!scene.customAnim?.blueprintShot) return scene;
        const [resolvedBp] = resolveBlueprintAssetLibraryShots(
          [scene.customAnim.blueprintShot],
          effectiveAssetLibrary,
        );
        return {
          ...scene,
          customAnim: {
            ...scene.customAnim,
            blueprintShot: resolvedBp,
          },
        };
      })
    : rawScenes;

  // Strict Untouched Mode (OFF): preserve exact authored coordinates, shapes, layers & durations
  if (!shouldSanitize) {
    return {
      normalized: {
        ...inputDoc,
        scenes: scenesWithResolvedAssets,
      },
      repairs: [],
      warnings: [],
      contractAttached: Boolean(inputDoc._aiStrictContract),
    };
  }

  const aspectRatio: RenderAspectRatio = options?.aspectRatio || '9:16';
  const hasLockedExternalAudio = Boolean(options?.hasLockedExternalAudio);
  const repairs: string[] = [];
  const warnings: string[] = [];

  const safeScenes: StoryboardSceneItem[] = scenesWithResolvedAssets.map((rawScene, idx) => {
    const scene: StoryboardSceneItem = { ...rawScene };
    const shotLabel = `Shot #${idx + 1}`;

    // Scrub raw JSON/schema artifacts from scene-level narration, caption & SSML
    const rawNarr = typeof scene.narration === 'string' ? scene.narration : '';
    const cleanNarr = stripJsonAndSchemaArtifacts(rawNarr);
    if (rawNarr.trim() && cleanNarr !== rawNarr.trim()) {
      repairs.push(`${shotLabel}: removed raw JSON/schema keys from scene narration.`);
    }

    const rawCap = typeof scene.caption === 'string' ? scene.caption : '';
    const cleanCap = stripJsonAndSchemaArtifacts(rawCap);
    if (rawCap.trim() && cleanCap !== rawCap.trim()) {
      repairs.push(`${shotLabel}: removed raw JSON/schema keys from scene caption.`);
    }

    const isBlueprintShot = Boolean(scene.customAnim?.blueprintShot);
    const cleanTitle = typeof scene.title === 'string' ? stripJsonAndSchemaArtifacts(scene.title) : '';
    const finalNarration = isBlueprintShot
      ? cleanNarr || cleanCap || cleanTitle || ''
      : cleanNarr || cleanCap || cleanTitle || `Scene ${idx + 1}`;
    const finalCaption = cleanCap || finalNarration.slice(0, 96);

    scene.narration = finalNarration;
    scene.caption = finalCaption;
    if (typeof scene.elevenlabs_script === 'string') {
      const cleanSsml = stripJsonAndSchemaArtifacts(scene.elevenlabs_script);
      scene.elevenlabs_script = cleanSsml || finalNarration;
    } else {
      scene.elevenlabs_script = finalNarration;
    }

    // Preserve explicit authored or audio-synced durationSec strictly (allow fast cuts down to 0.5s, 0.25s with locked audio)
    const hasLockedExternalAudio = Boolean(options?.hasLockedExternalAudio);
    const minValidDur = hasLockedExternalAudio ? 0.25 : 0.5;
    const minClampDur = hasLockedExternalAudio ? 0.25 : 0.5;
    const rawExplicitDur =
      typeof scene.durationSec === 'number' && Number.isFinite(scene.durationSec) && scene.durationSec >= minValidDur
        ? scene.durationSec
        : typeof scene.duration_sec === 'number' && Number.isFinite(scene.duration_sec) && scene.duration_sec >= minValidDur
          ? scene.duration_sec
          : typeof scene.customAnim?.blueprintShot?.durationSec === 'number' &&
              Number.isFinite(scene.customAnim.blueprintShot.durationSec) &&
              scene.customAnim.blueprintShot.durationSec >= minValidDur
            ? scene.customAnim.blueprintShot.durationSec
            : undefined;
    let nextDur =
      rawExplicitDur !== undefined
        ? hasLockedExternalAudio
          ? Math.round(clampNum(rawExplicitDur, minClampDur, BLUEPRINT_CONTRACT_BOUNDS.durationSec.max) * 100) / 100
          : Math.round(clampNum(rawExplicitDur, minClampDur, BLUEPRINT_CONTRACT_BOUNDS.durationSec.max) * 100) / 100
        : 4.0;

    if (rawExplicitDur === undefined && !hasLockedExternalAudio) {
      const wc = countWords(finalNarration);
      if (wc >= 4) {
        nextDur = round1(clampNum(wc / 2.6 + 0.45, 2.0, 15.0));
      }
    }
    scene.durationSec = nextDur;
    scene.duration_sec = nextDur;

    // Sanitize embedded `customAnim.blueprintShot` when present
    if (scene.customAnim?.blueprintShot) {
      const sanitizedBp = sanitizeBlueprintShotSpec(
        {
          ...scene.customAnim.blueprintShot,
          narration: scene.customAnim.blueprintShot.narration || finalNarration,
          captionText: scene.customAnim.blueprintShot.captionText || finalCaption,
          durationSec: nextDur,
        },
        {
          aspectRatio,
          shotIndex: idx,
          repairs,
          warnings,
          hasLockedExternalAudio: true, // already rebalanced above
          forceRun: true,
        },
      );
      scene.customAnim = {
        ...scene.customAnim,
        blueprintShot: sanitizedBp,
      };
    }

    return scene;
  });

  const joinedNarration =
    safeScenes
      .map((s) => s.narration)
      .filter(Boolean)
      .join(' ')
      .trim() || stripJsonAndSchemaArtifacts(inputDoc.narration || '');
  const joinedSsml =
    safeScenes
      .map((s) => s.elevenlabs_script || s.narration)
      .filter(Boolean)
      .join(' ')
      .trim() || joinedNarration;

  const compactContract = createCompactAiBuilderContract();
  const { _aiStrictContract: _legacyStrict, ...restDoc } = inputDoc;
  let cleanedAssetLibrary = restDoc.assetLibrary;
  if (cleanedAssetLibrary?.backgrounds && typeof cleanedAssetLibrary.backgrounds === 'object') {
    const nextBgs: NonNullable<BlueprintAssetLibrary['backgrounds']> = {};
    let changedAssetBgs = false;
    for (const [bk, bv] of Object.entries(cleanedAssetLibrary.backgrounds)) {
      if (!bv || typeof bv !== 'object') {
        nextBgs[bk] = bv;
        continue;
      }
      let nextBg = bv;
      if (Array.isArray(bv.backgroundShapes) && bv.backgroundShapes.length > 0) {
        const stripRes = stripOutOfBoundsNegativeYPolygons(bv.backgroundShapes);
        if (stripRes.strippedCount > 0) {
          nextBg = { ...nextBg, backgroundShapes: stripRes.shapes };
          changedAssetBgs = true;
          repairs.push(`Background "${bk}": stripped ${stripRes.strippedCount} out-of-bounds negative-Y polygon(s).`);
        }
      }
      if (Array.isArray(bv.layers) && bv.layers.length > 0) {
        let layerChanged = false;
        const nextLayers = bv.layers.map((ly, lIdx) => {
          if (!ly || !Array.isArray(ly.shapes) || ly.shapes.length === 0) return ly;
          const stripLayerRes = stripOutOfBoundsNegativeYPolygons(ly.shapes);
          if (stripLayerRes.strippedCount > 0) {
            layerChanged = true;
            repairs.push(`Background "${bk}" layer #${lIdx + 1}: stripped ${stripLayerRes.strippedCount} out-of-bounds negative-Y polygon(s).`);
            return { ...ly, shapes: stripLayerRes.shapes };
          }
          return ly;
        });
        if (layerChanged) {
          nextBg = { ...nextBg, layers: nextLayers };
          changedAssetBgs = true;
        }
      }
      nextBgs[bk] = nextBg;
    }
    if (changedAssetBgs) {
      cleanedAssetLibrary = {
        ...cleanedAssetLibrary,
        backgrounds: nextBgs,
      };
    }
  }
  const normalized: NormalizedStoryboardDoc = {
    _aiBuilderContract: compactContract as unknown as Record<string, unknown>,
    ...restDoc,
    ...(cleanedAssetLibrary ? { assetLibrary: cleanedAssetLibrary } : {}),
    schemaVersion: inputDoc.schemaVersion === '4.4' ? '4.4' : 'omniflow-master-blueprint-v4',
    title: stripJsonAndSchemaArtifacts(inputDoc.title || '') || 'OmniFlow Video Blueprint',
    caption: safeScenes[0]?.caption || stripJsonAndSchemaArtifacts(inputDoc.caption || '') || 'OmniFlow Video Blueprint',
    narration: joinedNarration,
    elevenlabs_script: joinedSsml,
    scenes: safeScenes,
  };

  const guardrailWarnings = collectBlueprintImportGuardrailWarnings(normalized);
  return {
    normalized,
    repairs: Array.from(new Set(repairs)).slice(0, 12),
    warnings: Array.from(new Set([...warnings, ...guardrailWarnings])).slice(0, 16),
    contractAttached: true,
  };
}
