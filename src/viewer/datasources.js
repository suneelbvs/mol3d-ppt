import CONFIG from "../config.js";

/**
 * Fetch a structure from RCSB PDB by PDB ID.
 * Returns { data, format } where data is the PDB file text.
 */
export async function fetchFromRCSB(pdbId) {
  const id = pdbId.trim().toUpperCase();
  if (!id || id.length !== 4) {
    throw new Error("PDB ID must be exactly 4 characters (e.g., 1CBS)");
  }
  const url = `${CONFIG.RCSB_BASE_URL}/${id}.pdb`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`PDB ID "${id}" not found (HTTP ${response.status})`);
  }
  return { data: await response.text(), format: "pdb" };
}

/**
 * Fetch a predicted structure from AlphaFold DB by UniProt ID.
 * Returns { data, format }.
 */
export async function fetchFromAlphaFold(uniprotId) {
  const id = uniprotId.trim().toUpperCase();
  if (!id) {
    throw new Error("Please enter a UniProt ID (e.g., P00520)");
  }
  const url = `${CONFIG.ALPHAFOLD_BASE_URL}/AF-${id}-F1-model_v4.pdb`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`UniProt ID "${id}" not found in AlphaFold DB (HTTP ${response.status})`);
  }
  return { data: await response.text(), format: "pdb" };
}

/**
 * Read a local molecular file via FileReader.
 * Returns a Promise resolving to { data, format }.
 */
export function readLocalFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("No file selected"));
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const ext = file.name.split(".").pop().toLowerCase();
      const formatMap = {
        pdb: "pdb",
        sdf: "sdf",
        mol2: "mol2",
        mol: "sdf",
        cif: "cif",
        mmcif: "cif",
        xyz: "xyz",
      };
      const format = formatMap[ext] || "pdb";
      resolve({ data: e.target.result, format });
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
}
