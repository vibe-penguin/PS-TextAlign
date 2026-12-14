// PS-TextAlign — tests / diagnostics / 21_core_verification.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// This is the first real test of the core API. It calls PSTextAlign.align()
// directly, measures before/after, and verifies:
//
//   V1  align center+center: glyph block centred in both axes
//   V2  align left+top: glyph block at top-left of frame
//   V3  align right+bottom: glyph block at bottom-right
//   V4  idempotency: running center+center twice gives identical bounds
//   V5  axis independence: horizontal-only does not change vertical position
//   V6  axis independence: vertical-only does not change horizontal extents
//   V7  result object shape: success, layerId, changed, warnings are present

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("21-core-verification");

    var layer = doc.activeLayer;

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height +
                    " anchor=[" + f.positionX + ", " + f.positionY + "]");
        return b;
    }

    function near(a, b) { return Math.abs(a - b) < 1.5; }

    function checkResult(r, label) {
        PS_DIAG.log("  result: success=" + r.success + " changed=" + r.changed +
                    " layerId=" + r.layerId +
                    (r.error ? " error=" + r.error : "") +
                    (r.warnings && r.warnings.length ? " warnings=[" + r.warnings.join("; ") + "]" : ""));
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        measure("original:");

        var frameLeft, frameTop, frameRight, frameBottom, frameWidth, frameHeight;
        try {
            var item = layer.textItem;
            var p = item.position;
            frameLeft   = p[0].as("px");
            frameTop    = p[1].as("px");
            frameWidth  = item.width.as("px");
            frameHeight = item.height.as("px");
            frameRight  = frameLeft + frameWidth;
            frameBottom = frameTop + frameHeight;
            PS_DIAG.log("frame: [" + frameLeft.toFixed(1) + ", " + frameTop.toFixed(1) + ", " +
                        frameRight.toFixed(1) + ", " + frameBottom.toFixed(1) + "]  " +
                        frameWidth.toFixed(1) + "x" + frameHeight.toFixed(1));
        } catch (e0) {
            PS_DIAG.log("Could not read frame dimensions: " + e0);
            PS_DIAG.close();
            return;
        }

        // ==============================================================
        PS_DIAG.section("V1: align center+center");
        PS_DIAG.withUndoGuard("V1", function () {
            measure("  before:");
            var r = PSTextAlign.align(doc, layer, "center", "center");
            checkResult(r, "V1");
            var b = measure("  after :");
            if (!b) { return; }
            var glyphCenterX = (b[0] + b[2]) / 2;
            var glyphCenterY = (b[1] + b[3]) / 2;
            var frameCenterX = (frameLeft + frameRight) / 2;
            var frameCenterY = (frameTop + frameBottom) / 2;
            PS_DIAG.log("  glyph center X: " + glyphCenterX.toFixed(2) +
                        "  frame center X: " + frameCenterX.toFixed(2) +
                        "  diff: " + Math.abs(glyphCenterX - frameCenterX).toFixed(2) +
                        "  ok=" + near(glyphCenterX, frameCenterX));
            PS_DIAG.log("  glyph center Y: " + glyphCenterY.toFixed(2) +
                        "  frame center Y: " + frameCenterY.toFixed(2) +
                        "  diff: " + Math.abs(glyphCenterY - frameCenterY).toFixed(2) +
                        "  ok=" + near(glyphCenterY, frameCenterY));
        });

        // ==============================================================
        PS_DIAG.section("V2: align left+top");
        PS_DIAG.withUndoGuard("V2", function () {
            measure("  before:");
            var r = PSTextAlign.align(doc, layer, "left", "top");
            checkResult(r, "V2");
            var b = measure("  after :");
            if (!b) { return; }
            PS_DIAG.log("  glyphTop == frameTop: " + near(b[1], frameTop) +
                        "  diff=" + Math.abs(b[1] - frameTop).toFixed(2));
        });

        // ==============================================================
        PS_DIAG.section("V3: align right+bottom");
        PS_DIAG.withUndoGuard("V3", function () {
            measure("  before:");
            var r = PSTextAlign.align(doc, layer, "right", "bottom");
            checkResult(r, "V3");
            var b = measure("  after :");
            if (!b) { return; }
            var glyphHeight = b[3] - b[1];
            var expectedBottom = frameBottom;
            PS_DIAG.log("  glyphBottom == frameBottom: " +
                        near(b[1] + glyphHeight, expectedBottom) +
                        "  diff=" + Math.abs(b[1] + glyphHeight - expectedBottom).toFixed(2));
        });

        // ==============================================================
        PS_DIAG.section("V4: idempotency — center+center twice");
        PS_DIAG.withUndoGuard("V4", function () {
            var r1 = PSTextAlign.align(doc, layer, "center", "center");
            var b1 = measure("  after first :");
            var r2 = PSTextAlign.align(doc, layer, "center", "center");
            var b2 = measure("  after second:");
            if (!b1 || !b2) { return; }
            PS_DIAG.log("  bounds unchanged: " +
                        (near(b1[0], b2[0]) && near(b1[1], b2[1]) &&
                         near(b1[2], b2[2]) && near(b1[3], b2[3])));
            PS_DIAG.log("  second changed=" + r2.changed +
                        "  (false = correctly detected no-op)");
        });

        // ==============================================================
        PS_DIAG.section("V5: horizontal-only does not shift vertical");
        PS_DIAG.withUndoGuard("V5", function () {
            var b0 = measure("  start:");
            PSTextAlign.alignHorizontal(doc, layer, "center");
            var b1 = measure("  after H:");
            if (!b0 || !b1) { return; }
            PS_DIAG.log("  vertical position unchanged: " +
                        (near(b0[1], b1[1]) && near(b0[3], b1[3])) +
                        "  dTop=" + (b1[1] - b0[1]).toFixed(2) +
                        "  dBottom=" + (b1[3] - b0[3]).toFixed(2));
        });

        // ==============================================================
        PS_DIAG.section("V6: vertical-only does not change horizontal extents");
        PS_DIAG.withUndoGuard("V6", function () {
            // Force materialisation first by writing the shift explicitly to 0.
            // This ensures the paragraph style is at 31 keys before we test
            // whether a vertical-only align disturbs horizontal extents.
            try { layer.textItem.baselineShift = UnitValue(0, "pt"); } catch (em) { /* ok */ }
            var b0 = measure("  after materialise :");
            PSTextAlign.alignVertical(doc, layer, "center");
            var b1 = measure("  after V center    :");
            if (!b0 || !b1) { return; }
            PS_DIAG.log("  horizontal extents unchanged: " +
                        (near(b0[0], b1[0]) && near(b0[2], b1[2])) +
                        "  dLeft=" + (b1[0] - b0[0]).toFixed(2) +
                        "  dRight=" + (b1[2] - b0[2]).toFixed(2));
        });

        // ==============================================================
        PS_DIAG.section("V7: result object shape");
        PS_DIAG.withUndoGuard("V7", function () {
            var r = PSTextAlign.align(doc, layer, "center", "center");
            PS_DIAG.log("  success:    " + (typeof r.success    === "boolean" ? "ok" : "MISSING"));
            PS_DIAG.log("  layerId:    " + (typeof r.layerId    === "number"  ? "ok (" + r.layerId + ")" : "MISSING"));
            PS_DIAG.log("  changed:    " + (typeof r.changed    === "boolean" ? "ok" : "MISSING"));
            PS_DIAG.log("  horizontal: " + (r.horizontal !== undefined         ? "ok (" + r.horizontal + ")" : "MISSING"));
            PS_DIAG.log("  vertical:   " + (r.vertical   !== undefined         ? "ok (" + r.vertical + ")" : "MISSING"));
            PS_DIAG.log("  shiftPt:    " + (r.shiftPt    !== undefined         ? "ok (" + r.shiftPt + ")" : "MISSING"));
            PS_DIAG.log("  warnings:   " + (r.warnings instanceof Array        ? "ok (len=" + r.warnings.length + ")" : "MISSING"));
            PS_DIAG.log("  error:      " + (r.error      !== undefined         ? "ok (" + r.error + ")" : "MISSING"));
        });

        PS_DIAG.section("How to read this");
        PS_DIAG.log("V1 centers ok => vertical + horizontal alignment works.");
        PS_DIAG.log("V4 changed=false on second run => idempotency holds.");
        PS_DIAG.log("V5 vertical unchanged => axis independence (H axis) holds.");
        PS_DIAG.log("V6 horizontal unchanged => axis independence (V axis) holds.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
