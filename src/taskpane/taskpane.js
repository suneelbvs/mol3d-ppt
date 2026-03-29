/* global Office, PowerPoint, $3Dmol, THREE, JSZip */

import {
  initViewer,
  loadStructure,
  applyStyle,
  addLabels,
  setBackgroundColor,
  captureSnapshot,
  captureMultiView,
  hasStructure,
  getViewer,
  zoomIn,
  zoomOut,
  resetView,
  setViewPreset,
  toggleSpin,
  setupClickHandler,
  highlightChain,
  focusResidue,
  startMeasureMode,
  clearAllAnnotations,
} from "../viewer/molviewer.js";
import { exportToGLB, downloadGLB } from "../viewer/mol3dexport.js";
import {
  fetchFromRCSB,
  fetchFromAlphaFold,
  readLocalFile,
} from "../viewer/datasources.js";
import "./taskpane.css";

let snapshotDataUri = null;
let currentMode = "navigate";
let selectedAtomData = null;
let currentPdbData = null;
let currentFormat = "pdb";

// ─── Initialization ─────────────────────────────────────────

Office.onReady(async () => {
  initViewer("mol-container");
  bindEventListeners();
  updateControlStates();
});

// ─── Event Binding ──────────────────────────────────────────

function bindEventListeners() {
  // Source tabs
  document.querySelectorAll('input[name="source"]').forEach((radio) => {
    radio.addEventListener("change", toggleSourceInput);
  });

  // Load buttons
  document.getElementById("load-btn").addEventListener("click", handleLoad);
  document.getElementById("load-uniprot-btn").addEventListener("click", handleLoad);
  document.getElementById("load-file-btn").addEventListener("click", handleLoad);

  document.getElementById("pdb-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleLoad();
  });
  document.getElementById("uniprot-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleLoad();
  });

  // ── Viewer toolbar ──
  document.getElementById("btn-zoom-in").addEventListener("click", () => zoomIn());
  document.getElementById("btn-zoom-out").addEventListener("click", () => zoomOut());
  document.getElementById("btn-reset-view").addEventListener("click", () => resetView());
  document.getElementById("btn-spin").addEventListener("click", handleSpin);

  ["front", "back", "left", "right", "top", "bottom"].forEach((view) => {
    document.getElementById(`btn-view-${view}`).addEventListener("click", () => setViewPreset(view));
  });

  document.getElementById("btn-select-mode").addEventListener("click", () => setInteractionMode("select"));
  document.getElementById("btn-measure-mode").addEventListener("click", () => setInteractionMode("measure"));
  document.getElementById("btn-clear-annotations").addEventListener("click", handleClearAnnotations);

  document.getElementById("btn-focus-selection").addEventListener("click", handleFocusSelection);
  document.getElementById("btn-highlight-chain").addEventListener("click", handleHighlightChain);

  // ── Presets ──
  document.getElementById("preset-binding-site").addEventListener("click", () => applyPreset("binding-site"));
  document.getElementById("preset-surface-ligand").addEventListener("click", () => applyPreset("surface-ligand"));
  document.getElementById("preset-publication").addEventListener("click", () => applyPreset("publication"));
  document.getElementById("preset-interactions").addEventListener("click", () => applyPreset("interactions"));
  document.getElementById("preset-chains").addEventListener("click", () => applyPreset("chains"));

  // ── Visualization controls ──
  const vizControls = [
    "style-select", "color-select",
    "ligand-style-select", "ligand-color-select",
    "chk-protein", "chk-ligand", "chk-water", "chk-ions",
    "chk-binding-site", "binding-dist", "binding-style", "binding-color",
    "chk-binding-labels", "chk-binding-hbonds", "chk-binding-surface",
    "chk-surface", "surface-type", "surface-opacity", "surface-color",
    "label-select", "bg-select",
  ];
  vizControls.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("change", handleVisualizationChange);
      if (id === "surface-opacity" || id === "binding-dist") {
        el.addEventListener("input", () => {
          if (id === "surface-opacity") {
            document.getElementById("surface-opacity-val").textContent = el.value + "%";
          } else {
            document.getElementById("binding-dist-val").textContent = parseFloat(el.value).toFixed(1) + " \u00C5";
          }
        });
      }
    }
  });

  document.getElementById("color-select").addEventListener("change", toggleCustomColor);
  document.getElementById("custom-color").addEventListener("input", handleVisualizationChange);
  document.getElementById("ligand-color-select").addEventListener("change", toggleLigandCustomColor);
  document.getElementById("ligand-custom-color").addEventListener("input", handleVisualizationChange);
  document.getElementById("binding-color").addEventListener("change", () => {
    document.getElementById("binding-custom-color-row").style.display =
      document.getElementById("binding-color").value === "custom" ? "" : "none";
  });
  document.getElementById("binding-custom-color").addEventListener("input", handleVisualizationChange);
  document.getElementById("surface-color").addEventListener("change", () => {
    document.getElementById("surface-custom-color-row").style.display =
      document.getElementById("surface-color").value === "custom" ? "" : "none";
  });
  document.getElementById("surface-custom-color").addEventListener("input", handleVisualizationChange);

  // ── Push to slide (content add-in sync) ──
  document.getElementById("push-to-slide-btn").addEventListener("click", handlePushToSlide);

  // ── Insert buttons ──
  document.getElementById("insert-btn").addEventListener("click", handleInsertCurrentView);
  document.getElementById("insert-multiview-btn").addEventListener("click", handleInsertMultiView);

  // ── 3D model insert ──
  document.getElementById("insert-3d-btn").addEventListener("click", handleInsert3DModel);

  // ── GLB download ──
  document.getElementById("export-glb-btn").addEventListener("click", handleExportGLB);
}

// ─── Source Tab Toggle ──────────────────────────────────────

function toggleSourceInput() {
  const source = document.querySelector('input[name="source"]:checked').value;
  document.getElementById("source-pdb").style.display = source === "pdb" ? "" : "none";
  document.getElementById("source-uniprot").style.display = source === "uniprot" ? "" : "none";
  document.getElementById("source-file").style.display = source === "file" ? "" : "none";
  setStatus("load-status", "");
}

// ─── Load Structure ─────────────────────────────────────────

async function handleLoad() {
  const source = document.querySelector('input[name="source"]:checked').value;
  setStatus("load-status", "");
  showLoading("Loading structure...");

  try {
    let result;
    if (source === "pdb") {
      const pdbId = document.getElementById("pdb-input").value.trim();
      if (!pdbId) { setStatus("load-status", "Enter a PDB ID", "error"); hideLoading(); return; }
      result = await fetchFromRCSB(pdbId);
    } else if (source === "uniprot") {
      const uniprotId = document.getElementById("uniprot-input").value.trim();
      if (!uniprotId) { setStatus("load-status", "Enter a UniProt ID", "error"); hideLoading(); return; }
      result = await fetchFromAlphaFold(uniprotId);
    } else if (source === "file") {
      const fileInput = document.getElementById("file-input");
      if (!fileInput.files.length) { setStatus("load-status", "Select a file", "error"); hideLoading(); return; }
      result = await readLocalFile(fileInput.files[0]);
    }

    // Store raw data for Push to Slide
    currentPdbData = result.data;
    currentFormat = result.format;

    loadStructure(result.data, result.format);
    updateVisualization();
    updateControlStates();
    setInteractionMode("navigate");
    setStatus("load-status", "Loaded successfully", "success");
    hideSelectionPanel();
    hideMeasurePanel();
  } catch (err) {
    setStatus("load-status", err.message, "error");
  } finally {
    hideLoading();
  }
}

// ─── Interaction Modes ──────────────────────────────────────

function setInteractionMode(mode) {
  currentMode = mode;
  document.getElementById("btn-select-mode").classList.toggle("active", mode === "select");
  document.getElementById("btn-measure-mode").classList.toggle("active", mode === "measure");

  if (mode === "select") {
    showSelectionPanel(); hideMeasurePanel();
    setupClickHandler(handleAtomSelected);
  } else if (mode === "measure") {
    hideSelectionPanel(); showMeasurePanel();
    startMeasureMode(handleMeasurement);
  } else {
    hideSelectionPanel(); hideMeasurePanel();
    setupClickHandler(() => {});
  }
}

function handleAtomSelected(atomData) {
  selectedAtomData = atomData;
  const panel = document.getElementById("selection-info");

  if (!atomData) {
    panel.innerHTML = "<em>Click an atom to select it.</em>";
    document.getElementById("btn-focus-selection").disabled = true;
    document.getElementById("btn-highlight-chain").disabled = true;
    return;
  }

  const type = atomData.hetflag ? "HETATM" : "ATOM";
  panel.innerHTML = `
    <div class="info-row"><span class="info-label">Type</span><span class="info-value">${type}</span></div>
    <div class="info-row"><span class="info-label">Atom</span><span class="info-value">${atomData.atom} (${atomData.elem})</span></div>
    <div class="info-row"><span class="info-label">Residue</span><span class="info-value">${atomData.resn} ${atomData.resi}</span></div>
    <div class="info-row"><span class="info-label">Chain</span><span class="info-value">${atomData.chain || "\u2014"}</span></div>
    <div class="info-row"><span class="info-label">Coords</span><span class="info-value">(${atomData.x}, ${atomData.y}, ${atomData.z})</span></div>
    <div class="info-row"><span class="info-label">B-factor</span><span class="info-value">${atomData.bfactor}</span></div>
  `;
  document.getElementById("btn-focus-selection").disabled = false;
  document.getElementById("btn-highlight-chain").disabled = !atomData.chain;
}

function handleFocusSelection() {
  if (!selectedAtomData) return;
  focusResidue(selectedAtomData.chain, parseInt(selectedAtomData.resi));
}

function handleHighlightChain() {
  if (!selectedAtomData || !selectedAtomData.chain) return;
  highlightChain(selectedAtomData.chain);
}

function handleMeasurement(data) {
  if (!data) return;
  const panel = document.getElementById("measure-info");
  panel.innerHTML = `
    <div class="info-row"><span class="info-label">Atom 1</span><span class="info-value">${data.atom1}</span></div>
    <div class="info-row"><span class="info-label">Atom 2</span><span class="info-value">${data.atom2}</span></div>
    <div class="info-row"><span class="info-label">Distance</span><span class="info-value"><strong>${data.distance} \u00C5</strong></span></div>
  `;
}

function handleClearAnnotations() {
  clearAllAnnotations();
  hideSelectionPanel(); hideMeasurePanel();
  setInteractionMode("navigate");
  updateVisualization();
}

// ─── Viewer Toolbar ─────────────────────────────────────────

function handleSpin() {
  const spinning = toggleSpin();
  document.getElementById("btn-spin").classList.toggle("active", spinning);
}

// ─── Custom Color Toggle ────────────────────────────────────

function toggleCustomColor() {
  const isCustom = document.getElementById("color-select").value === "custom";
  document.getElementById("custom-color-row").style.display = isCustom ? "" : "none";
}

function toggleLigandCustomColor() {
  const isCustom = document.getElementById("ligand-color-select").value === "custom";
  document.getElementById("ligand-custom-color-row").style.display = isCustom ? "" : "none";
}

// ─── Visualization ──────────────────────────────────────────

function handleVisualizationChange() {
  updateVisualization();
}

function updateVisualization() {
  if (!hasStructure()) return;

  let colorScheme = document.getElementById("color-select").value;
  if (colorScheme === "custom") colorScheme = document.getElementById("custom-color").value;

  let ligandColor = document.getElementById("ligand-color-select").value;
  if (ligandColor === "custom") ligandColor = document.getElementById("ligand-custom-color").value;

  applyStyle({
    representation: document.getElementById("style-select").value,
    colorScheme: colorScheme,
    showProtein: document.getElementById("chk-protein").checked,
    showLigand: document.getElementById("chk-ligand").checked,
    showWater: document.getElementById("chk-water").checked,
    showIons: document.getElementById("chk-ions").checked,
    ligandStyle: document.getElementById("ligand-style-select").value,
    ligandColor: ligandColor,
    showSurface: document.getElementById("chk-surface").checked,
    surfaceType: document.getElementById("surface-type").value,
    surfaceOpacity: parseInt(document.getElementById("surface-opacity").value) / 100,
  });

  const labelType = document.getElementById("label-select").value;
  if (labelType !== "none") addLabels(labelType);

  setBackgroundColor(document.getElementById("bg-select").value);
}

// ─── Presets ────────────────────────────────────────────────

function applyPreset(preset) {
  if (!hasStructure()) return;

  const presets = {
    // 1. Binding Site: Active site residues in stick, ligand ball-and-stick, labels, H-bonds
    "binding-site": {
      "style-select": "cartoon",
      "color-select": "spectrum",
      "ligand-style-select": "ball-and-stick",
      "ligand-color-select": "cyanCarbon",
      "chk-protein": true,
      "chk-ligand": true,
      "chk-water": false,
      "chk-ions": false,
      "chk-binding-site": true,
      "binding-dist": "5",
      "binding-style": "stick",
      "binding-color": "element",
      "chk-binding-labels": true,
      "chk-binding-hbonds": true,
      "chk-binding-surface": false,
      "chk-surface": false,
      "surface-type": "VDW",
      "surface-opacity": "70",
      "surface-color": "protein",
      "label-select": "none",
      "bg-select": "white",
    },
    // 2. Surface + Ligand: White surface, ligand in ball-and-stick, zoom to ligand
    "surface-ligand": {
      "style-select": "cartoon",
      "color-select": "spectrum",
      "ligand-style-select": "ball-and-stick",
      "ligand-color-select": "greenCarbon",
      "chk-protein": true,
      "chk-ligand": true,
      "chk-water": false,
      "chk-ions": false,
      "chk-binding-site": false,
      "chk-binding-labels": false,
      "chk-binding-hbonds": false,
      "chk-binding-surface": false,
      "chk-surface": true,
      "surface-type": "SAS",
      "surface-opacity": "60",
      "surface-color": "white",
      "label-select": "none",
      "bg-select": "#f0f0f0",
    },
    // 3. Publication: Clean cartoon, white bg, no distractions
    "publication": {
      "style-select": "cartoon",
      "color-select": "spectrum",
      "ligand-style-select": "ball-and-stick",
      "ligand-color-select": "element",
      "chk-protein": true,
      "chk-ligand": true,
      "chk-water": false,
      "chk-ions": false,
      "chk-binding-site": false,
      "chk-binding-labels": false,
      "chk-binding-hbonds": false,
      "chk-binding-surface": false,
      "chk-surface": false,
      "surface-type": "VDW",
      "surface-opacity": "70",
      "surface-color": "protein",
      "label-select": "none",
      "bg-select": "white",
    },
    // 4. Interactions: Ligand + contacts + H-bonds + binding pocket surface
    "interactions": {
      "style-select": "cartoon",
      "color-select": "secondary",
      "ligand-style-select": "ball-and-stick",
      "ligand-color-select": "yellowCarbon",
      "chk-protein": true,
      "chk-ligand": true,
      "chk-water": true,
      "chk-ions": true,
      "chk-binding-site": true,
      "binding-dist": "5",
      "binding-style": "stick",
      "binding-color": "element",
      "chk-binding-labels": true,
      "chk-binding-hbonds": true,
      "chk-binding-surface": true,
      "chk-surface": false,
      "surface-type": "VDW",
      "surface-opacity": "70",
      "surface-color": "protein",
      "label-select": "none",
      "bg-select": "#1a1a2e",
    },
    // 5. Chain View: Each chain colored distinctly, chain labels, dark bg
    "chains": {
      "style-select": "cartoon",
      "color-select": "chain",
      "ligand-style-select": "sphere",
      "ligand-color-select": "element",
      "chk-protein": true,
      "chk-ligand": true,
      "chk-water": false,
      "chk-ions": false,
      "chk-binding-site": false,
      "chk-binding-labels": false,
      "chk-binding-hbonds": false,
      "chk-binding-surface": false,
      "chk-surface": false,
      "surface-type": "VDW",
      "surface-opacity": "70",
      "surface-color": "protein",
      "label-select": "chains",
      "bg-select": "#0d1117",
    },
  };

  const settings = presets[preset];
  if (!settings) return;

  // Apply all settings to the UI controls
  for (const [id, value] of Object.entries(settings)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === "checkbox") {
      el.checked = value;
    } else if (el.type === "range") {
      el.value = value;
      // Update display labels
      if (id === "surface-opacity") {
        document.getElementById("surface-opacity-val").textContent = value + "%";
      } else if (id === "binding-dist") {
        document.getElementById("binding-dist-val").textContent = parseFloat(value).toFixed(1) + " \u00C5";
      }
    } else {
      el.value = value;
    }
  }

  // Toggle custom color row visibility
  document.getElementById("custom-color-row").style.display =
    document.getElementById("color-select").value === "custom" ? "" : "none";
  document.getElementById("ligand-custom-color-row").style.display =
    document.getElementById("ligand-color-select").value === "custom" ? "" : "none";
  document.getElementById("binding-custom-color-row").style.display =
    document.getElementById("binding-color").value === "custom" ? "" : "none";
  document.getElementById("surface-custom-color-row").style.display =
    document.getElementById("surface-color").value === "custom" ? "" : "none";

  // Re-render
  updateVisualization();
}

// ─── Push to Slide (Content Add-in Sync) ────────────────────

function getStyleConfig() {
  let colorScheme = document.getElementById("color-select").value;
  if (colorScheme === "custom") colorScheme = document.getElementById("custom-color").value;

  let ligandColor = document.getElementById("ligand-color-select").value;
  if (ligandColor === "custom") ligandColor = document.getElementById("ligand-custom-color").value;

  let bindingColor = document.getElementById("binding-color").value;
  if (bindingColor === "custom") bindingColor = document.getElementById("binding-custom-color").value;

  let surfaceColor = document.getElementById("surface-color").value;
  if (surfaceColor === "custom") surfaceColor = document.getElementById("surface-custom-color").value;

  return {
    representation: document.getElementById("style-select").value,
    colorScheme: colorScheme,
    showProtein: document.getElementById("chk-protein").checked,
    showLigand: document.getElementById("chk-ligand").checked,
    showWater: document.getElementById("chk-water").checked,
    showIons: document.getElementById("chk-ions").checked,
    ligandStyle: document.getElementById("ligand-style-select").value,
    ligandColor: ligandColor,
    // Binding site
    showBindingSite: document.getElementById("chk-binding-site").checked,
    bindingDistance: parseFloat(document.getElementById("binding-dist").value),
    bindingStyle: document.getElementById("binding-style").value,
    bindingColor: bindingColor,
    bindingLabels: document.getElementById("chk-binding-labels").checked,
    bindingHbonds: document.getElementById("chk-binding-hbonds").checked,
    bindingSurface: document.getElementById("chk-binding-surface").checked,
    // Surface
    showSurface: document.getElementById("chk-surface").checked,
    surfaceType: document.getElementById("surface-type").value,
    surfaceOpacity: parseInt(document.getElementById("surface-opacity").value) / 100,
    surfaceColor: surfaceColor,
    // Labels & BG
    labelType: document.getElementById("label-select").value,
    backgroundColor: document.getElementById("bg-select").value,
  };
}

async function handlePushToSlide() {
  if (!hasStructure() || !currentPdbData) {
    setStatus("insert-status", "Load a structure first", "error");
    return;
  }

  setStatus("insert-status", "Pushing...");

  try {
    const styleConfig = JSON.stringify(getStyleConfig());

    // Write to localStorage — shared with Content add-in (same origin)
    localStorage.setItem("mol3d_pdbData", currentPdbData);
    localStorage.setItem("mol3d_format", currentFormat);
    localStorage.setItem("mol3d_styleConfig", styleConfig);

    setStatus("insert-status",
      "Pushed! The in-slide viewer will update within a second.",
      "success");
  } catch (err) {
    setStatus("insert-status", "Error: " + err.message, "error");
  }
}

// ─── Insert 3D Model (interactive in slide) ─────────────────

async function handleInsert3DModel() {
  if (!hasStructure()) return;

  showLoading("Building 3D model...");
  setStatus("insert-status", "");

  try {
    const viewer = getViewer();
    const includeH = document.getElementById("chk-include-h").checked;

    // Generate GLB 3D model
    const glbBuffer = await exportToGLB(viewer, { includeH });

    const pdbInput = document.getElementById("pdb-input").value.trim();
    const filename = pdbInput ? `${pdbInput.toUpperCase()}.glb` : "molecule.glb";

    // Download the GLB file
    downloadGLB(glbBuffer, filename);

    setStatus("insert-status",
      `Downloaded ${filename}. Now use Insert > 3D Models > This Device to add it to your slide. You can rotate, zoom, and pan the 3D model!`,
      "success");
  } catch (err) {
    setStatus("insert-status", "Error: " + err.message, "error");
  } finally {
    hideLoading();
  }
}

// ─── Insert Current View (direct) ───────────────────────────

async function handleInsertCurrentView() {
  if (!hasStructure()) return;

  const width = parseInt(document.getElementById("snap-width").value) || 800;
  const height = parseInt(document.getElementById("snap-height").value) || 600;

  showLoading("Capturing and inserting...");
  try {
    const dataUri = captureSnapshot(width, height);
    const base64Data = dataUri.replace(/^data:image\/png;base64,/, "");

    // Show preview
    document.getElementById("snapshot-preview").src = dataUri;
    document.getElementById("snapshot-preview-container").style.display = "block";

    await insertImageIntoSlide(base64Data);
    setStatus("insert-status", "Inserted current view into slide!", "success");
  } catch (err) {
    setStatus("insert-status", "Error: " + err.message, "error");
  } finally {
    hideLoading();
  }
}

// ─── Insert 6-View Panel (direct) ───────────────────────────

async function handleInsertMultiView() {
  if (!hasStructure()) return;

  showLoading("Capturing 6 views...");
  try {
    const singleW = 300;
    const singleH = 250;
    const compositeUri = await captureMultiView(singleW, singleH);
    const base64Data = compositeUri.replace(/^data:image\/png;base64,/, "");

    // Composite is 3x2 grid: total ~912 x 548
    const totalW = 3 * singleW + 4 * 4; // 3 cols + padding
    const totalH = 2 * (singleH + 20) + 3 * 4; // 2 rows with labels + padding

    document.getElementById("snapshot-preview").src = compositeUri;
    document.getElementById("snapshot-preview-container").style.display = "block";

    await insertImageIntoSlide(base64Data);
    setStatus("insert-status", "Inserted 6-view panel into slide!", "success");
  } catch (err) {
    setStatus("insert-status", "Error: " + err.message, "error");
  } finally {
    hideLoading();
  }
}

// ─── GLB Download ───────────────────────────────────────────

async function handleExportGLB() {
  if (!hasStructure()) return;

  const includeH = document.getElementById("chk-include-h").checked;
  setStatus("glb-status", "");
  showLoading("Generating 3D model...");

  try {
    const viewer = getViewer();
    const glbBuffer = await exportToGLB(viewer, { includeH });

    const pdbInput = document.getElementById("pdb-input").value.trim();
    const filename = pdbInput ? `${pdbInput.toUpperCase()}.glb` : "molecule.glb";

    downloadGLB(glbBuffer, filename);
    setStatus("glb-status", `Downloaded ${filename}`, "success");
  } catch (err) {
    setStatus("glb-status", "Error: " + err.message, "error");
  } finally {
    hideLoading();
  }
}

// ─── Shared Insert Helper ───────────────────────────────────

async function insertImageIntoSlide(base64Data) {
  await new Promise((resolve, reject) => {
    Office.context.document.setSelectedDataAsync(
      base64Data,
      { coercionType: Office.CoercionType.Image },
      (result) => {
        if (result.status === Office.AsyncResultStatus.Succeeded) {
          resolve();
        } else {
          reject(new Error(result.error.message));
        }
      }
    );
  });
}

// ─── UI Helpers ─────────────────────────────────────────────

function updateControlStates() {
  const loaded = hasStructure();
  document.getElementById("push-to-slide-btn").disabled = !loaded;
  document.getElementById("insert-3d-btn").disabled = !loaded;
  document.getElementById("insert-btn").disabled = !loaded;
  document.getElementById("insert-multiview-btn").disabled = !loaded;
  document.getElementById("export-glb-btn").disabled = !loaded;
  // Presets
  document.querySelectorAll(".preset-btn").forEach((btn) => { btn.disabled = !loaded; });
}

function showSelectionPanel() {
  document.getElementById("selection-panel").style.display = "";
  document.getElementById("selection-info").innerHTML = "<em>Click an atom to select it.</em>";
}
function hideSelectionPanel() {
  document.getElementById("selection-panel").style.display = "none";
  selectedAtomData = null;
}
function showMeasurePanel() {
  document.getElementById("measure-panel").style.display = "";
  document.getElementById("measure-info").innerHTML = "Click two atoms to measure distance.";
}
function hideMeasurePanel() {
  document.getElementById("measure-panel").style.display = "none";
}

function setStatus(elementId, message, type) {
  const el = document.getElementById(elementId);
  el.textContent = message;
  el.className = "status-text" + (type ? " " + type : "");
}

function showLoading(text) {
  document.getElementById("loading-text").textContent = text || "Loading...";
  document.getElementById("loading-overlay").style.display = "flex";
}

function hideLoading() {
  document.getElementById("loading-overlay").style.display = "none";
}
