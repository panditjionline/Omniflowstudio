/**
 * OmniFlow Phase 1 Pure-TS Helper: `assetLibrary.models3d` & `assetRef` Expander
 *
 * - Zero `three` imports (safe for validator, preflight, and 2D bundles).
 * - Strictly opt-in: shots without `meshes[].assetRef` / `meshes[].refModel` pass through untouched.
 * - Expands reusable 3D rigs/props from root `assetLibrary.models3d` into root transform
 *   groups + namespaced child meshes/materials while enforcing Batch 4 tier caps
 *   (`draft`/`balanced`/`master`/`ultra`).
 * - Supports `refModel` alias alongside `assetRef`, explicit `idPrefix`, and automatic
 *   `parentId` / `meshOverrides` / `gazeTarget` / `expressionTrack.targets` remapping.
 * - Never mutates input JSON objects.
 */

import {
  resolveWebgl3dTierCaps,
  WEBGL3D_BASE_MAX_MESHES,
  WEBGL3D_MAX_MATERIALS_CAP,
} from './phase5CapEfficiency';

export const WEBGL3D_EXPANDER_MAX_MESHES = WEBGL3D_BASE_MAX_MESHES;
export const WEBGL3D_EXPANDER_MAX_MATERIALS = WEBGL3D_MAX_MATERIALS_CAP;

export interface Webgl3dModelAssetActionSpec {
  keyframes?: unknown[];
  proceduralMotion?: unknown;
  spinDegPerSec?: unknown;
  blink?: unknown;
  audioReactive?: unknown;
  gazeTarget?: unknown;
}

export interface Webgl3dModelAssetDef {
  materials?: unknown[];
  meshes?: unknown[];
  defaultAction?: string;
  actions?: Record<string, Webgl3dModelAssetActionSpec>;
}

export interface Webgl3dAssetExpansionDiagnostic {
  severity: 'error' | 'warning';
  path: string;
  code: string;
  message: string;
}

export interface Webgl3dAssetExpansionResult {
  config: Record<string, unknown>;
  didExpand: boolean;
  expandedRefCount: number;
  diagnostics: Webgl3dAssetExpansionDiagnostic[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function cloneJsonValue<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => cloneJsonValue(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] = cloneJsonValue(v);
  }
  return out as T;
}

function findModelAssetEntry(
  modelsMap: Record<string, unknown> | undefined,
  rawRef: string,
): { key: string; def: Record<string, unknown> } | null {
  if (!modelsMap || typeof modelsMap !== 'object') return null;
  const ref = rawRef.trim();
  if (!ref) return null;
  if (isPlainObject(modelsMap[ref])) {
    return { key: ref, def: modelsMap[ref] as Record<string, unknown> };
  }
  const lower = ref.toLowerCase();
  for (const [k, v] of Object.entries(modelsMap)) {
    if (k.toLowerCase() === lower && isPlainObject(v)) {
      return { key: k, def: v };
    }
  }
  return null;
}

function getRawModelRefName(entry: unknown): string {
  if (!isPlainObject(entry)) return '';
  if (typeof entry.assetRef === 'string' && entry.assetRef.trim().length > 0) {
    return entry.assetRef.trim();
  }
  if (typeof entry.refModel === 'string' && entry.refModel.trim().length > 0) {
    return entry.refModel.trim();
  }
  return '';
}

function getRawModelRefField(entry: Record<string, unknown>): 'assetRef' | 'refModel' {
  if (typeof entry.assetRef === 'string' && entry.assetRef.trim().length > 0) {
    return 'assetRef';
  }
  return 'refModel';
}

function remapExpressionTargets(
  rawExprTrack: unknown,
  internalIdMap: Map<string, string>,
): unknown {
  if (!isPlainObject(rawExprTrack) || !isPlainObject(rawExprTrack.targets)) {
    return rawExprTrack;
  }
  const origTargets = rawExprTrack.targets;
  let changed = false;
  const nextTargets: Record<string, unknown> = {};
  for (const [role, val] of Object.entries(origTargets)) {
    if (typeof val === 'string') {
      const mapped = internalIdMap.get(val.trim());
      if (mapped) {
        nextTargets[role] = mapped;
        changed = true;
        continue;
      }
    }
    nextTargets[role] = val;
  }
  return changed ? { ...rawExprTrack, targets: nextTargets } : rawExprTrack;
}

function remapGazeTarget(
  rawGaze: unknown,
  internalIdMap: Map<string, string>,
): unknown {
  if (typeof rawGaze === 'string') {
    const t = rawGaze.trim();
    return internalIdMap.get(t) ?? rawGaze;
  }
  if (isPlainObject(rawGaze) && typeof rawGaze.target === 'string') {
    const t = rawGaze.target.trim();
    const mapped = internalIdMap.get(t);
    if (mapped) {
      return { ...rawGaze, target: mapped };
    }
  }
  return rawGaze;
}

/**
 * Expands `meshes[].assetRef` / `meshes[].refModel` entries inside a `webgl3d` / `scene3d` object
 * against `assetLibrary.models3d`. Leaves shots without any ref untouched (`didExpand: false`).
 */
export function expandWebgl3dAssetRefs(
  rawCfg: unknown,
  models3dMap: Record<string, unknown> | undefined,
  cfgPath = '$.webgl3d',
): Webgl3dAssetExpansionResult {
  const diagnostics: Webgl3dAssetExpansionDiagnostic[] = [];
  if (!isPlainObject(rawCfg)) {
    return { config: {}, didExpand: false, expandedRefCount: 0, diagnostics };
  }
  const rawMeshes = Array.isArray(rawCfg.meshes) ? rawCfg.meshes : null;
  if (!rawMeshes || rawMeshes.length === 0) {
    return { config: rawCfg, didExpand: false, expandedRefCount: 0, diagnostics };
  }

  const hasAnyAssetRef = rawMeshes.some((m) => getRawModelRefName(m).length > 0);
  if (!hasAnyAssetRef) {
    return { config: rawCfg, didExpand: false, expandedRefCount: 0, diagnostics };
  }

  const qualityMode =
    typeof rawCfg.quality === 'string'
      ? rawCfg.quality
      : isPlainObject(rawCfg.quality) && typeof rawCfg.quality.mode === 'string'
        ? rawCfg.quality.mode
        : null;
  const tierCaps = resolveWebgl3dTierCaps(
    qualityMode,
    rawCfg.mergeStatic === true,
    false,
  );
  const effectiveMaterialCap = tierCaps.maxMaterials;
  const effectiveMeshCap = tierCaps.maxMeshes;

  const mergedMaterials: Record<string, unknown>[] = [];
  const addedMaterialIds = new Set<string>();
  const registerMaterial = (matObj: Record<string, unknown>, idOverride?: string): string | undefined => {
    const nextMat = cloneJsonValue(matObj);
    const id = idOverride ?? (typeof nextMat.id === 'string' ? nextMat.id.trim() : '');
    if (id) {
      if (addedMaterialIds.has(id)) return id;
      nextMat.id = id;
      addedMaterialIds.add(id);
    }
    if (mergedMaterials.length >= effectiveMaterialCap) {
      return id || undefined;
    }
    mergedMaterials.push(nextMat);
    return id || undefined;
  };

  if (Array.isArray(rawCfg.materials)) {
    for (const m of rawCfg.materials) {
      if (isPlainObject(m)) registerMaterial(m);
    }
  }

  const usedInstanceIds = new Set<string>();
  // Reserve explicit non-ref IDs first so generated instance IDs never collide
  for (const m of rawMeshes) {
    if (isPlainObject(m) && !getRawModelRefName(m)) {
      if (typeof m.id === 'string' && m.id.trim()) usedInstanceIds.add(m.id.trim());
    }
  }

  const expandedMeshes: unknown[] = [];
  const remappedMeshOverrides: Record<string, unknown> = isPlainObject(rawCfg.meshOverrides)
    ? cloneJsonValue(rawCfg.meshOverrides)
    : {};
  let hasRemappedMeshOverrides = isPlainObject(rawCfg.meshOverrides);
  const unambiguousOrigIdMap = new Map<string, string | null>();
  let expandedRefCount = 0;
  let matCapWarned = false;
  let meshCapWarned = false;

  for (let i = 0; i < rawMeshes.length; i++) {
    const entry = rawMeshes[i];
    const refKeyRaw = getRawModelRefName(entry);
    if (!isPlainObject(entry) || !refKeyRaw) {
      expandedMeshes.push(cloneJsonValue(entry));
      continue;
    }

    const refField = getRawModelRefField(entry);
    const entryPath = `${cfgPath}.meshes[${i}]`;
    const found = findModelAssetEntry(models3dMap, refKeyRaw);
    if (!found) {
      diagnostics.push({
        severity: 'error',
        path: `${entryPath}.${refField}`,
        code: 'WEBGL3D_MISSING_MODEL_ASSET_REF',
        message: `${refField} "${refKeyRaw}" was not found in assetLibrary.models3d.`,
      });
      continue;
    }

    const defMeshes = Array.isArray(found.def.meshes) ? found.def.meshes : null;
    if (!defMeshes || defMeshes.length === 0) {
      diagnostics.push({
        severity: 'warning',
        path: `${entryPath}.${refField}`,
        code: 'WEBGL3D_EMPTY_MODEL_ASSET',
        message: `assetLibrary.models3d["${found.key}"] has no meshes[]; skipping instance.`,
      });
      continue;
    }

    expandedRefCount += 1;
    const explicitIdPrefix =
      typeof entry.idPrefix === 'string' && entry.idPrefix.trim()
        ? entry.idPrefix.trim().replace(/__+$/, '')
        : '';
    const baseInstId =
      typeof entry.id === 'string' && entry.id.trim()
        ? entry.id.trim()
        : explicitIdPrefix || `${found.key}_${expandedRefCount}`;
    let instId = baseInstId;
    let suffix = 2;
    while (usedInstanceIds.has(instId)) {
      instId = `${baseInstId}_${suffix++}`;
    }
    usedInstanceIds.add(instId);
    const childPrefix = explicitIdPrefix || instId;

    // Register shared model materials under namespaced keys (reused across multiple instances)
    const modelMatMap = new Map<string, string>();
    const modelMatObjById = new Map<string, Record<string, unknown>>();
    if (Array.isArray(found.def.materials)) {
      for (const rawMat of found.def.materials) {
        if (!isPlainObject(rawMat)) continue;
        const origId = typeof rawMat.id === 'string' ? rawMat.id.trim() : '';
        const namespacedId = origId ? `${found.key}__${origId}` : `${found.key}__mat_${modelMatMap.size}`;
        if (origId) {
          modelMatMap.set(origId, namespacedId);
          modelMatObjById.set(origId, rawMat);
        }
        if (mergedMaterials.length >= effectiveMaterialCap && !addedMaterialIds.has(namespacedId)) {
          if (!matCapWarned) {
            matCapWarned = true;
            diagnostics.push({
              severity: 'warning',
              path: `${cfgPath}.materials`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `Expanded assetLibrary.models3d materials exceed cap of ${effectiveMaterialCap}; extra materials are ignored.`,
            });
          }
        } else {
          registerMaterial(rawMat, namespacedId);
        }
      }
    }

    // Optional per-instance material overrides: `{ [origMatId]: { color, ... } }`
    const overrides = isPlainObject(entry.materialOverrides)
      ? (entry.materialOverrides as Record<string, unknown>)
      : null;
    if (overrides) {
      for (const [origMatId, patch] of Object.entries(overrides)) {
        if (!isPlainObject(patch)) continue;
        const baseMat = modelMatObjById.get(origMatId);
        const overrideId = `${instId}__${origMatId}`;
        if (mergedMaterials.length < effectiveMaterialCap) {
          registerMaterial({ ...(baseMat || {}), ...patch }, overrideId);
          modelMatMap.set(origMatId, overrideId);
        }
      }
    }

    // Build internal ID map for parentId, gazeTarget, expressionTrack.targets & meshOverrides remapping
    const internalIdMap = new Map<string, string>();
    for (let ci = 0; ci < defMeshes.length; ci++) {
      const child = defMeshes[ci];
      if (!isPlainObject(child)) continue;
      if (typeof child.id === 'string' && child.id.trim()) {
        const origKey = child.id.trim();
        const mappedKey = `${childPrefix}__${origKey}`;
        internalIdMap.set(origKey, mappedKey);
        if (!unambiguousOrigIdMap.has(origKey)) {
          unambiguousOrigIdMap.set(origKey, mappedKey);
        } else {
          unambiguousOrigIdMap.set(origKey, null);
        }
      }
    }

    // Remap instance-level entry.meshOverrides into shot meshOverrides
    if (isPlainObject(entry.meshOverrides)) {
      for (const [ovKey, ovVal] of Object.entries(entry.meshOverrides)) {
        const trimmedKey = ovKey.trim();
        const targetId = internalIdMap.get(trimmedKey) ?? `${childPrefix}__${trimmedKey}`;
        remappedMeshOverrides[targetId] = cloneJsonValue(ovVal);
        hasRemappedMeshOverrides = true;
      }
    }

    // Optional action preset (`entry.action` or `def.defaultAction`) applied to instance root group
    const actionName =
      typeof entry.action === 'string' && entry.action.trim()
        ? entry.action.trim()
        : typeof found.def.defaultAction === 'string' && found.def.defaultAction.trim()
          ? found.def.defaultAction.trim()
          : '';
    const actionsObj = isPlainObject(found.def.actions) ? found.def.actions : null;
    const actionSpec =
      actionName && actionsObj && isPlainObject(actionsObj[actionName])
        ? (actionsObj[actionName] as Webgl3dModelAssetActionSpec)
        : null;

    // Emit instance root transform group
    const rootGroup: Record<string, unknown> = {
      id: instId,
      kind: 'group',
      ...(entry.parentId !== undefined ? { parentId: entry.parentId } : {}),
      ...(entry.pivotOffset !== undefined ? { pivotOffset: cloneJsonValue(entry.pivotOffset) } : {}),
      position: entry.position !== undefined ? cloneJsonValue(entry.position) : [0, 0, 0],
      ...(entry.rotationDeg !== undefined ? { rotationDeg: cloneJsonValue(entry.rotationDeg) } : {}),
      ...(entry.scale !== undefined ? { scale: cloneJsonValue(entry.scale) } : {}),
      ...(entry.keyframes !== undefined
        ? { keyframes: cloneJsonValue(entry.keyframes) }
        : actionSpec?.keyframes !== undefined
          ? { keyframes: cloneJsonValue(actionSpec.keyframes) }
          : {}),
      ...(entry.proceduralMotion !== undefined
        ? { proceduralMotion: cloneJsonValue(entry.proceduralMotion) }
        : actionSpec?.proceduralMotion !== undefined
          ? { proceduralMotion: cloneJsonValue(actionSpec.proceduralMotion) }
          : {}),
      ...(entry.spinDegPerSec !== undefined
        ? { spinDegPerSec: cloneJsonValue(entry.spinDegPerSec) }
        : actionSpec?.spinDegPerSec !== undefined
          ? { spinDegPerSec: cloneJsonValue(actionSpec.spinDegPerSec) }
          : {}),
      ...(entry.expressionTrack !== undefined
        ? { expressionTrack: remapExpressionTargets(cloneJsonValue(entry.expressionTrack), internalIdMap) }
        : (found.def as Record<string, unknown>).expressionTrack !== undefined
          ? { expressionTrack: remapExpressionTargets(cloneJsonValue((found.def as Record<string, unknown>).expressionTrack), internalIdMap) }
          : {}),
    };
    expandedMeshes.push(rootGroup);

    // Emit cloned & remapped child meshes
    for (let ci = 0; ci < defMeshes.length; ci++) {
      const rawChild = defMeshes[ci];
      if (!isPlainObject(rawChild)) continue;
      const child = cloneJsonValue(rawChild);
      const origChildId = typeof child.id === 'string' && child.id.trim() ? child.id.trim() : `part_${ci}`;
      child.id = `${childPrefix}__${origChildId}`;

      const origParent = typeof child.parentId === 'string' ? child.parentId.trim() : '';
      child.parentId = origParent && internalIdMap.has(origParent) ? internalIdMap.get(origParent) : instId;

      if (typeof child.materialId === 'string' && child.materialId.trim()) {
        const mappedMatId = modelMatMap.get(child.materialId.trim());
        if (mappedMatId) child.materialId = mappedMatId;
      }

      if (child.gazeTarget !== undefined) {
        child.gazeTarget = remapGazeTarget(child.gazeTarget, internalIdMap);
      }
      if (child.expressionTrack !== undefined) {
        child.expressionTrack = remapExpressionTargets(child.expressionTrack, internalIdMap);
      }

      // Instance-level optional flag propagation
      if (entry.fog !== undefined && child.fog === undefined) child.fog = entry.fog;
      if (entry.castShadow !== undefined && child.castShadow === undefined) child.castShadow = entry.castShadow;
      if (entry.receiveShadow !== undefined && child.receiveShadow === undefined) child.receiveShadow = entry.receiveShadow;

      expandedMeshes.push(child);
    }
  }

  // Remap unambiguous unprefixed top-level meshOverrides keys targeting expanded child IDs
  if (hasRemappedMeshOverrides) {
    for (const [origKey, mappedId] of unambiguousOrigIdMap.entries()) {
      if (mappedId && Object.prototype.hasOwnProperty.call(remappedMeshOverrides, origKey)) {
        if (!Object.prototype.hasOwnProperty.call(remappedMeshOverrides, mappedId)) {
          remappedMeshOverrides[mappedId] = remappedMeshOverrides[origKey];
        }
        delete remappedMeshOverrides[origKey];
      }
    }
  }

  let finalMeshes = expandedMeshes;
  if (finalMeshes.length > effectiveMeshCap) {
    if (!meshCapWarned) {
      meshCapWarned = true;
      diagnostics.push({
        severity: 'warning',
        path: `${cfgPath}.meshes`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `Expanded meshes[] (${finalMeshes.length}) exceeds ${tierCaps.effectiveQuality} tier cap of ${effectiveMeshCap}; extra meshes are dropped.`,
      });
    }
    finalMeshes = finalMeshes.slice(0, effectiveMeshCap);
  }

  const nextConfig: Record<string, unknown> = {
    ...rawCfg,
    meshes: finalMeshes,
    ...(mergedMaterials.length > 0 ? { materials: mergedMaterials } : {}),
    ...(hasRemappedMeshOverrides ? { meshOverrides: remappedMeshOverrides } : {}),
    ...(isPlainObject(rawCfg.expressionTrack)
      ? {
          expressionTrack: remapExpressionTargets(
            cloneJsonValue(rawCfg.expressionTrack),
            new Map(
              Array.from(unambiguousOrigIdMap.entries()).filter(
                (pair): pair is [string, string] => typeof pair[1] === 'string',
              ),
            ),
          ),
        }
      : {}),
  };

  return {
    config: nextConfig,
    didExpand: true,
    expandedRefCount,
    diagnostics,
  };
}
