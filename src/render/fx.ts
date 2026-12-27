import * as THREE from 'three';

// Glow is faked with small additive halos: a full-screen bloom is too slow on integrated graphics
export function haloMaterial(color: string, opacity: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#ffffff66'); g.addColorStop(1, '#fff0');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
}

export function disposeTree(root: THREE.Object3D) {
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.MeshBasicMaterial[]) { m.map?.dispose(); m.dispose(); }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}
