const RADIAL_SEGMENTS = 20;
// Bonds always turn local +z to the camera. By default that is where the cylinder
// closes, and its first and last vertices differ by a rounding error: a ray aimed
// at the middle of the bond can slip through. Face the camera with a facet instead.
const THETA_START = Math.PI / RADIAL_SEGMENTS;

type CylinderArgs = [
  radiusTop: number, radiusBottom: number, height: number,
  radialSegments: number, heightSegments: number, openEnded: boolean, thetaStart: number,
];

/** One half of a bond, i.e. the part that takes the color of its nearest atom. */
export function getBondCylinderArgs(radius: number): CylinderArgs {
  return [radius, radius, 0.5, RADIAL_SEGMENTS, 1, true, THETA_START];
}
