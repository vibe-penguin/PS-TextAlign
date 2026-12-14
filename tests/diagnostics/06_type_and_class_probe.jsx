// PS-TextAlign — tests / diagnostics / 06_type_and_class_probe.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 05 established two facts that change the diagnosis:
//
//   1. Text style values are stored as STRINGS on PS 25.5:
//      textStyleRange[0].from          = "0"
//      textStyleRange[0].to            = "227"
//      textStyleRange[0].textStyle.baselineShift = "0"
//      Writing them with putUnitDouble is a type mismatch, which is the most
//      likely reason the value was dropped and the text re-composed.
//
//   2. The property reference (Prpr:"Txt ") cannot be used to set; PS answers
//      "The command 'Set' is not currently available".
//
// What is still unknown is the (property key, object class) pair PS accepts on
// a layer-reference set. ScriptListener's text-content write uses key "T   "
// with class "TxLr"; 03/04 used "T   " with class "Txt " and stored nothing.
//
// This probe writes the descriptor back UNCHANGED through each candidate pair
// and measures whether the text re-lays out. A pair that round-trips cleanly is
// the foundation; only then is a baseline shift written through it, as a string.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("06-type-and-class");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var PRPR  = AM.charID("Prpr");
    var TXT   = AM.charID("Txt ");
    var TXLR  = AM.charID("TxLr");
    var T_KEY = AM.charID("T   ");
    var LYR   = AM.charID("Lyr ");
    var ORDN  = AM.charID("Ordn");
    var TRGT  = AM.charID("Trgt");
    var NULLR = AM.charID("null");
    var SETD  = AM.charID("setd");

    var RANGE = AM.stringID("textStyleRange");
    var STYLE = AM.stringID("textStyle");
    var SHIFT = AM.stringID("baselineShift");

    var PROBE_SHIFT_PT = 10;
    var EPS = 0.01;

    // ------------------------------------------------------------------
    // Reading
    // ------------------------------------------------------------------
    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    // Text style values are strings in this version; read them as such and
    // fall back to the numeric getters so the probe works on other versions.
    function readShift(st) {
        if (!st || !st.hasKey(SHIFT)) { return null; }
        try { return parseFloat(st.getString(SHIFT)); } catch (e1) { /* next */ }
        try { return st.getUnitDoubleValue(SHIFT); } catch (e2) { /* next */ }
        try { return st.getDouble(SHIFT); } catch (e3) { return null; }
    }

    function readShiftRaw(st) {
        if (!st || !st.hasKey(SHIFT)) { return "<absent>"; }
        try { return "string \"" + st.getString(SHIFT) + "\""; } catch (e1) { /* next */ }
        try { return "unitdouble " + st.getUnitDoubleValue(SHIFT) + " " +
                     AM.keyName(st.getUnitDoubleType(SHIFT)); } catch (e2) { /* next */ }
        try { return "double " + st.getDouble(SHIFT); } catch (e3) { return "<unreadable>"; }
    }

    // ------------------------------------------------------------------
    // Writing
    // ------------------------------------------------------------------
    function writeTxt(txt, key, cls) {
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(key, cls, txt);
        executeAction(SETD, d, DialogModes.NO);
    }

    // Rewrite every style run with a string baseline shift. Everything else is
    // copied through untouched: same item objects, same string-encoded fields.
    function withShift(txt, deltaPt) {
        var oldList = txt.getList(RANGE);
        var newList = new ActionList();
        var count = 0;
        for (var i = 0; i < oldList.count; i++) {
            var item = oldList.getObjectValue(i);
            if (item.hasKey(STYLE)) {
                var st = item.getObjectValue(STYLE);
                var cur = readShift(st);
                if (cur === null) { cur = 0; }
                st.putString(SHIFT, String(cur + deltaPt));
                item.putObject(STYLE, item.getObjectType(STYLE), st);
                count++;
            }
            newList.putObject(oldList.getObjectType(i), item);
        }
        txt.putList(RANGE, newList);
        return count;
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " anchor=[" + f.positionX + ", " + f.positionY + "]");
        return b;
    }

    function sameBounds(a, b) {
        if (!a || !b) { return false; }
        return Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS &&
               Math.abs(a[2] - b[2]) < EPS && Math.abs(a[3] - b[3]) < EPS;
    }

    function describePair(key, cls) {
        return AM.keyName(key) + " / " + AM.keyName(cls);
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");

        // --------------------------------------------------------------
        PS_DIAG.section("Structure (string vs numeric)");
        var probe = readTxt();
        if (!probe) { PS_DIAG.close(); return; }
        var plist = probe.getList(RANGE);
        var pitem = plist.getObjectValue(0);
        PS_DIAG.log("range count: " + plist.count + "  item type: " + AM.keyName(plist.getObjectType(0)));
        var pkeys = ["from", "to"];
        for (var pk = 0; pk < pkeys.length; pk++) {
            var kid = AM.stringID(pkeys[pk]);
            var raw = "<absent>";
            try { raw = "string \"" + pitem.getString(kid) + "\""; } catch (e1) {
                try { raw = "integer " + pitem.getInteger(kid); } catch (e2) { raw = "<unreadable>"; }
            }
            PS_DIAG.log("  " + pkeys[pk] + " : " + raw);
        }
        if (pitem.hasKey(STYLE)) {
            PS_DIAG.log("  baselineShift : " + readShiftRaw(pitem.getObjectValue(STYLE)));
        }

        // --------------------------------------------------------------
        PS_DIAG.section("Null-write matrix: which (key, class) round-trips cleanly?");
        var pairs = [
            { key: T_KEY, cls: TXT,   label: "T    / Txt " },
            { key: T_KEY, cls: TXLR,  label: "T    / TxLr" },
            { key: TXT,   cls: TXT,   label: "Txt  / Txt " },
            { key: TXT,   cls: TXLR,  label: "Txt  / TxLr" }
        ];
        var best = null;

        for (var i = 0; i < pairs.length; i++) {
            (function (pair) {
                PS_DIAG.section("Pair " + (i + 1) + ": " + pair.label);
                var ok = false, reflow = true, error = null;
                PS_DIAG.withUndoGuard("null write " + pair.label, function () {
                    var before = measure("  before:");
                    var txt = readTxt();
                    try {
                        writeTxt(txt, pair.key, pair.cls);
                        ok = true;
                    } catch (e) {
                        error = e;
                    }
                    if (ok) {
                        var after = measure("  after :");
                        reflow = !sameBounds(before, after);
                    }
                });
                PS_DIAG.log("  result: " + (error ? ("ERROR " + error)
                                              : (ok ? (reflow ? "writes, but reflows" : "clean, no reflow")
                                                    : "did not run")));
                if (ok && !reflow && !best) {
                    best = pair;
                    PS_DIAG.log("  -> first clean pair, will be used for the shift test");
                }
            })(pairs[i]);
        }

        if (!best) {
            PS_DIAG.section("No clean pair");
            PS_DIAG.log("Every (key, class) pair either errors or re-lays out the text when");
            PS_DIAG.log("the descriptor is written back unchanged. A write path that changes");
            PS_DIAG.log("line breaking with zero modifications cannot satisfy the");
            PS_DIAG.log("non-destructive requirement, so route A is not viable on this build.");
            PS_DIAG.log("Next: route B (hunt a vertical alignment key) or document the limit.");
            PS_DIAG.close();
            return;
        }

        // --------------------------------------------------------------
        PS_DIAG.section("Shift write through " + best.label + " (+" + PROBE_SHIFT_PT + " pt)");
        PS_DIAG.withUndoGuard("shift write", function () {
            var before = measure("  before:");
            var txt = readTxt();
            var written = withShift(txt, PROBE_SHIFT_PT);
            PS_DIAG.log("  runs rewritten: " + written);
            try {
                writeTxt(txt, best.key, best.cls);
            } catch (e) {
                PS_DIAG.log("  write failed: " + e);
                return;
            }
            var after = measure("  after :");

            var txt2 = readTxt();
            var st2 = txt2.getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            PS_DIAG.log("  baselineShift read back: " + readShiftRaw(st2));
            PS_DIAG.log("  vertical movement: " + (after && before ? (after[1] - before[1]).toFixed(3) : "?") +
                        " px (expected about +" + PROBE_SHIFT_PT + " at 72 ppi)");
            PS_DIAG.log("  width change: " + (after && before ? (after[2] - after[0]) - (before[2] - before[0]) : "?") + " px");
        });

        // --------------------------------------------------------------
        PS_DIAG.section("Idempotency through the same path");
        PS_DIAG.withUndoGuard("idempotency", function () {
            var txt = readTxt();
            withShift(txt, PROBE_SHIFT_PT);
            writeTxt(txt, best.key, best.cls);
            var first = measure("  after first :");

            // Re-apply the same absolute target: read, compute delta to target.
            var txt2 = readTxt();
            var cur = readShift(txt2.getList(RANGE).getObjectValue(0).getObjectValue(STYLE));
            var delta = PROBE_SHIFT_PT - (cur === null ? 0 : cur);
            PS_DIAG.log("  current " + cur + " pt, delta to target " + delta.toFixed(3) + " pt");
            if (Math.abs(delta) >= EPS) {
                var txt3 = readTxt();
                withShift(txt3, delta);
                writeTxt(txt3, best.key, best.cls);
            }
            var second = measure("  after second:");
            PS_DIAG.log("  drift: " + (first && second ? Math.abs(second[1] - first[1]).toFixed(3) : "?") + " px");
        });

        PS_DIAG.section("Notes");
        PS_DIAG.log("If the shift writes as a string and moves the text, route A is alive.");
        PS_DIAG.log("Check the sample visually: text near the frame edge may now overflow.");
        PS_DIAG.log("Manual follow-ups: save/reopen, undo, editing after alignment.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
