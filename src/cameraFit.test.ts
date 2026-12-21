import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CAMERA_DISTANCE, MAX_CAMERA_DISTANCE, getFitDistance } from './cameraFit.ts';

const desktop = { width: 1280, height: 800, fovDeg: 45 };
const phone = { width: 390, height: 844, fovDeg: 45 };

test('small molecules keep the default viewing distance', () => {
  assert.equal(getFitDistance({ ...desktop, radius: 2 }), DEFAULT_CAMERA_DISTANCE);
  assert.equal(getFitDistance({ ...desktop, radius: 0 }), DEFAULT_CAMERA_DISTANCE);
});

test('large molecules project inside the area between the desktop panels', () => {
  const radius = 6;
  const distance = getFitDistance({ ...desktop, radius });
  const pixelsPerUnit = desktop.height / 2 / Math.tan(22.5 * Math.PI / 180);
  const projected = pixelsPerUnit * radius / Math.sqrt(distance ** 2 - radius ** 2);
  assert.ok(projected <= (desktop.width - 640) / 2 + 1);
});

test('a phone fits the narrow side, and distance is always bounded', () => {
  assert.ok(getFitDistance({ ...phone, radius: 4 }) > getFitDistance({ ...desktop, radius: 4 }));
  assert.equal(getFitDistance({ ...phone, radius: 500 }), MAX_CAMERA_DISTANCE);
  assert.equal(getFitDistance({ width: 0, height: 0, fovDeg: 45, radius: 5 }), DEFAULT_CAMERA_DISTANCE);
});
