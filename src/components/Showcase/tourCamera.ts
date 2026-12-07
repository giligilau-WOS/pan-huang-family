import type { PositionedUnit } from '../Tree/treeLayout';

export interface CameraState {
  cx: number;
  cy: number;
  scale: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface CameraFitOptions {
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  minScale?: number;
  maxScale?: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeBoundingBoxFromUnits(
  units: PositionedUnit[],
): BoundingBox | null {
  if (units.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const unit of units) {
    if (unit.x < minX) minX = unit.x;
    if (unit.y < minY) minY = unit.y;
    if (unit.x + unit.width > maxX) maxX = unit.x + unit.width;
    if (unit.y + unit.height > maxY) maxY = unit.y + unit.height;
  }

  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

export function mergeBoundingBoxes(
  boxes: Array<BoundingBox | null | undefined>,
): BoundingBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasAny = false;

  for (const box of boxes) {
    if (!box) continue;
    hasAny = true;
    if (box.minX < minX) minX = box.minX;
    if (box.minY < minY) minY = box.minY;
    if (box.maxX > maxX) maxX = box.maxX;
    if (box.maxY > maxY) maxY = box.maxY;
  }

  return hasAny ? { minX, minY, maxX, maxY } : null;
}

/**
 * Computes a camera { cx, cy, scale } that frames the given world bounding box
 * inside the safe visible area (accounting for the floating story card & control bar).
 */
export function computeCameraForBox(
  box: BoundingBox,
  viewport: ViewportSize,
  options: CameraFitOptions = {},
): CameraState {
  const vw = Math.max(320, viewport.width);
  const vh = Math.max(320, viewport.height);
  const isCompact = vw < 960;

  const paddingLeft = options.paddingLeft ?? (isCompact ? 20 : 450);
  const paddingRight = options.paddingRight ?? (isCompact ? 20 : 56);
  const paddingTop = options.paddingTop ?? (isCompact ? 64 : 56);
  const paddingBottom = options.paddingBottom ?? (isCompact ? Math.round(vh * 0.42) : 112);

  const minScale = options.minScale ?? 0.08;
  const maxScale = options.maxScale ?? (isCompact ? 0.95 : 1.18);

  const availW = Math.max(160, vw - paddingLeft - paddingRight);
  const availH = Math.max(160, vh - paddingTop - paddingBottom);

  const boxW = Math.max(120, box.maxX - box.minX);
  const boxH = Math.max(120, box.maxY - box.minY);

  const rawScale = Math.min(availW / boxW, availH / boxH);
  const scale = clamp(rawScale, minScale, maxScale);

  const boxCenterX = (box.minX + box.maxX) / 2;
  const boxCenterY = (box.minY + box.maxY) / 2;

  // Shift world center so boxCenter aligns with the center of the safe region
  const safeCenterScreenX = paddingLeft + availW / 2;
  const safeCenterScreenY = paddingTop + availH / 2;

  const cx = boxCenterX + (vw / 2 - safeCenterScreenX) / scale;
  const cy = boxCenterY + (vh / 2 - safeCenterScreenY) / scale;

  return { cx, cy, scale };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * van Wijk & Nuij style hyperbolic/parabolic camera flight:
 * Smoothly zooms out while beginning to pan, reaches peak altitude mid-flight
 * so viewers see the spatial relationship between branches, then zooms in smoothly.
 */
export function interpolateCameraHyperbolic(
  from: CameraState,
  to: CameraState,
  rawT: number,
): CameraState {
  const t = clamp(rawT, 0, 1);
  if (t <= 0) return from;
  if (t >= 1) return to;

  const s0 = Math.max(0.05, from.scale);
  const s1 = Math.max(0.05, to.scale);
  const logS0 = Math.log(s0);
  const logS1 = Math.log(s1);

  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  const dist = Math.hypot(dx, dy);
  const avgScale = Math.sqrt(s0 * s1);
  const screenDist = dist * avgScale;

  // Parabolic dip in log-scale proportional to travel distance
  const dip = screenDist > 90 ? Math.min(1.45, Math.log1p(screenDist / 420) * 0.92) : 0;

  const scaleAt = (u: number): number => {
    const logS =
      (1 - u) * logS0 + u * logS1 - dip * Math.sin(Math.PI * u);
    return Math.exp(logS);
  };

  const u = easeInOutCubic(t);
  const scale = scaleAt(u);

  if (dip <= 0.01) {
    return {
      cx: from.cx + dx * u,
      cy: from.cy + dy * u,
      scale,
    };
  }

  // Weight pan progress by 1 / scale(u) so panning accelerates at peak altitude
  const steps = 16;
  const weights: number[] = [];
  let totalWeight = 0;
  for (let i = 0; i <= steps; i += 1) {
    const sampleU = i / steps;
    const w = 1 / scaleAt(sampleU);
    weights.push(w);
    if (i > 0) {
      totalWeight += (weights[i - 1] + w) * 0.5;
    }
  }

  const targetStep = u * steps;
  const wholeSteps = Math.floor(targetStep);
  const frac = targetStep - wholeSteps;
  let partialWeight = 0;
  for (let i = 1; i <= wholeSteps; i += 1) {
    partialWeight += (weights[i - 1] + weights[i]) * 0.5;
  }
  if (wholeSteps < steps && frac > 0) {
    const wA = weights[wholeSteps];
    const wB = weights[wholeSteps + 1];
    const wMid = wA + (wB - wA) * frac;
    partialWeight += (wA + wMid) * 0.5 * frac;
  }

  const panT = totalWeight > 0 ? clamp(partialWeight / totalWeight, 0, 1) : u;

  return {
    cx: from.cx + dx * panT,
    cy: from.cy + dy * panT,
    scale,
  };
}

export function computeFlightDurationMs(
  from: CameraState,
  to: CameraState,
): number {
  const dist = Math.hypot(to.cx - from.cx, to.cy - from.cy);
  const avgScale = Math.sqrt(
    Math.max(0.05, from.scale) * Math.max(0.05, to.scale),
  );
  const screenDist = dist * avgScale;
  const scaleRatio = Math.abs(
    Math.log(Math.max(0.05, to.scale) / Math.max(0.05, from.scale)),
  );

  if (screenDist < 4 && scaleRatio < 0.02) {
    return 0;
  }

  return Math.round(clamp(920 + screenDist * 0.35 + scaleRatio * 340, 950, 1850));
}
