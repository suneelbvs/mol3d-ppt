/* global Office, $3Dmol */

/**
 * Mol3D Slide Viewer — Content Add-in
 *
 * Runs INSIDE the PowerPoint slide as an embedded web view.
 * Reads structure data from localStorage (written by the TaskPane)
 * and renders an interactive 3Dmol.js viewer.
 *
 * Communication uses localStorage because both add-ins share
 * the same origin (https://localhost:3000).
 */

import "./content.css";

let viewer = null;
let currentDataHash = "";

// ─── Initialization ─────────────────────────────────────────

Office.onReady(async () => {
  initViewer();
  loadFromStorage();

  // Poll localStorage for changes every 500ms
  setInterval(loadFromStorage, 500);

  // Also listen for storage events (fires when another tab/frame writes)
  window.addEventListener("storage", () => {
    loadFromStorage();
  });
});

function initViewer() {
  const element = document.getElementById("mol-container");

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
  if (!gl) {
    document.getElementById("placeholder-text").innerHTML =
      "<p style='color:#c00;'>WebGL not available</p>";
    return;
  }

  viewer = $3Dmol.createViewer(element, {
    backgroundColor: "white",
    antialias: true,
  });
}

// ─── localStorage Sync ──────────────────────────────────────

function loadFromStorage() {
  if (!viewer) return;

  const pdbData = localStorage.getItem("mol3d_pdbData");
  const format = localStorage.getItem("mol3d_format") || "pdb";
  const styleJson = localStorage.getItem("mol3d_styleConfig");

  if (!pdbData) return;

  // Hash to detect changes
  const hash = simpleHash(pdbData + format + (styleJson || ""));
  if (hash === currentDataHash) return;
  currentDataHash = hash;

  // Hide placeholder
  document.getElementById("placeholder").classList.add("hidden");

  // Load structure
  viewer.removeAllModels();
  viewer.removeAllShapes();
  viewer.removeAllLabels();
  viewer.removeAllSurfaces();

  viewer.addModel(pdbData, format);

  // Apply style
  if (styleJson) {
    try {
      applyStyle(JSON.parse(styleJson));
    } catch (e) {
      viewer.setStyle({}, { cartoon: { colorscheme: "spectrum" } });
    }
  } else {
    viewer.setStyle({}, { cartoon: { colorscheme: "spectrum" } });
  }

  viewer.zoomTo();
  viewer.render();
}

// ─── Visualization ──────────────────────────────────────────

function applyStyle(config) {
  if (!viewer) return;

  viewer.setStyle({}, {});
  viewer.removeAllSurfaces();

  const ION_RESNS = ["NA", "CL", "MG", "ZN", "CA", "FE", "MN", "K"];
  const WATER_RESNS = ["HOH", "WAT"];
  const ligandSel = { hetflag: true, not: { resn: WATER_RESNS.concat(ION_RESNS) } };

  if (config.showProtein !== false) {
    viewer.setStyle({ not: { hetflag: true } },
      buildStyleObj(config.representation || "cartoon", config.colorScheme || "spectrum"));
  }

  if (config.showLigand !== false) {
    viewer.addStyle(ligandSel,
      buildStyleObj(config.ligandStyle || "ball-and-stick", config.ligandColor || "element"));
  }

  // Binding site
  if (config.showBindingSite) {
    const dist = config.bindingDistance || 5.0;
    const ligAtoms = viewer.getModel().selectedAtoms(ligandSel);
    const protAtoms = viewer.getModel().selectedAtoms({ not: { hetflag: true } });
    const nearRes = new Set();
    if (ligAtoms && protAtoms) {
      for (const la of ligAtoms) {
        for (const pa of protAtoms) {
          const d = Math.sqrt((la.x-pa.x)**2 + (la.y-pa.y)**2 + (la.z-pa.z)**2);
          if (d <= dist) nearRes.add(pa.chain + ":" + pa.resi);
        }
      }
    }
    if (nearRes.size > 0) {
      const chainResiMap = {};
      const allResi = [];
      nearRes.forEach(k => {
        const [ch, ri] = k.split(":");
        if (!chainResiMap[ch]) chainResiMap[ch] = [];
        chainResiMap[ch].push(parseInt(ri));
        allResi.push(parseInt(ri));
      });
      for (const [ch, residues] of Object.entries(chainResiMap)) {
        viewer.addStyle({ chain: ch, resi: residues, not: { hetflag: true } },
          buildStyleObj(config.bindingStyle || "stick", config.bindingColor || "element"));
      }
      if (config.bindingLabels) {
        for (const [ch, residues] of Object.entries(chainResiMap)) {
          viewer.addResLabels({ chain: ch, resi: residues, atom: "CA" }, {
            font: "Arial", fontSize: 10, showBackground: true,
            backgroundColor: 0x333333, backgroundOpacity: 0.8, fontColor: "white",
          });
        }
      }
      if (config.bindingHbonds) {
        const donors = ["N", "O", "S"];
        for (const la of ligAtoms) {
          if (!donors.includes(la.elem)) continue;
          for (const pa of protAtoms) {
            if (!donors.includes(pa.elem)) continue;
            if (!nearRes.has(pa.chain + ":" + pa.resi)) continue;
            const d = Math.sqrt((la.x-pa.x)**2 + (la.y-pa.y)**2 + (la.z-pa.z)**2);
            if (d >= 2.0 && d <= 3.5) {
              viewer.addCylinder({
                start: { x: la.x, y: la.y, z: la.z }, end: { x: pa.x, y: pa.y, z: pa.z },
                radius: 0.04, color: "yellow", fromCap: true, toCap: true,
                dashed: true, dashLength: 0.15, gapLength: 0.1,
              });
            }
          }
        }
      }
      if (config.bindingSurface) {
        viewer.addSurface($3Dmol.SurfaceType.VDW, {
          opacity: 0.4, colorscheme: mapColorScheme(config.bindingColor || "element"),
        }, { resi: allResi, not: { hetflag: true } });
      }
    }
  }

  if (config.showWater) {
    viewer.addStyle({ resn: WATER_RESNS }, { sphere: { radius: 0.3, color: "red", opacity: 0.6 } });
  }
  if (config.showIons) {
    viewer.addStyle({ resn: ION_RESNS }, { sphere: { radius: 0.5, colorscheme: "Jmol" } });
  }

  // Surface
  if (config.showSurface) {
    const stMap = { VDW: $3Dmol.SurfaceType.VDW, SAS: $3Dmol.SurfaceType.SAS, SES: $3Dmol.SurfaceType.SES, MS: $3Dmol.SurfaceType.MS };
    let sColor;
    if (config.surfaceColor === "protein") sColor = mapColorScheme(config.colorScheme);
    else if (config.surfaceColor === "white") sColor = { prop: "b", gradient: "linear", min: 0, max: 100, colors: [0xffffff, 0xffffff] };
    else if (config.surfaceColor === "electrostatic") sColor = { prop: "b", gradient: "rwb" };
    else sColor = mapColorScheme(config.surfaceColor || config.colorScheme);
    viewer.addSurface(stMap[config.surfaceType] || $3Dmol.SurfaceType.VDW, {
      opacity: config.surfaceOpacity !== undefined ? config.surfaceOpacity : 0.7,
      colorscheme: sColor,
    }, { not: { hetflag: true } });
  }

  if (config.backgroundColor) {
    if (config.backgroundColor === "transparent") viewer.setBackgroundColor(0xffffff, 0);
    else viewer.setBackgroundColor(config.backgroundColor);
  }

  if (config.labelType === "residues") {
    viewer.addResLabels({ not: { hetflag: true }, atom: "CA" }, {
      font: "Arial", fontSize: 10, showBackground: true,
      backgroundColor: 0xeeeeee, backgroundOpacity: 0.8, fontColor: "black",
    });
  } else if (config.labelType === "atoms") {
    viewer.addPropertyLabels("atom", { hetflag: true, not: { resn: ["HOH", "WAT"] } }, {
      font: "Arial", fontSize: 8, showBackground: true,
      backgroundColor: 0xffffff, backgroundOpacity: 0.7, fontColor: "black",
    });
  }

  viewer.render();
}

function buildStyleObj(representation, colorScheme) {
  const scheme = mapColorScheme(colorScheme);
  const map = {
    cartoon: { cartoon: { colorscheme: scheme } },
    ribbon: { cartoon: { colorscheme: scheme, style: "trace" } },
    stick: { stick: { colorscheme: scheme, radius: 0.15 } },
    sphere: { sphere: { colorscheme: scheme } },
    line: { line: { colorscheme: scheme } },
    "ball-and-stick": { stick: { colorscheme: scheme, radius: 0.12 }, sphere: { colorscheme: scheme, radius: 0.35 } },
    cross: { cross: { colorscheme: scheme, linewidth: 2 } },
  };
  return map[representation] || map.cartoon;
}

function mapColorScheme(colorScheme) {
  const map = {
    element: "default", chain: "chain", spectrum: "spectrum",
    secondary: "ssPyMol", hydrophobicity: "whiteCarbon", "b-factor": "bfactor",
    residue: "amino", charge: "charge",
    greenCarbon: "greenCarbon", cyanCarbon: "cyanCarbon",
    yellowCarbon: "yellowCarbon", whiteCarbon: "whiteCarbon", orangeCarbon: "orangeCarbon",
  };
  if (colorScheme && colorScheme.startsWith("#")) {
    const hex = parseInt(colorScheme.replace("#", ""), 16);
    return { prop: "b", gradient: "linear", min: 0, max: 100, colors: [hex, hex] };
  }
  return map[colorScheme] || "default";
}

function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}
