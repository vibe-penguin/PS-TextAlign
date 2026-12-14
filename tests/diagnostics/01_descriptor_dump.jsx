// PS-TextAlign — tests / diagnostics / 01_descriptor_dump.jsx
//
// Read-only. Dumps everything Photoshop exposes about the selected text
// layers: DOM properties, the full Action Manager layer descriptor and the
// 'Txt ' text descriptor. This is the ground truth for Phase 1 research —
// the design must be built on what this script actually reports, not on what
// the API documentation implies.
//
// Run: File > Scripts > Browse..., pick this file.
// Select one or more text layers first (point text is useful here too, so the
// script can record how it differs from paragraph text).

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("01-descriptor-dump");

    try {
        PS_DIAG.section("Document");
        PS_DIAG.log("name: " + doc.name);
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");
        PS_DIAG.log("width: " + doc.width + "  height: " + doc.height);
        PS_DIAG.log("mode: " + doc.mode);
        PS_DIAG.log("layers: " + doc.layers.length);

        var layers = PS_DIAG.selectedLayers(doc);
        PS_DIAG.log("selected layers: " + layers.length);
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            var label = "Layer " + (i + 1) + ": \"" + layer.name + "\"";

            PS_DIAG.section(label + " — DOM");

            var isText = PS_DIAG.isTextLayer(layer);
            PS_DIAG.log("kind: " + layer.kind + " (text=" + isText + ")");
            PS_DIAG.log("typename: " + layer.typename);
            PS_DIAG.log("id: " + layer.id);
            PS_DIAG.log("visible: " + layer.visible + "  locked: " + layer.allLocked);
            PS_DIAG.log("bounds (with effects): " + PS_DIAG.formatBounds(PS_DIAG.layerBounds(layer, true)));
            PS_DIAG.log("boundsNoEffects: " + PS_DIAG.formatBounds(PS_DIAG.layerBounds(layer, false)));

            if (!isText) {
                PS_DIAG.log("not a text layer: descriptor dump skipped");
                continue;
            }

            var frame = PS_DIAG.textFrame(layer);
            PS_DIAG.log("textType: " + (frame ? frame.textType : "?") +
                        "  (PARAGRAPHTEXT=" + TextType.PARAGRAPHTEXT + ")");
            PS_DIAG.log("textItem.width: " + frame.width);
            PS_DIAG.log("textItem.height: " + frame.height);
            PS_DIAG.log("textItem.position (anchor): [" + frame.positionX + ", " + frame.positionY + "]");

            try { PS_DIAG.log("textItem.justification: " + layer.textItem.justification); } catch (e1) { PS_DIAG.log("textItem.justification: <error " + e1 + ">"); }
            try { PS_DIAG.log("textItem.contents: \"" + String(layer.textItem.contents).substring(0, 80) + "\""); } catch (e2) { PS_DIAG.log("textItem.contents: <error " + e2 + ">"); }
            try { PS_DIAG.log("textItem.size: " + layer.textItem.size); } catch (e3) { PS_DIAG.log("textItem.size: <error " + e3 + ">"); }
            try { PS_DIAG.log("textItem.font: " + layer.textItem.font); } catch (e4) { PS_DIAG.log("textItem.font: <error " + e4 + ">"); }
            try { PS_DIAG.log("textItem.tracking: " + layer.textItem.tracking); } catch (e5) { PS_DIAG.log("textItem.tracking: <error " + e5 + ">"); }
            try { PS_DIAG.log("textItem.leading: " + layer.textItem.leading); } catch (e6) { PS_DIAG.log("textItem.leading: <error " + e6 + ">"); }

            // Probe for DOM text-style access. Absence is a finding, not an
            // error: the core must not depend on these existing.
            PS_DIAG.log("---- DOM style collections (existence probe)");
            PS_DIAG.log("textItem.textStyleRange defined: " + (typeof layer.textItem.textStyleRange));
            PS_DIAG.log("textItem.paragraphStyleRange defined: " + (typeof layer.textItem.paragraphStyleRange));
            try {
                var tsr = layer.textItem.textStyleRange;
                if (tsr) {
                    PS_DIAG.log("textStyleRange count: " + tsr.length);
                    for (var r = 0; r < tsr.length && r < 8; r++) {
                        PS_DIAG.log("  range[" + r + "] baselineShift=" + tsr[r].baselineShift +
                                    " size=" + tsr[r].size + " font=" + tsr[r].font);
                    }
                }
            } catch (e7) {
                PS_DIAG.log("textStyleRange access failed: " + e7);
            }

            PS_DIAG.section(label + " — full layer descriptor");
            PS_DIAG.lines(PSTextAlign.AM.dumpDescriptor(PS_DIAG.layerDesc(layer), "layer"));

            var txt = PS_DIAG.textDesc(layer);
            if (!txt) {
                PS_DIAG.log("'Txt ' descriptor: <absent>");
                continue;
            }

            PS_DIAG.section(label + " — 'Txt ' descriptor");
            PS_DIAG.lines(PSTextAlign.AM.dumpDescriptor(txt, "text", { maxString: 120, maxDepth: 40 }));

            PS_DIAG.section(label + " — textKey summary");
            var key = null;
            try {
                var keyID = PSTextAlign.AM.charID("textKey") || PSTextAlign.AM.stringID("textKey");
                if (keyID && txt.hasKey(keyID)) { key = txt.getString(keyID); }
            } catch (e8) {
                PS_DIAG.log("textKey read failed: " + e8);
            }
            PS_DIAG.lines(PS_DIAG.textKeySummary(key));
        }

        PS_DIAG.section("What to look for");
        PS_DIAG.log("1. Does 'Txt ' expose textShape, textStyleRange, paragraphStyleRange?");
        PS_DIAG.log("2. Is there any vertical/box alignment key at all?");
        PS_DIAG.log("3. Which key carries baseline shift, and in what units?");
        PS_DIAG.log("4. Do the frame quad (textShape/position) and layer bounds differ?");
        PS_DIAG.log("5. Save this log: it is the reference for 02 and 03.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
