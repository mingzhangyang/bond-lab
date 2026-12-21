import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ELEMENTS, useStore, type ElementType } from '../store';
import { getAtomSceneRadius } from '../molecularGeometry';
import { getPhysicsSceneState } from '../physicsState';
import { getReadableTextColor } from '../sceneArt';

const TEXTURE_SIZE = 128;
const SURFACE_GAP = 1.03;
const LABEL_SCALE = 1.35;
const ignoreRaycast = () => null;

function createLabelMaterial(element: ElementType): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (context) {
    const { color } = ELEMENTS[element];
    context.font = `700 ${element.length > 1 ? 76 : 92}px Inter, system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    const { actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = context.measureText(element);
    const baseline = (TEXTURE_SIZE + ascent - descent) / 2;
    // An outline in the atom's own color keeps the symbol legible over reflections.
    context.lineJoin = 'round';
    context.lineWidth = 12;
    context.strokeStyle = color;
    context.strokeText(element, TEXTURE_SIZE / 2, baseline);
    context.fillStyle = getReadableTextColor(color);
    context.fillText(element, TEXTURE_SIZE / 2, baseline);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}

/** One texture per element and one quad for all atoms, released together with the scene. */
function createLabelResources() {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const materials = new Map<ElementType, THREE.MeshBasicMaterial>();
  return {
    geometry,
    getMaterial(element: ElementType) {
      let material = materials.get(element);
      if (!material) materials.set(element, material = createLabelMaterial(element));
      return material;
    },
    dispose() {
      geometry.dispose();
      for (const material of materials.values()) {
        material.map?.dispose();
        material.dispose();
      }
    },
  };
}

/**
 * Element symbols that float on the camera's side of each atom. Plain quads rather
 * than THREE.Sprite, whose geometry is shared by the whole module and would keep
 * every renderer of an earlier lab visit alive.
 */
export function AtomLabels() {
  const atoms = useStore((state) => state.atoms);
  const enabled = useStore((state) => state.showAtomLabels);
  const resources = useMemo(createLabelResources, []);
  const labelRefs = useRef(new Map<string, THREE.Mesh>());
  const towardCameraRef = useRef(new THREE.Vector3());
  const viewRef = useRef(new THREE.Vector3());

  useEffect(() => () => resources.dispose(), [resources]);

  useFrame(({ camera }) => {
    const { atomMeshRefs } = getPhysicsSceneState();
    const towardCamera = towardCameraRef.current;
    const view = viewRef.current.set(0, 0, 1).applyQuaternion(camera.quaternion);
    for (const { id, element } of atoms) {
      const label = labelRefs.current.get(id);
      const atom = atomMeshRefs[id];
      if (!label || !atom) continue;
      const radius = getAtomSceneRadius(element) * atom.scale.x;
      towardCamera.subVectors(camera.position, atom.position).normalize();
      // Along the line of sight, to where a plane facing the camera touches the atom.
      const lift = radius * SURFACE_GAP / Math.max(0.5, towardCamera.dot(view));
      label.position.copy(atom.position).addScaledVector(towardCamera, lift);
      label.quaternion.copy(camera.quaternion);
      label.scale.setScalar(radius * LABEL_SCALE);
      label.visible = true;
    }
  });

  if (!enabled) return null;
  return atoms.map(({ id, element }) => (
    <mesh
      key={id}
      ref={(mesh) => {
        if (mesh) labelRefs.current.set(id, mesh);
        else labelRefs.current.delete(id);
      }}
      name={`atom-label-${element}`}
      visible={false}
      geometry={resources.geometry}
      material={resources.getMaterial(element)}
      raycast={ignoreRaycast}
    />
  ));
}
