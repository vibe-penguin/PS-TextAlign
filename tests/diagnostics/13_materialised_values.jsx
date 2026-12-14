// PS-TextAlign — tests / diagnostics / 13_materialised_values.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 12 proved the vertical lever: textItem.baselineShift is exact, symmetric,
// reversible and idempotent. It also confirmed the one remaining problem —
// every DOM shift write materialises the paragraph style (3 keys -> 31) and
// the text re-wraps (740 -> 768 px), and resetting the shift to 0 does not
// undo the re-wrap.
//
// 10 showed the re-wrap is triggered by writing 'paragraphStyleRange' and by
// nothing else. That leaves two explanations, and this probe separates them:
//
//   (a) One of the values Photoshop fills in differs from the value the layer
//       was actually inheriting before. If so, writing the materialised style
//       with that value corrected restores the 740 px layout, and the tool can
//       apply shifts without touching the layout.
//   (b) The re-wrap is simply what re-composition produces on this document,
//       independent of any value. Then no value fixes it and the behaviour is
//       Photoshop's own, which belongs in docs/LIMITATIONS.md.
//
// Method: harvest the 31-key paragraph style from a throwaway duplicate (as 09
// did — that part worked), then write it back to the real layer with one value
// changed at a time. The harvested descriptor is passed through as-is; 09
// failed because it rebuilt the style key by key, and this probe does not
// rebuild anything.
//
//   V0  control: write the harvested style unchanged -> expect 740 -> 768
//   V1..Vn  one candidate value replaced per stage, measure after each
//
// The first stage whose bounds equal the original 740 px identifies the value
// that has to be pinned. If none does, explanation (b) holds.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("13-materialised-values");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var T_KEY = AM.charID("T   ");
    var TXLR  = AM.charID("TxLr");
    var LYR   = AM.charID("Lyr ");
    var ORDN  = AM.charID("Ordn");
    var TRGT  = AM.charID("Trgt");
    var NULLR = AM.charID("null");
    var SETD  = AM.charID("setd");

    var RANGE  = AM.stringID("textStyleRange");
    var PRANGE = AM.stringID("paragraphStyleRange");
    var PSTYLE = AM.stringID("paragraphStyle");

    // Values worth testing. Horizontal wrap depends on the composer engine,
    // hyphenation, hanging punctuation, kinsoku and justification; the leading
    // entries are included only to show that vertical keys do not matter.
    var CANDIDATES = [
        { key: "textEveryLineComposer", kind: "string", values: ["false", "true"] },
        { key: "hyphenate",            kind: "string", values: ["true"] },
        { key: "hangingRoman",         kind: "string", values: ["true"] },
        { key: "textComposerEngine",   kind: "enum",   values: [
            "textEngineLatinComposer",
            "textEngineEastAsianComposer",
            "textEngineMiddleEasternComposer",
            "textEngineSouthAsianComposer",
            "textOptycaComposer"
        ] },
        { key: "burasagari",           kind: "enum",   values: ["burasagariNone", "burasagariStandard"] },
        { key: "preferredKinsokuOrder",kind: "enum",   values: ["pushIn", "pushOut"] },
        { key: "kashidaWidthType",     kind: "enum",   values: ["kashidaWidthNone", "kashidaWidthShort", "kashidaWidthLong"] },
        { key: "leadingType",          kind: "enum",   values: ["leadingBelow", "leadingAbove"] },
        { key: "autoLeadingPercentage",kind: "string", values: ["1"] }
    ];

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function writeTxtFull(txt) {
        if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(T_KEY, TXLR, txt);
        executeAction(SETD, d, DialogModes.NO);
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height);
        return b;
    }

    function val(obj, key) {
        if (!obj || !obj.hasKey(key)) { return "<absent>"; }
        try { return "s\"" + obj.getString(key) + "\""; } catch (e1) { /* next */ }
        try { return "u" + obj.getUnitDoubleValue(key); } catch (e2) { /* next */ }
        try { return "d" + obj.getDouble(key); } catch (e3) { /* next */ }
        try { return "i" + obj.getInteger(key); } catch (e4) { /* next */ }
        try { return "e:" + AM.keyName(obj.getEnumerationValue(key)); } catch (e5) { return "<unreadable>"; }
    }

    function sameBounds(a, b) {
        if (!a || !b) { return false; }
        for (var i = 0; i < 4; i++) {
            if (Math.abs(a[i] - b[i]) > 0.01) { return false; }
        }
        return true;
    }

    // Write the whole 'Txt ' object back with the harvested paragraph style
    // substituted for every paragraph range. Character styles are untouched.
    function writeWithHarvestedStyle() {
        var txt = readTxt();
        var pl = txt.getList(PRANGE);
        var out = new ActionList();
        for (var i = 0; i < pl.count; i++) {
            var item = pl.getObjectValue(i);
            item.putObject(PSTYLE, item.getObjectType(PSTYLE), harvestedStyle);
            out.putObject(pl.getObjectType(i), item);
        }
        txt.putList(PRANGE, out);
        writeTxtFull(txt);
    }

    var harvestedStyle = null;
    var harvestedTypes = {};   // key name -> { kind, type, value/string }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        var original = measure("original:");
        var originalContents = "";
        try { originalContents = String(layer.textItem.contents); } catch (e0) { originalContents = "<unreadable>"; }
        PS_DIAG.log("contents length: " + originalContents.length);

        // ==============================================================
        PS_DIAG.section("H: harvest the materialised paragraph style");
        PS_DIAG.withUndoGuard("H", function () {
            var temp = layer.duplicate();
            temp.name = "PSTextAlign-harvest-tmp";
            doc.activeLayer = temp;
            var txt = AM.getTextDescriptor(AM.getLayerDescriptorById(temp.id));
            var ref = new ActionReference();
            ref.putEnumerated(LYR, ORDN, TRGT);
            var d = new ActionDescriptor();
            d.putReference(NULLR, ref);
            d.putObject(T_KEY, TXLR, txt);
            executeAction(SETD, d, DialogModes.NO);
            PS_DIAG.log("materialise write: accepted");

            var txt2 = AM.getTextDescriptor(AM.getLayerDescriptorById(temp.id));
            harvestedStyle = txt2.getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
            PS_DIAG.log("harvested keys: " + harvestedStyle.count);

            for (var i = 0; i < harvestedStyle.count; i++) {
                var k = harvestedStyle.getKey(i);
                var name = AM.keyName(k);
                var rec = { key: k, kind: "unknown" };
                try {
                    rec.string = harvestedStyle.getString(k);
                    rec.kind = "string";
                } catch (e1) {
                    try {
                        rec.type = harvestedStyle.getEnumerationType(k);
                        rec.value = harvestedStyle.getEnumerationValue(k);
                        rec.kind = "enum";
                    } catch (e2) { rec.kind = "unknown"; }
                }
                harvestedTypes[name] = rec;
            }
            PS_DIAG.log("harvested key kinds recorded: " + harvestedStyle.count);

            temp.remove();
            PS_DIAG.log("duplicate removed");
            doc.activeLayer = layer;
        });

        if (!harvestedStyle) {
            PS_DIAG.log("harvest failed; stopping.");
            PS_DIAG.close();
            return;
        }

        // ==============================================================
        PS_DIAG.section("V0: control — write the harvested style unchanged");
        PS_DIAG.withUndoGuard("V0", function () {
            measure("  before:");
            var err = null;
            try { writeWithHarvestedStyle(); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }
            var after = measure("  after :");
            PS_DIAG.log("  stable=" + sameBounds(original, after) +
                        "  (false is expected: this is the reflow under test)");
            var txt = readTxt();
            try {
                PS_DIAG.log("  paragraph keys now: " +
                            txt.getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count);
            } catch (e3) { PS_DIAG.log("  paragraph keys: <unreadable>"); }
        });

        // ==============================================================
        PS_DIAG.section("V1: one value replaced per stage");
        for (var ci = 0; ci < CANDIDATES.length; ci++) {
            var cand = CANDIDATES[ci];
            var rec = harvestedTypes[cand.key];
            if (!rec || rec.kind === "unknown") {
                PS_DIAG.log("  skip " + cand.key + ": not a writable string/enum key in the harvest");
                continue;
            }
            for (var vi = 0; vi < cand.values.length; vi++) {
                testValue(cand, rec, cand.values[vi]);
            }
        }

        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original bounds: " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("Any stage above with stable=true names a value that has to be pinned;");
        PS_DIAG.log("   the tool can then write a style that does not change the layout.");
        PS_DIAG.log("No stage stable=true => the re-wrap is what re-composition produces on");
        PS_DIAG.log("   this build, not a wrong default. Record it in LIMITATIONS.md.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }

    // --------------------------------------------------------------
    function testValue(cand, rec, candidateValue) {
        var label = "V/" + cand.key + "=" + candidateValue;
        PS_DIAG.section(label);
        PS_DIAG.withUndoGuard(label, function () {
            var before = measure("  before:");
            var applied = null;
            try {
                if (cand.kind === "string") {
                    harvestedStyle.putString(rec.key, candidateValue);
                    applied = candidateValue;
                } else {
                    var enumValue = AM.stringID(candidateValue);
                    if (!enumValue) { PS_DIAG.log("  unknown enumeration name; skipped"); return; }
                    harvestedStyle.putEnumerated(rec.key, rec.type, enumValue);
                    applied = candidateValue;
                }
            } catch (e1) {
                PS_DIAG.log("  could not set the value: " + e1);
                restoreValue(rec);
                return;
            }
            var err = null;
            try { writeWithHarvestedStyle(); } catch (e2) { err = e2; }
            if (err) {
                PS_DIAG.log("  write REJECTED: " + err);
                restoreValue(rec);
                return;
            }
            var after = measure("  after :");
            PS_DIAG.log("  stable=" + sameBounds(original, after));
            restoreValue(rec);
        });
    }

    function restoreValue(rec) {
        try {
            if (rec.kind === "string") {
                harvestedStyle.putString(rec.key, rec.string);
            } else if (rec.kind === "enum") {
                harvestedStyle.putEnumerated(rec.key, rec.type, rec.value);
            }
        } catch (e) { PS_DIAG.log("  (could not restore " + AM.keyName(rec.key) + ")"); }
    }
})();
