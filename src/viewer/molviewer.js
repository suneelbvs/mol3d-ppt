/* global $3Dmol */

let viewer = null;
let currentModel = null;
let currentSurface = null;
let isSpinning = false;
let selectedAtomLabel = null;
let measureLabels = [];
let measureShapes = [];
let measureAtoms = [];

/**
 * Initialize the 3Dmol.js viewer in the given container element.
 */
export function initViewer(containerId) {
  const element = document.getElementById(containerId);
  if (!element) {
    throw new Error(`Container element #${containerId} not found`);
  }

  const canvas = document.createElement("canvas");
  const gl =
    canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
  if (!gl) {
    element.innerHTML =
      '<p style="padding:20px;color:#c00;">WebGL is not available. 3D rendering requires WebGL support.</p>';
    return null;
  }

  viewer = $3Dmol.createViewer(element, {
    backgroundColor: "white",
    antialias: true,
  });

  return viewer;
}

/**
 * Load a molecular structure into the viewer.
 */
export function loadStructure(data, format) {
  if (!viewer) return null;

  viewer.removeAllModels();
  viewer.removeAllShapes();
  viewer.removeAllLabels();
  viewer.removeAllSurfaces();
  currentSurface = null;
  isSpinning = false;
  selectedAtomLabel = null;
  clearMeasurements();

  currentModel = viewer.addModel(data, format);
  viewer.zoomTo();
  viewer.render();

  return currentModel;
}

/**
 * Check if a structure is currently loaded.
 */
export function hasStructure() {
  return currentModel !== null;
}

// ─── Visualization Styles ───────────────────────────────────

/**
 * Apply visualization styles based on the config object.
 */
export function applyStyle(config) {
  if (!viewer || !currentModel) return;

  viewer.removeAllShapes();
  viewer.removeAllLabels();
  viewer.removeAllSurfaces();
  currentSurface = null;

  viewer.setStyle({}, {});

  const ION_RESNS = ["NA", "CL", "MG", "ZN", "CA", "FE", "MN", "K"];
  const WATER_RESNS = ["HOH", "WAT"];
  const ligandSel = { hetflag: true, not: { resn: WATER_RESNS.concat(ION_RESNS) } };

  // Protein
  if (config.showProtein) {
    const style = buildStyleObj(config.representation, config.colorScheme);
    viewer.setStyle({ not: { hetflag: true } }, style);
  }

  // Ligands
  if (config.showLigand) {
    const ligStyle = buildStyleObj(config.ligandStyle || "ball-and-stick", config.ligandColor || "element");
    viewer.addStyle(ligandSel, ligStyle);
  }

  // Binding site — residues near ligand
  if (config.showBindingSite) {
    const dist = config.bindingDistance || 5.0;
    const ligandAtoms = currentModel.selectedAtoms(ligandSel);

    if (ligandAtoms && ligandAtoms.length > 0) {
      // Find residues within distance of any ligand atom
      const nearbyResidues = new Set();
      const allProteinAtoms = currentModel.selectedAtoms({ not: { hetflag: true } });

      for (const la of ligandAtoms) {
        for (const pa of allProteinAtoms) {
          const dx = la.x - pa.x, dy = la.y - pa.y, dz = la.z - pa.z;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d <= dist) {
            nearbyResidues.add(pa.chain + ":" + pa.resi);
          }
        }
      }

      if (nearbyResidues.size > 0) {
        // Build selection for nearby residues
        const resiList = [];
        const chainResiMap = {};
        nearbyResidues.forEach((key) => {
          const [chain, resi] = key.split(":");
          if (!chainResiMap[chain]) chainResiMap[chain] = [];
          chainResiMap[chain].push(parseInt(resi));
          resiList.push(parseInt(resi));
        });

        // Apply binding site style to those residues
        const bindingColorScheme = mapColorScheme(config.bindingColor || "element");
        const bStyle = buildStyleObj(config.bindingStyle || "stick", config.bindingColor || "element");

        // For each chain, style the nearby residues
        for (const [chain, residues] of Object.entries(chainResiMap)) {
          viewer.addStyle(
            { chain: chain, resi: residues, not: { hetflag: true } },
            bStyle
          );
        }

        // Binding site labels
        if (config.bindingLabels) {
          for (const [chain, residues] of Object.entries(chainResiMap)) {
            viewer.addResLabels(
              { chain: chain, resi: residues, atom: "CA" },
              {
                font: "Arial", fontSize: 10,
                showBackground: true, backgroundColor: 0x333333,
                backgroundOpacity: 0.8, fontColor: "white",
              }
            );
          }
        }

        // H-bond dashes between ligand and nearby residues
        if (config.bindingHbonds) {
          const donors = ["N", "O", "S"];
          for (const la of ligandAtoms) {
            if (!donors.includes(la.elem)) continue;
            for (const pa of allProteinAtoms) {
              if (!donors.includes(pa.elem)) continue;
              if (!nearbyResidues.has(pa.chain + ":" + pa.resi)) continue;
              const dx = la.x - pa.x, dy = la.y - pa.y, dz = la.z - pa.z;
              const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (d >= 2.0 && d <= 3.5) {
                viewer.addCylinder({
                  start: { x: la.x, y: la.y, z: la.z },
                  end: { x: pa.x, y: pa.y, z: pa.z },
                  radius: 0.04, color: "yellow",
                  fromCap: true, toCap: true,
                  dashed: true, dashLength: 0.15, gapLength: 0.1,
                });
              }
            }
          }
        }

        // Binding site surface
        if (config.bindingSurface) {
          viewer.addSurface($3Dmol.SurfaceType.VDW, {
            opacity: 0.4,
            colorscheme: bindingColorScheme,
          }, { resi: resiList, not: { hetflag: true } });
        }
      }
    }
  }

  // Water
  if (config.showWater) {
    viewer.addStyle({ resn: WATER_RESNS }, {
      sphere: { radius: 0.3, color: "red", opacity: 0.6 },
    });
  }

  // Ions
  if (config.showIons) {
    viewer.addStyle({ resn: ION_RESNS }, {
      sphere: { radius: 0.5, colorscheme: "Jmol" },
    });
  }

  // Protein surface
  if (config.showSurface && config.showProtein) {
    const surfaceOpacity = config.surfaceOpacity !== undefined ? config.surfaceOpacity : 0.7;
    const surfaceTypeMap = {
      VDW: $3Dmol.SurfaceType.VDW,
      SAS: $3Dmol.SurfaceType.SAS,
      SES: $3Dmol.SurfaceType.SES,
      MS: $3Dmol.SurfaceType.MS,
    };
    const sType = surfaceTypeMap[config.surfaceType] || $3Dmol.SurfaceType.VDW;

    let surfColorScheme;
    if (config.surfaceColor === "protein") {
      surfColorScheme = mapColorScheme(config.colorScheme);
    } else if (config.surfaceColor === "white") {
      surfColorScheme = { prop: "b", gradient: "linear", min: 0, max: 100, colors: [0xffffff, 0xffffff] };
    } else if (config.surfaceColor === "electrostatic") {
      surfColorScheme = { prop: "b", gradient: "rwb" };
    } else {
      surfColorScheme = mapColorScheme(config.surfaceColor || config.colorScheme);
    }

    currentSurface = viewer.addSurface(sType, {
      opacity: surfaceOpacity,
      colorscheme: surfColorScheme,
    }, { not: { hetflag: true } });
  }

  viewer.render();
}

function buildStyleObj(representation, colorScheme) {
  const scheme = mapColorScheme(colorScheme);

  const styleMap = {
    cartoon: { cartoon: { colorscheme: scheme } },
    stick: { stick: { colorscheme: scheme, radius: 0.15 } },
    sphere: { sphere: { colorscheme: scheme } },
    line: { line: { colorscheme: scheme } },
    "ball-and-stick": {
      stick: { colorscheme: scheme, radius: 0.12 },
      sphere: { colorscheme: scheme, radius: 0.35 },
    },
    cross: { cross: { colorscheme: scheme, linewidth: 2 } },
    ribbon: { cartoon: { colorscheme: scheme, style: "trace" } },
  };

  return styleMap[representation] || styleMap.cartoon;
}

function mapColorScheme(colorScheme) {
  const map = {
    element: "default",
    chain: "chain",
    spectrum: "spectrum",
    secondary: "ssPyMol",
    hydrophobicity: "whiteCarbon",
    "b-factor": "bfactor",
    residue: "amino",
    charge: "charge",
    greenCarbon: "greenCarbon",
    cyanCarbon: "cyanCarbon",
    yellowCarbon: "yellowCarbon",
    whiteCarbon: "whiteCarbon",
    orangeCarbon: "orangeCarbon",
  };

  if (colorScheme && colorScheme.startsWith("#")) {
    const hex = parseInt(colorScheme.replace("#", ""), 16);
    return { prop: "b", gradient: "linear", min: 0, max: 100, colors: [hex, hex] };
  }

  return map[colorScheme] || "default";
}

// ─── Labels ─────────────────────────────────────────────────

export function addLabels(labelType) {
  if (!viewer || !currentModel) return;

  viewer.removeAllLabels();

  if (labelType === "residues") {
    viewer.addResLabels(
      { not: { hetflag: true }, atom: "CA" },
      {
        font: "Arial", fontSize: 10,
        showBackground: true, backgroundColor: 0xeeeeee,
        backgroundOpacity: 0.8, fontColor: "black",
      }
    );
  } else if (labelType === "atoms") {
    viewer.addPropertyLabels("atom",
      { hetflag: true, not: { resn: ["HOH", "WAT"] } },
      {
        font: "Arial", fontSize: 8,
        showBackground: true, backgroundColor: 0xffffff,
        backgroundOpacity: 0.7, fontColor: "black",
      }
    );
  } else if (labelType === "chains") {
    // Label each chain at its center of mass
    const atoms = currentModel.selectedAtoms({ atom: "CA" });
    const chainCenters = {};
    const chainCounts = {};
    for (const a of atoms) {
      const c = a.chain || "_";
      if (!chainCenters[c]) { chainCenters[c] = { x: 0, y: 0, z: 0 }; chainCounts[c] = 0; }
      chainCenters[c].x += a.x;
      chainCenters[c].y += a.y;
      chainCenters[c].z += a.z;
      chainCounts[c]++;
    }
    for (const c of Object.keys(chainCenters)) {
      const n = chainCounts[c];
      viewer.addLabel("Chain " + c, {
        position: { x: chainCenters[c].x / n, y: chainCenters[c].y / n, z: chainCenters[c].z / n },
        font: "Arial", fontSize: 14, fontColor: "white",
        showBackground: true, backgroundColor: 0x1a6b3a, backgroundOpacity: 0.9,
        borderThickness: 1,
      });
    }
  }

  viewer.render();
}

// ─── Background ─────────────────────────────────────────────

export function setBackgroundColor(color) {
  if (!viewer) return;

  if (color === "transparent") {
    viewer.setBackgroundColor(0xffffff, 0);
  } else {
    viewer.setBackgroundColor(color);
  }
  viewer.render();
}

// ─── View Controls ──────────────────────────────────────────

export function zoomIn() {
  if (!viewer) return;
  viewer.zoom(1.2);
  viewer.render();
}

export function zoomOut() {
  if (!viewer) return;
  viewer.zoom(0.8);
  viewer.render();
}

export function resetView() {
  if (!viewer) return;
  viewer.zoomTo();
  viewer.render();
}

export function setViewPreset(preset) {
  if (!viewer || !currentModel) return;

  // Reset to default view first
  viewer.zoomTo();

  const rotations = {
    front:  { x: 0, y: 0, z: 0 },
    back:   { x: 0, y: 180, z: 0 },
    left:   { x: 0, y: -90, z: 0 },
    right:  { x: 0, y: 90, z: 0 },
    top:    { x: -90, y: 0, z: 0 },
    bottom: { x: 90, y: 0, z: 0 },
  };

  const rot = rotations[preset];
  if (rot) {
    viewer.rotate(rot.x, "x");
    viewer.rotate(rot.y, "y");
    viewer.rotate(rot.z, "z");
  }

  viewer.render();
}

export function toggleSpin() {
  if (!viewer) return false;
  isSpinning = !isSpinning;
  viewer.spin(isSpinning ? "y" : false);
  return isSpinning;
}

export function setSlabNear(value) {
  if (!viewer) return;
  viewer.setSlab({ near: value });
  viewer.render();
}

export function setSlabFar(value) {
  if (!viewer) return;
  viewer.setSlab({ far: value });
  viewer.render();
}

// ─── Selection & Click ──────────────────────────────────────

/**
 * Set up click handler for atom selection.
 * callback receives the atom data object (or null for deselect).
 */
export function setupClickHandler(callback) {
  if (!viewer) return;

  viewer.setClickable({}, true, function (atom) {
    // Remove previous selection highlight
    if (selectedAtomLabel) {
      viewer.removeLabel(selectedAtomLabel);
      selectedAtomLabel = null;
    }
    viewer.removeAllShapes();

    if (atom) {
      // Highlight selected atom with a sphere
      viewer.addSphere({
        center: { x: atom.x, y: atom.y, z: atom.z },
        radius: 0.6,
        color: "yellow",
        opacity: 0.5,
      });

      // Add label
      const labelText = atom.hetflag
        ? `${atom.resn} ${atom.resi}: ${atom.atom} (${atom.elem})`
        : `${atom.resn}${atom.resi}.${atom.chain}: ${atom.atom}`;

      selectedAtomLabel = viewer.addLabel(labelText, {
        position: { x: atom.x, y: atom.y, z: atom.z },
        font: "Arial", fontSize: 12,
        showBackground: true, backgroundColor: 0x333333,
        backgroundOpacity: 0.85, fontColor: "white",
        borderThickness: 1, borderColor: "yellow",
      });

      viewer.render();

      callback({
        atom: atom.atom,
        elem: atom.elem,
        resn: atom.resn,
        resi: atom.resi,
        chain: atom.chain,
        x: atom.x.toFixed(2),
        y: atom.y.toFixed(2),
        z: atom.z.toFixed(2),
        bfactor: atom.b ? atom.b.toFixed(1) : "N/A",
        hetflag: atom.hetflag,
      });
    } else {
      viewer.render();
      callback(null);
    }
  });
}

/**
 * Highlight a specific chain with a distinct color.
 */
export function highlightChain(chainId) {
  if (!viewer || !currentModel) return;
  viewer.addStyle({ chain: chainId }, {
    cartoon: { color: "yellow", opacity: 1.0 },
  });
  viewer.render();
}

/**
 * Focus (zoom) on a specific residue.
 */
export function focusResidue(chain, resi) {
  if (!viewer) return;
  viewer.zoomTo({ chain: chain, resi: resi });
  viewer.render();
}

// ─── Distance Measurement ───────────────────────────────────

export function startMeasureMode(callback) {
  if (!viewer) return;

  measureAtoms = [];

  viewer.setClickable({}, true, function (atom) {
    if (!atom) return;

    measureAtoms.push(atom);

    // Mark the picked atom
    viewer.addSphere({
      center: { x: atom.x, y: atom.y, z: atom.z },
      radius: 0.4, color: "orange", opacity: 0.8,
    });
    viewer.render();

    if (measureAtoms.length === 2) {
      const a1 = measureAtoms[0];
      const a2 = measureAtoms[1];

      const dx = a1.x - a2.x;
      const dy = a1.y - a2.y;
      const dz = a1.z - a2.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // Draw a cylinder between the two atoms
      viewer.addCylinder({
        start: { x: a1.x, y: a1.y, z: a1.z },
        end: { x: a2.x, y: a2.y, z: a2.z },
        radius: 0.05, color: "orange",
        fromCap: true, toCap: true,
      });

      // Label at midpoint
      const mid = {
        x: (a1.x + a2.x) / 2,
        y: (a1.y + a2.y) / 2,
        z: (a1.z + a2.z) / 2,
      };
      viewer.addLabel(`${dist.toFixed(2)} \u00C5`, {
        position: mid,
        font: "Arial", fontSize: 11,
        showBackground: true, backgroundColor: 0xff8800,
        backgroundOpacity: 0.9, fontColor: "white",
        borderThickness: 1,
      });

      viewer.render();

      if (callback) {
        callback({
          atom1: `${a1.resn}${a1.resi}.${a1.chain}:${a1.atom}`,
          atom2: `${a2.resn}${a2.resi}.${a2.chain}:${a2.atom}`,
          distance: dist.toFixed(2),
        });
      }

      measureAtoms = [];
    }
  });
}

export function clearMeasurements() {
  measureAtoms = [];
  measureLabels = [];
  measureShapes = [];
}

export function clearAllAnnotations() {
  if (!viewer) return;
  viewer.removeAllShapes();
  viewer.removeAllLabels();
  selectedAtomLabel = null;
  clearMeasurements();
  viewer.render();
}

// ─── Snapshot ───────────────────────────────────────────────

export function captureSnapshot(width, height) {
  if (!viewer) return null;

  const container = viewer.container;
  const origW = container.style.width;
  const origH = container.style.height;

  container.style.width = width + "px";
  container.style.height = height + "px";
  viewer.resize();
  viewer.render();

  const dataUri = viewer.pngURI();

  container.style.width = origW;
  container.style.height = origH;
  viewer.resize();
  viewer.render();

  return dataUri;
}

/**
 * Capture multiple rotated views and composite into a single image.
 * Returns a data URI of the composite PNG.
 */
export function captureMultiView(singleW, singleH) {
  if (!viewer) return null;

  const views = [
    { label: "Front", rx: 0, ry: 0 },
    { label: "Back", rx: 0, ry: 180 },
    { label: "Left", rx: 0, ry: -90 },
    { label: "Right", rx: 0, ry: 90 },
    { label: "Top", rx: -90, ry: 0 },
    { label: "Bottom", rx: 90, ry: 0 },
  ];

  const container = viewer.container;
  const origW = container.style.width;
  const origH = container.style.height;

  // Resize viewer for each capture
  container.style.width = singleW + "px";
  container.style.height = singleH + "px";
  viewer.resize();

  const captures = [];
  for (const view of views) {
    viewer.zoomTo();
    viewer.rotate(view.rx, "x");
    viewer.rotate(view.ry, "y");
    viewer.render();
    captures.push({ dataUri: viewer.pngURI(), label: view.label });
  }

  // Reset view
  viewer.zoomTo();
  container.style.width = origW;
  container.style.height = origH;
  viewer.resize();
  viewer.render();

  // Composite: 3 columns x 2 rows
  const cols = 3;
  const rows = 2;
  const padding = 4;
  const labelH = 20;
  const totalW = cols * singleW + (cols + 1) * padding;
  const totalH = rows * (singleH + labelH) + (rows + 1) * padding;

  const canvas = document.createElement("canvas");
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, totalW, totalH);

  return new Promise((resolve) => {
    let loaded = 0;
    captures.forEach((cap, idx) => {
      const img = new Image();
      img.onload = () => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = padding + col * (singleW + padding);
        const y = padding + row * (singleH + labelH + padding);

        // Draw label
        ctx.fillStyle = "#333333";
        ctx.font = "bold 12px Arial";
        ctx.textAlign = "center";
        ctx.fillText(cap.label, x + singleW / 2, y + 14);

        // Draw image
        ctx.drawImage(img, x, y + labelH, singleW, singleH);

        // Border
        ctx.strokeStyle = "#ddd";
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y + labelH, singleW, singleH);

        loaded++;
        if (loaded === captures.length) {
          resolve(canvas.toDataURL("image/png"));
        }
      };
      img.src = cap.dataUri;
    });
  });
}

export function getViewer() {
  return viewer;
}
