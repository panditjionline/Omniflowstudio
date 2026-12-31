/**
 * OmniFlow Phase 2 Opt-In Helper: Curved & Extruded Geometry Builders
 * (`geometry: "extrude"` & `geometry: "tube"`) purely from JSON point arrays.
 *
 * Strictly capped for 1080x1920 @ 60fps mobile export safety:
 * - `extrude`: <= 32 outline points, `curveSegments <= 12`, sanitized duplicate vertices.
 * - `tube`: <= 32 3D path points, `tubularSegments <= 24`, `radialSegments <= 8`, optional `radiusTaper`.
 *
 * Zero top-level runtime `three` import (`import type` only).
 */

import type * as ThreeNS from 'three';
import {
  normalizeWebgl3dTubeRadiusSpec,
  sampleTubeRadiusAtU,
  type Webgl3dTubeRadiusStopInput,
} from './phase6CutawayAndTube';

export const WEBGL3D_MAX_EXTRUDE_POINTS = 32;
export const WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS = 64;
export const WEBGL3D_MAX_EXTRUDE_HOLES = 4;
export const WEBGL3D_MAX_EXTRUDE_CURVE_SEGMENTS = 12;
export const WEBGL3D_MAX_TUBE_POINTS = 32;
export const WEBGL3D_MAX_TUBE_SEGMENTS = 24;
export const WEBGL3D_MAX_TUBE_RADIAL_SEGMENTS = 8;

export interface Webgl3dCurvedMeshParams {
  size?: number | [number, number, number];
  width?: number;
  height?: number;
  depth?: number;
  radius?: number;
  segments?: number;
  closed?: boolean;
  center?: boolean;
  // Extrude fields
  outline?: Array<[number, number] | { x?: number; y?: number }>;
  path2d?: string;
  holes?: Array<string | Array<[number, number] | { x?: number; y?: number }>>;
  bevelEnabled?: boolean;
  bevelThickness?: number;
  bevelSize?: number;
  bevelSegments?: number;
  curveSegments?: number;
  // Tube fields
  path?: Array<[number, number, number] | { x?: number; y?: number; z?: number }>;
  tubularSegments?: number;
  radialSegments?: number;
  radiusTaper?: [number, number];
  radiusStart?: number;
  radiusEnd?: number;
  radiusProfile?: Webgl3dTubeRadiusStopInput[];
}

export type ParsedPath2dCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | { type: 'C'; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number }
  | { type: 'Z' };

const PATH2D_TOKEN_RE = /[MLQCZmlqcz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

/**
 * Parses a safe SVG subset (`M/L/Q/C/Z`, plus relative `m/l/q/c`) into normalized absolute commands.
 * Clamps coordinates to `-20..20` and strictly caps command count at `maxPoints` (default 64).
 */
export function parseSvgPath2dCommands(
  raw: string | undefined,
  maxPoints = WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS,
): ParsedPath2dCommand[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const tokens = raw.match(PATH2D_TOKEN_RE);
  if (!tokens || tokens.length === 0) return [];

  const cap = Math.max(1, Math.min(WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS, Math.floor(maxPoints)));
  const cmds: ParsedPath2dCommand[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let ptCount = 0;

  const isCmdToken = (t: string) => t.length === 1 && /[MLQCZmlqcz]/.test(t);
  const readNum = (): number | null => {
    if (i >= tokens.length || isCmdToken(tokens[i])) return null;
    const n = parseFloat(tokens[i]);
    i += 1;
    return Number.isFinite(n) ? n : null;
  };
  const clampCoord = (v: number) => clamp(v, -20, 20);

  while (i < tokens.length && ptCount < cap) {
    if (isCmdToken(tokens[i])) {
      cmd = tokens[i];
      i += 1;
    } else if (!cmd) {
      break;
    }

    if (cmd === 'Z' || cmd === 'z') {
      cmds.push({ type: 'Z' });
      curX = startX;
      curY = startY;
      cmd = '';
      continue;
    }

    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M' || upper === 'L') {
      const rx = readNum();
      const ry = readNum();
      if (rx === null || ry === null) break;
      const x = clampCoord(rel ? curX + rx : rx);
      const y = clampCoord(rel ? curY + ry : ry);
      if (upper === 'M') {
        cmds.push({ type: 'M', x, y });
        startX = x;
        startY = y;
        // SVG spec: implicit subsequent coords after M behave as L
        cmd = rel ? 'l' : 'L';
      } else {
        cmds.push({ type: 'L', x, y });
      }
      curX = x;
      curY = y;
      ptCount += 1;
    } else if (upper === 'Q') {
      const rcx = readNum();
      const rcy = readNum();
      const rx = readNum();
      const ry = readNum();
      if (rcx === null || rcy === null || rx === null || ry === null) break;
      const cx = clampCoord(rel ? curX + rcx : rcx);
      const cy = clampCoord(rel ? curY + rcy : rcy);
      const x = clampCoord(rel ? curX + rx : rx);
      const y = clampCoord(rel ? curY + ry : ry);
      cmds.push({ type: 'Q', cx, cy, x, y });
      curX = x;
      curY = y;
      ptCount += 1;
    } else if (upper === 'C') {
      const rc1x = readNum();
      const rc1y = readNum();
      const rc2x = readNum();
      const rc2y = readNum();
      const rx = readNum();
      const ry = readNum();
      if (
        rc1x === null ||
        rc1y === null ||
        rc2x === null ||
        rc2y === null ||
        rx === null ||
        ry === null
      ) {
        break;
      }
      const c1x = clampCoord(rel ? curX + rc1x : rc1x);
      const c1y = clampCoord(rel ? curY + rc1y : rc1y);
      const c2x = clampCoord(rel ? curX + rc2x : rc2x);
      const c2y = clampCoord(rel ? curY + rc2y : rc2y);
      const x = clampCoord(rel ? curX + rx : rx);
      const y = clampCoord(rel ? curY + ry : ry);
      cmds.push({ type: 'C', c1x, c1y, c2x, c2y, x, y });
      curX = x;
      curY = y;
      ptCount += 1;
    } else {
      break;
    }
  }

  return cmds;
}

/**
 * Pure TS Catmull-Rom resampler for opt-in `lathe` profile smoothing (`smooth: true`).
 * Preserves endpoint anchors, clamps radii `>= 0`, and caps output at `maxOut` (default `32`).
 */
export function resampleLathePointsCatmullRom(
  points: ReadonlyArray<[number, number]>,
  targetCount = 24,
  maxOut = 32,
): Array<[number, number]> {
  if (points.length < 3) {
    return points.map(([r, y]) => [clamp(r, 0, 20), clamp(y, -20, 20)]);
  }
  const desired = Math.max(points.length, Math.min(maxOut, Math.round(targetCount)));
  const n = points.length;
  const out: Array<[number, number]> = [];
  const lastIdx = n - 1;

  for (let i = 0; i < desired; i++) {
    const u = desired <= 1 ? 0 : i / (desired - 1);
    const segFloat = u * lastIdx;
    const seg = Math.min(lastIdx - 1, Math.floor(segFloat));
    const t = segFloat - seg;
    const p0 = points[Math.max(0, seg - 1)];
    const p1 = points[seg];
    const p2 = points[Math.min(lastIdx, seg + 1)];
    const p3 = points[Math.min(lastIdx, seg + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    const r =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
    const y =
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
    out.push([clamp(r, 0, 20), clamp(y, -20, 20)]);
  }
  return out;
}

/**
 * Welds vertex normals across the closed 360-degree `LatheGeometry` seam ring so lighting
 * wraps seamlessly without a visible vertical crease.
 */
export function weldLatheSeamNormals(
  geom: ThreeNS.BufferGeometry,
  profilePointCount: number,
  latheSegments: number,
): void {
  const nAttr = geom.getAttribute('normal');
  if (!nAttr || profilePointCount < 2 || latheSegments < 3) return;
  const cols = latheSegments + 1;
  const rows = profilePointCount;
  if (nAttr.count < cols * rows) return;

  for (let r = 0; r < rows; r++) {
    const i0 = r; // phi = 0 column
    const i1 = latheSegments * rows + r; // phi = 2*PI column
    if (i1 >= nAttr.count) continue;
    const nx = nAttr.getX(i0) + nAttr.getX(i1);
    const ny = nAttr.getY(i0) + nAttr.getY(i1);
    const nz = nAttr.getZ(i0) + nAttr.getZ(i1);
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      const inv = 1 / len;
      nAttr.setXYZ(i0, nx * inv, ny * inv, nz * inv);
      nAttr.setXYZ(i1, nx * inv, ny * inv, nz * inv);
    }
  }
  nAttr.needsUpdate = true;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Normalizes a 2D outline array for `ExtrudeGeometry`:
 * - Clamps coordinates (`-20..20`) and caps at `WEBGL3D_MAX_EXTRUDE_POINTS` (32)
 * - Strips consecutive duplicate points (`dist < 1e-4`) and trailing closure duplicates
 * - Falls back safely to a clean diamond/petal silhouette if fewer than 3 unique points exist
 */
export function normalizeWebgl3dExtrudeOutline(
  raw: Webgl3dCurvedMeshParams['outline'],
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (Array.isArray(raw)) {
    const limit = Math.min(raw.length, WEBGL3D_MAX_EXTRUDE_POINTS);
    for (let i = 0; i < limit; i++) {
      const pt = raw[i];
      let x = NaN;
      let y = NaN;
      if (Array.isArray(pt) && pt.length >= 2) {
        x = isFiniteNum(pt[0]) ? pt[0] : NaN;
        y = isFiniteNum(pt[1]) ? pt[1] : NaN;
      } else if (pt && typeof pt === 'object') {
        const obj = pt as { x?: number; y?: number };
        x = isFiniteNum(obj.x) ? obj.x : NaN;
        y = isFiniteNum(obj.y) ? obj.y : NaN;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const cx = clamp(x, -20, 20);
      const cy = clamp(y, -20, 20);
      if (out.length > 0) {
        const prev = out[out.length - 1];
        if (Math.hypot(cx - prev[0], cy - prev[1]) < 1e-4) continue;
      }
      out.push([cx, cy]);
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(last[0] - first[0], last[1] - first[1]) < 1e-4) {
      out.pop();
    }
  }
  if (out.length < 3) {
    return [
      [0, 0.55],
      [0.35, 0.05],
      [0.2, -0.5],
      [-0.2, -0.5],
      [-0.35, 0.05],
    ];
  }
  return out;
}

/**
 * Normalizes a 3D spline path for `TubeGeometry` (`CatmullRomCurve3`):
 * - Clamps coordinates (`-30..30`) and caps at `WEBGL3D_MAX_TUBE_POINTS` (32)
 * - Deduplicates consecutive points (`dist < 1e-4`)
 * - Falls back to a gentle S-curve if fewer than 2 distinct points exist
 */
export function normalizeWebgl3dTubePath(
  raw: Webgl3dCurvedMeshParams['path'],
): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  if (Array.isArray(raw)) {
    const limit = Math.min(raw.length, WEBGL3D_MAX_TUBE_POINTS);
    for (let i = 0; i < limit; i++) {
      const pt = raw[i];
      let x = NaN;
      let y = NaN;
      let z = NaN;
      if (Array.isArray(pt) && pt.length >= 3) {
        x = isFiniteNum(pt[0]) ? pt[0] : NaN;
        y = isFiniteNum(pt[1]) ? pt[1] : NaN;
        z = isFiniteNum(pt[2]) ? pt[2] : NaN;
      } else if (pt && typeof pt === 'object') {
        const obj = pt as { x?: number; y?: number; z?: number };
        x = isFiniteNum(obj.x) ? obj.x : NaN;
        y = isFiniteNum(obj.y) ? obj.y : NaN;
        z = isFiniteNum(obj.z) ? obj.z : NaN;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const cx = clamp(x, -30, 30);
      const cy = clamp(y, -30, 30);
      const cz = clamp(z, -30, 30);
      if (out.length > 0) {
        const prev = out[out.length - 1];
        if (Math.hypot(cx - prev[0], cy - prev[1], cz - prev[2]) < 1e-4) continue;
      }
      out.push([cx, cy, cz]);
    }
  }
  if (out.length < 2) {
    return [
      [0, 0.5, 0],
      [0.2, 0.1, 0.12],
      [-0.12, -0.3, 0.18],
      [0.05, -0.7, 0.05],
    ];
  }
  return out;
}

export function normalizeWebgl3dTubeTaper(
  raw: Webgl3dCurvedMeshParams['radiusTaper'],
): [number, number] {
  if (!Array.isArray(raw) || raw.length < 2) return [1, 1];
  const s = clamp(isFiniteNum(raw[0]) ? raw[0] : 1, 0.05, 3);
  const e = clamp(isFiniteNum(raw[1]) ? raw[1] : 1, 0.05, 3);
  return [s, e];
}

function applyPath2dCommandsToPath(
  target: ThreeNS.Path,
  cmds: readonly ParsedPath2dCommand[],
  scale: number,
): boolean {
  let drew = false;
  let hasMove = false;
  for (let i = 0; i < cmds.length; i++) {
    const c = cmds[i];
    if (c.type === 'M') {
      target.moveTo(c.x * scale, c.y * scale);
      hasMove = true;
    } else if (c.type === 'L') {
      if (!hasMove) {
        target.moveTo(c.x * scale, c.y * scale);
        hasMove = true;
      } else {
        target.lineTo(c.x * scale, c.y * scale);
        drew = true;
      }
    } else if (c.type === 'Q') {
      if (!hasMove) {
        target.moveTo(c.x * scale, c.y * scale);
        hasMove = true;
      } else {
        target.quadraticCurveTo(c.cx * scale, c.cy * scale, c.x * scale, c.y * scale);
        drew = true;
      }
    } else if (c.type === 'C') {
      if (!hasMove) {
        target.moveTo(c.x * scale, c.y * scale);
        hasMove = true;
      } else {
        target.bezierCurveTo(
          c.c1x * scale,
          c.c1y * scale,
          c.c2x * scale,
          c.c2y * scale,
          c.x * scale,
          c.y * scale,
        );
        drew = true;
      }
    } else if (c.type === 'Z') {
      target.closePath();
    }
  }
  return drew;
}

export function buildExtrudeGeometry(
  THREE: typeof ThreeNS,
  spec: Webgl3dCurvedMeshParams,
): ThreeNS.ExtrudeGeometry {
  const s = isFiniteNum(spec.size) ? spec.size : 1;
  const shape = new THREE.Shape();
  let remainingBudget = WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS;
  let usedPath2d = false;

  if (typeof spec.path2d === 'string' && spec.path2d.trim()) {
    const cmds = parseSvgPath2dCommands(spec.path2d, remainingBudget);
    const pointCmdCount = cmds.filter((c) => c.type !== 'Z').length;
    if (pointCmdCount >= 2 && applyPath2dCommandsToPath(shape, cmds, s)) {
      if (cmds[cmds.length - 1]?.type !== 'Z') {
        shape.closePath();
      }
      remainingBudget = Math.max(0, remainingBudget - pointCmdCount);
      usedPath2d = true;
    }
  }

  if (!usedPath2d) {
    const pts = normalizeWebgl3dExtrudeOutline(spec.outline);
    shape.moveTo(pts[0][0] * s, pts[0][1] * s);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0] * s, pts[i][1] * s);
    }
    shape.closePath();
    remainingBudget = Math.max(0, remainingBudget - pts.length);
  }

  // Optional holes[] cutouts (max 4, honoring remaining 64-point total budget)
  if (Array.isArray(spec.holes) && spec.holes.length > 0 && remainingBudget >= 3) {
    const holeCount = Math.min(spec.holes.length, WEBGL3D_MAX_EXTRUDE_HOLES);
    for (let h = 0; h < holeCount && remainingBudget >= 3; h++) {
      const holeRaw = spec.holes[h];
      if (typeof holeRaw === 'string' && holeRaw.trim()) {
        const hCmds = parseSvgPath2dCommands(holeRaw, remainingBudget);
        const hPtCount = hCmds.filter((c) => c.type !== 'Z').length;
        if (hPtCount >= 2) {
          const holePath = new THREE.Path();
          if (applyPath2dCommandsToPath(holePath, hCmds, s)) {
            if (hCmds[hCmds.length - 1]?.type !== 'Z') holePath.closePath();
            shape.holes.push(holePath);
            remainingBudget = Math.max(0, remainingBudget - hPtCount);
          }
        }
      } else if (Array.isArray(holeRaw) && holeRaw.length >= 3) {
        const hPts = normalizeWebgl3dExtrudeOutline(holeRaw).slice(0, remainingBudget);
        if (hPts.length >= 3) {
          const holePath = new THREE.Path();
          holePath.moveTo(hPts[0][0] * s, hPts[0][1] * s);
          for (let i = 1; i < hPts.length; i++) {
            holePath.lineTo(hPts[i][0] * s, hPts[i][1] * s);
          }
          holePath.closePath();
          shape.holes.push(holePath);
          remainingBudget = Math.max(0, remainingBudget - hPts.length);
        }
      }
    }
  }

  const depth = clamp(isFiniteNum(spec.depth) ? spec.depth : 0.18 * s, 0.01, 10);
  const bevelEnabled = spec.bevelEnabled !== false;
  const bevelThickness = clamp(isFiniteNum(spec.bevelThickness) ? spec.bevelThickness : 0.025 * s, 0, 1);
  const bevelSize = clamp(isFiniteNum(spec.bevelSize) ? spec.bevelSize : 0.02 * s, 0, 1);
  const bevelSegments = clamp(isFiniteNum(spec.bevelSegments) ? Math.round(spec.bevelSegments) : 2, 1, 4);
  const curveSegments = clamp(
    isFiniteNum(spec.curveSegments)
      ? Math.round(spec.curveSegments)
      : isFiniteNum(spec.segments)
        ? Math.round(spec.segments)
        : 8,
    2,
    WEBGL3D_MAX_EXTRUDE_CURVE_SEGMENTS,
  );

  const geom = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
  });
  if (spec.center !== false) {
    geom.center();
  }
  return geom;
}

export function buildTubeGeometry(
  THREE: typeof ThreeNS,
  spec: Webgl3dCurvedMeshParams,
): ThreeNS.TubeGeometry {
  const s = isFiniteNum(spec.size) ? spec.size : 1;
  const pts = normalizeWebgl3dTubePath(spec.path).map(([x, y, z]) => new THREE.Vector3(x * s, y * s, z * s));
  const closed = spec.closed === true;
  const curve = new THREE.CatmullRomCurve3(pts, closed);

  const tubularSegments = clamp(
    isFiniteNum(spec.tubularSegments)
      ? Math.round(spec.tubularSegments)
      : isFiniteNum(spec.segments)
        ? Math.round(spec.segments)
        : 16,
    4,
    WEBGL3D_MAX_TUBE_SEGMENTS,
  );
  const radialSegments = clamp(
    isFiniteNum(spec.radialSegments) ? Math.round(spec.radialSegments) : 6,
    3,
    WEBGL3D_MAX_TUBE_RADIAL_SEGMENTS,
  );
  const radius = clamp(isFiniteNum(spec.radius) ? spec.radius : 0.08 * s, 0.005, 5);
  const geom = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);

  const varRad = normalizeWebgl3dTubeRadiusSpec({
    radius,
    radiusStart: spec.radiusStart,
    radiusEnd: spec.radiusEnd,
    radiusProfile: spec.radiusProfile,
  });
  const [tStart, tEnd] = normalizeWebgl3dTubeTaper(spec.radiusTaper);
  const needsReshape =
    varRad.hasExplicitProfile || Math.abs(tStart - 1) > 1e-3 || Math.abs(tEnd - 1) > 1e-3;
  if (needsReshape) {
    const posAttr = geom.getAttribute('position');
    const ringStride = radialSegments + 1;
    const centerPt = new THREE.Vector3();
    for (let ti = 0; ti <= tubularSegments; ti++) {
      const u = tubularSegments > 0 ? ti / tubularSegments : 0;
      const factor = varRad.hasExplicitProfile
        ? sampleTubeRadiusAtU(varRad.stops, u, radius) / Math.max(1e-5, radius)
        : tStart + (tEnd - tStart) * u;
      curve.getPointAt(u, centerPt);
      for (let ri = 0; ri < ringStride; ri++) {
        const vIdx = ti * ringStride + ri;
        if (vIdx >= posAttr.count) break;
        const vx = posAttr.getX(vIdx);
        const vy = posAttr.getY(vIdx);
        const vz = posAttr.getZ(vIdx);
        posAttr.setXYZ(
          vIdx,
          centerPt.x + (vx - centerPt.x) * factor,
          centerPt.y + (vy - centerPt.y) * factor,
          centerPt.z + (vz - centerPt.z) * factor,
        );
      }
    }
    posAttr.needsUpdate = true;
    geom.computeVertexNormals();
  }
  return geom;
}
