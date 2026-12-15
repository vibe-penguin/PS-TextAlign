// PS-TextAlign — tests / diagnostics / 22_modal_refresh_probe.jsx
//
// MUTATES the active document, restores via history state after each stage.
// Select one paragraph text layer, then run this script.
//
// Purpose: does a MODAL ScriptUI dialog let the Photoshop canvas repaint after
// a DOM write? Three stages, each ending with a yes/no question about what you
// actually saw on the canvas:
//
//   A  write, no refresh call
//   B  write, then app.refresh()
//   C  write, app.refresh(), reselect the active layer, refresh again
//
// Every answer goes to logs/. The shipped palette architecture is validated
// separately by probe 23.

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

// ----------------------------------------------------------------------
// Global workers. Each stage writes a DIFFERENT vertical value so the text
// visibly moves; that makes "did the canvas change?" answerable.
// ----------------------------------------------------------------------

function probe22A() {
    var r = PSTextAlign.alignVertical(app.activeDocument, app.activeDocument.activeLayer, "top");
    PS_DIAG.log("  core: success=" + r.success + " changed=" + r.changed +
                " shiftPt=" + r.shiftPt + (r.error ? " error=" + r.error : ""));
}

function probe22B() {
    var r = PSTextAlign.alignVertical(app.activeDocument, app.activeDocument.activeLayer, "bottom");
    PS_DIAG.log("  core: success=" + r.success + " changed=" + r.changed +
                " shiftPt=" + r.shiftPt + (r.error ? " error=" + r.error : ""));
    try { app.refresh(); PS_DIAG.log("  app.refresh() called, no error"); }
    catch (e) { PS_DIAG.log("  app.refresh() threw: " + e); }
}

function probe22C() {
    var doc = app.activeDocument;
    var layer = doc.activeLayer;
    var r = PSTextAlign.alignVertical(doc, layer, "center");
    PS_DIAG.log("  core: success=" + r.success + " changed=" + r.changed +
                " shiftPt=" + r.shiftPt + (r.error ? " error=" + r.error : ""));
    try { app.refresh(); } catch (e) { PS_DIAG.log("  refresh #1 threw: " + e); }
    try { doc.activeLayer = layer; } catch (e2) { PS_DIAG.log("  reselect threw: " + e2); }
    try { app.refresh(); } catch (e3) { PS_DIAG.log("  refresh #2 threw: " + e3); }
    PS_DIAG.log("  refresh + reselect + refresh completed");
}

// ----------------------------------------------------------------------
(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("22-modal-refresh-probe");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("photoshop: " + app.version + "   engine: " + $.version);
    PS_DIAG.log("");

    var yes = 0, no = 0;

    function ask(stage, note) {
        var updated = confirm(
            "STAGE " + stage + "\n\n" + note +
            "\n\nDid the text on the Photoshop canvas change?\n" +
            "OK  = yes, I saw it move\n" +
            "Cancel = no, the canvas did not update"
        );
        PS_DIAG.log("  stage " + stage + ": canvasUpdated=" + updated);
        if (updated) { yes++; } else { no++; }
        return updated;
    }

    try {
        PS_DIAG.section("A: write, no refresh");
        PS_DIAG.withUndoGuard("A", function () {
            probe22A();
            ask("A", "Alignment was applied; no refresh call was made.");
        });

        PS_DIAG.section("B: write + app.refresh()");
        PS_DIAG.withUndoGuard("B", function () {
            probe22B();
            ask("B", "Alignment applied, then app.refresh() was called.");
        });

        PS_DIAG.section("C: write + refresh + layer reselect");
        PS_DIAG.withUndoGuard("C", function () {
            probe22C();
            ask("C", "Alignment applied, app.refresh(), active layer reselected, refresh again.");
        });

        PS_DIAG.section("Summary");
        PS_DIAG.log("  stages reporting a canvas update   : " + yes);
        PS_DIAG.log("  stages reporting no canvas update  : " + no);
        PS_DIAG.log("");
        PS_DIAG.log("Interpretation:");
        PS_DIAG.log("  A=no,  B=yes -> app.refresh() suffices inside a modal dialog");
        PS_DIAG.log("  A=no,  B=no  -> modal dialog blocks canvas painting; use a palette");
        PS_DIAG.log("  A=yes        -> modal already repaints; refresh is a safety net");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        try { app.refresh(); } catch (e2) {}
        PS_DIAG.close();
    }
})();
