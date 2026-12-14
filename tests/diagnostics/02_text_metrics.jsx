// PS-TextAlign — tests / diagnostics / 02_text_metrics.jsx
//
// Read-only. Measures the candidate sources of "text content bounds" for the
// selected text layers and reports how far they are from the frame geometry.
//
// The point: vertical alignment needs the layout box of the text inside the
// frame, and Photoshop exposes several things that all look like candidates —
// the 'Txt ' textShape quad, 'boundingBox', layer.bounds, layer.boundsNoEffects.
// They are not the same box. This script quantifies the difference per layer so
// the design can pick a source with evidence rather than a guess.
//
// It also computes the baseline shift (in points) that would be needed to
// centre the measured content vertically, which is the magnitude test for the
// approach in 03. Nothing is modified.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("02-text-metrics");

    var MM_PER_INCH = 25.4;

    try {
        PS_DIAG.section("Document");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");
        PS_DIAG.log("px per pt: " + (doc.resolution / 72.0));

        var layers = PS_DIAG.selectedLayers(doc);
        PS_DIAG.log("selected layers: " + layers.length);

        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            PS_DIAG.section("Layer " + (i + 1) + ": \"" + layer.name + "\" (id " + layer.id + ")");

            if (!PS_DIAG.isTextLayer(layer)) {
                PS_DIAG.log("not a text layer: skipped");
                continue;
            }

            var frame = PS_DIAG.textFrame(layer);
            PS_DIAG.log("textType: " + frame.textType);

            // ---- frame geometry (what must not change) -------------------
            PS_DIAG.log("frame width: " + frame.width + " px, height: " + frame.height + " px");
            PS_DIAG.log("frame anchor (positionX, positionY): [" + frame.positionX + ", " + frame.positionY + "]");
            PS_DIAG.log("NOTE: textItem.position is the frame anchor, not four corner points.");
            PS_DIAG.log("      Frame quad (rotation/scale) must come from the 'textShape' descriptor.");

            // ---- candidate content bounds -------------------------------
            var withEffects = PS_DIAG.layerBounds(layer, true);
            var noEffects = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log("layer.bounds         : " + PS_DIAG.formatBounds(withEffects));
            PS_DIAG.log("layer.boundsNoEffects: " + PS_DIAG.formatBounds(noEffects));

            if (withEffects && noEffects) {
                PS_DIAG.log("effects expand bounds: left=" + (noEffects[0] - withEffects[0]).toFixed(3) +
                            " top=" + (noEffects[1] - withEffects[1]).toFixed(3) +
                            " right=" + (withEffects[2] - noEffects[2]).toFixed(3) +
                            " bottom=" + (withEffects[3] - noEffects[3]).toFixed(3));
            }

            // ---- 'Txt ' descriptor geometry -----------------------------
            var txt = PS_DIAG.textDesc(layer);
            if (txt) {
                var candidateKeys = ["textShape", "boundingBox", "bounds", "textBounds"];
                for (var k = 0; k < candidateKeys.length; k++) {
                    var keyName = candidateKeys[k];
                    var id = PSTextAlign.AM.stringID(keyName) ||
                             PSTextAlign.AM.charID(keyName.substring(0, 4));
                    var has = false;
                    try { has = id !== null && txt.hasKey(id); } catch (e1) { has = false; }
                    PS_DIAG.log("'Txt '." + keyName + " present: " + has);
                    if (!has) { continue; }
                    try {
                        var t = txt.getType(id);
                        if (t === DescValueType.LISTTYPE) {
                            PS_DIAG.lines(PSTextAlign.AM.dumpList(txt.getList(id), "  " + keyName, { maxString: 80 }));
                        } else if (t === DescValueType.OBJECTTYPE) {
                            PS_DIAG.lines(PSTextAlign.AM.dumpDescriptor(txt.getObjectValue(id), "  " + keyName, { maxString: 80 }));
                        }
                    } catch (e2) {
                        PS_DIAG.log("  read failed: " + e2);
                    }
                }
            }

            // ---- slack: how much room there is to align -----------------
            var contentTop = noEffects ? noEffects[1] : null;
            var contentBottom = noEffects ? noEffects[3] : null;
            if (contentTop !== null && frame.height) {
                var contentH = contentBottom - contentTop;
                PS_DIAG.log("measured content height (boundsNoEffects): " + contentH.toFixed(3) + " px");
                PS_DIAG.log("frame height - content height: " + (frame.height - contentH).toFixed(3) + " px");
                PS_DIAG.log("overflowing frame: " + (contentH > frame.height));

                // Distance to move the content so it sits centred in the frame,
                // assuming boundsNoEffects top is the content top. Positive
                // delta means "move down".
                var deltaPx = (frame.height - contentH) / 2 - (contentTop - (frame.positionY !== null ? frame.positionY : contentTop));
                var deltaPt = deltaPx * 72.0 / doc.resolution;
                PS_DIAG.log("frame anchor Y (positionY): " + frame.positionY);
                PS_DIAG.log("naive centre delta: " + deltaPx.toFixed(3) + " px = " + deltaPt.toFixed(3) + " pt");
                PS_DIAG.log("this number is a magnitude check only; it is not an implementation");
            }
        }

        PS_DIAG.section("Notes");
        PS_DIAG.log("Compare 'frame height - content height' across fonts and sizes.");
        PS_DIAG.log("If content height tracks glyph extents only, centring on it will look");
        PS_DIAG.log("optically low for text with descenders and high for all-caps lines.");
        PS_DIAG.log("That gap is why the design prefers a layout box if one exists.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
