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

export const WEBGL3D_MAX_EXTRUDE_POINTS = 32;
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

export function buildExtrudeGeometry(
  THREE: typeof ThreeNS,
  spec: Webgl3dCurvedMeshParams,
): ThreeNS.ExtrudeGeometry {
  const s = isFiniteNum(spec.size) ? spec.size : 1;
  const pts = normalizeWebgl3dExtrudeOutline(spec.outline);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0] * s, pts[0][1] * s);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0] * s, pts[i][1] * s);
  }
  shape.closePath();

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

  const [tStart, tEnd] = normalizeWebgl3dTubeTaper(spec.radiusTaper);
  if (Math.abs(tStart - 1) > 1e-3 || Math.abs(tEnd - 1) > 1e-3) {
    const posAttr = geom.getAttribute('position');
    const ringStride = radialSegments + 1;
    const centerPt = new THREE.Vector3();
    for (let ti = 0; ti <= tubularSegments; ti++) {
      const u = tubularSegments > 0 ? ti / tubularSegments : 0;
      const factor = tStart + (tEnd - tStart) * u;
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
