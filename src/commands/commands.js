/* global Office */

Office.onReady(() => {
  // Commands context ready
});

/**
 * Opens the Mol3D taskpane panel.
 * Called from the ribbon "Insert Snapshot" button as a fallback.
 */
async function insertCurrentSnapshot(event) {
  // The viewer state lives in the taskpane DOM, so we need to open the taskpane
  // for the user to capture and insert a snapshot.
  Office.addin.showAsTaskpane();
  event.completed();
}

// Expose globally for manifest FunctionName references
window.insertCurrentSnapshot = insertCurrentSnapshot;
