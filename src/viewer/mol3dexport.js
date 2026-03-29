/* global THREE */

/**
 * Mol3D GLB Exporter
 *
 * Converts 3Dmol.js molecular structure into a GLB (glTF Binary) 3D model.
 * Uses Three.js r128 (loaded via CDN).
 */

const ELEMENT_COLORS = {
  H: 0xffffff, C: 0x909090, N: 0x3050f8, O: 0xff0d0d,
  S: 0xffff30, P: 0xff8000, F: 0x90e050, Cl: 0x1ff01f,
  Br: 0xa62929, I: 0x940094, Fe: 0xe06633, Ca: 0x3dff00,
  Mg: 0x8aff00, Zn: 0x7d80b0, Na: 0xab5cf2, K: 0x8f40d4,
  Mn: 0x9c7ac7, Co: 0xf090a0, Cu: 0xc88033, Se: 0xffa100,
};

const ELEMENT_RADII = {
  H: 0.25, C: 0.7, N: 0.65, O: 0.6,
  S: 1.0, P: 1.0, F: 0.5, Cl: 0.8,
  Br: 0.9, I: 1.0, Fe: 0.65, Ca: 0.8,
  Mg: 0.65, Zn: 0.65, Na: 0.8, K: 0.9,
  Mn: 0.65, Co: 0.65, Cu: 0.65, Se: 0.9,
};

/**
 * Export the current 3Dmol.js viewer contents as a GLB ArrayBuffer.
 */
export async function exportToGLB(viewerInstance, opts = {}) {
  const includeH = opts.includeH !== undefined ? opts.includeH : false;
  const atomScale = opts.atomScale || 0.35;
  const bondRadius = opts.bondRadius || 0.06;

  const model = viewerInstance.getModel();
  const allAtoms = model.selectedAtoms({});

  if (!allAtoms || allAtoms.length === 0) {
    throw new Error("No atoms loaded to export");
  }

  const atoms = includeH ? allAtoms : allAtoms.filter((a) => a.elem !== "H");

  const scene = new THREE.Scene();

  // Lighting
  scene.add(new THREE.AmbientLight(0x606060));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(10, 10, 10);
  scene.add(dirLight);

  const sphereGeo = new THREE.SphereGeometry(1, 10, 8);

  // ── Atom meshes grouped by element ────────────────────────

  const groups = {};
  for (const atom of atoms) {
    const elem = atom.elem || "C";
    if (!groups[elem]) groups[elem] = [];
    groups[elem].push(atom);
  }

  for (const [elem, elemAtoms] of Object.entries(groups)) {
    const color = ELEMENT_COLORS[elem] || 0x808080;
    const radius = (ELEMENT_RADII[elem] || 0.7) * atomScale;

    const geometries = [];
    for (const atom of elemAtoms) {
      const geo = sphereGeo.clone();
      geo.scale(radius, radius, radius);
      geo.translate(atom.x, atom.y, atom.z);
      geometries.push(geo);
    }

    if (geometries.length > 0) {
      const merged = THREE.BufferGeometryUtils.mergeBufferGeometries(geometries, false);
      if (merged) {
        const material = new THREE.MeshStandardMaterial({
          color: color, roughness: 0.4, metalness: 0.1,
        });
        scene.add(new THREE.Mesh(merged, material));
      }
    }
  }

  // ── Bond cylinders ────────────────────────────────────────

  const serialMap = {};
  allAtoms.forEach((atom, idx) => { serialMap[idx] = atom; });

  const bondGeos = [];
  const processedBonds = new Set();
  const yAxis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < allAtoms.length; i++) {
    const atom1 = allAtoms[i];
    if (!includeH && atom1.elem === "H") continue;
    if (!atom1.bonds) continue;

    for (let b = 0; b < atom1.bonds.length; b++) {
      const j = atom1.bonds[b];
      const atom2 = serialMap[j];
      if (!atom2) continue;
      if (!includeH && atom2.elem === "H") continue;

      const key = Math.min(i, j) + ":" + Math.max(i, j);
      if (processedBonds.has(key)) continue;
      processedBonds.add(key);

      const start = new THREE.Vector3(atom1.x, atom1.y, atom1.z);
      const end = new THREE.Vector3(atom2.x, atom2.y, atom2.z);
      const dir = new THREE.Vector3().subVectors(end, start);
      const length = dir.length();

      if (length < 0.1 || length > 4.0) continue;

      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

      const geo = new THREE.CylinderGeometry(bondRadius, bondRadius, length, 4, 1);

      // Align cylinder along bond direction using Matrix4 (r128 compatible)
      const quat = new THREE.Quaternion().setFromUnitVectors(yAxis, dir.clone().normalize());
      const rotMatrix = new THREE.Matrix4().makeRotationFromQuaternion(quat);
      geo.applyMatrix4(rotMatrix);
      geo.translate(mid.x, mid.y, mid.z);
      bondGeos.push(geo);
    }
  }

  if (bondGeos.length > 0) {
    const merged = THREE.BufferGeometryUtils.mergeBufferGeometries(bondGeos, false);
    if (merged) {
      const bondMat = new THREE.MeshStandardMaterial({
        color: 0x606060, roughness: 0.5, metalness: 0.1,
      });
      scene.add(new THREE.Mesh(merged, bondMat));
    }
  }

  // ── Center the scene ──────────────────────────────────────

  const box = new THREE.Box3().setFromObject(scene);
  const center = box.getCenter(new THREE.Vector3());
  scene.position.sub(center);

  // ── Export to GLB ─────────────────────────────────────────
  // Three.js r128 GLTFExporter.parse takes 3 args: (scene, callback, options)

  return new Promise((resolve, reject) => {
    try {
      const exporter = new THREE.GLTFExporter();
      exporter.parse(scene, function (result) {
        // Validate GLB: must be ArrayBuffer starting with "glTF" magic
        if (result instanceof ArrayBuffer) {
          const magic = new Uint32Array(result, 0, 1)[0];
          if (magic === 0x46546C67) { // "glTF" in little-endian
            resolve(result);
          } else {
            reject(new Error("GLB export produced invalid binary (bad magic)"));
          }
        } else {
          // Got JSON instead of binary — re-export forcing binary
          reject(new Error("GLB export returned JSON instead of binary. Check Three.js version."));
        }
      }, { binary: true });
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Trigger browser download of the GLB buffer.
 */
export function downloadGLB(glbBuffer, filename) {
  const blob = new Blob([glbBuffer], { type: "model/gltf-binary" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "molecule.glb";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}
