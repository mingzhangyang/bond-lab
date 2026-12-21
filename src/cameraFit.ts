export const DEFAULT_CAMERA_DISTANCE = 10;
export const MAX_CAMERA_DISTANCE = 45;

// Floating panels cover the canvas edges, so molecules must fit between them.
const DESKTOP_MIN_WIDTH = 768;
const DESKTOP_SIDE_PANELS_PX = 640;
const MIN_WIDTH_FRACTION = 0.45;
const DESKTOP_HEIGHT_FRACTION = 0.86;
const MOBILE_HEIGHT_FRACTION = 0.7;

interface FitInput {
  /** Bounding radius around the orbit center, in scene units. */
  radius: number;
  width: number;
  height: number;
  fovDeg: number;
}

/** Camera distance at which a sphere around the origin clears the UI. */
export function getFitDistance({ radius, width, height, fovDeg }: FitInput): number {
  if (radius <= 0 || width <= 0 || height <= 0) return DEFAULT_CAMERA_DISTANCE;
  const isDesktop = width >= DESKTOP_MIN_WIDTH;
  const usableWidth = isDesktop
    ? Math.max(width * MIN_WIDTH_FRACTION, width - DESKTOP_SIDE_PANELS_PX)
    : width;
  const usableHeight = height * (isDesktop ? DESKTOP_HEIGHT_FRACTION : MOBILE_HEIGHT_FRACTION);
  const fraction = Math.min(usableWidth, usableHeight) / height;
  const halfAngle = Math.atan(Math.tan(fovDeg * Math.PI / 360) * fraction);
  return Math.min(MAX_CAMERA_DISTANCE, Math.max(DEFAULT_CAMERA_DISTANCE, radius / Math.sin(halfAngle)));
}
