// PS-TextAlign — tests / diagnostics / 09_full_style_harvest.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 08 explained the reflow: the stored paragraph style is a sparse delta
// (3 keys), and any write materialises the defaults into it (31 keys), after
// which Photoshop re-composes the text with different layout parameters.
// Whether the discarded baselineShift is a separate failing or a consequence
// of that same materialisation is unknown.
//
// The idea here: harvest the fully materialised styles from a throwaway
// duplicate, then write the real layer with every style key present. If the
// write is stable when nothing has to be filled in from defaults, two things
// follow — the text stops reflowing, and there is a fair test of whether the
// shift value survives.
//
//   H1  Duplicate the layer, force a materialising write on the duplicate,
//       dump the full paragraph style (all keys and values), note its bounds.
//   H2  Delete the duplicate. No helper layer is left behind.
//   H3  On the real layer, write a descriptor that carries the harvested full
//       paragraph style with the shift untouched. Control: does the text stay
//       at its original bounds?
//   H4  Same write with baselineShift = "10". Does the value stick, and does
//       the text move down without reflowing?

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("09-full-style-harvest");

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
    var STYLE  = AM.stringID("textStyle");
    var PSTYLE = AM.stringID("paragraphStyle");
    var SHIFT  = AM.stringID("baselineShift");

    var PROBE_SHIFT_PT = 10;

    function readTxtOf(target) {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(target.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function writeTxtOf(target, txt) {
        if (doc.activeLayer.id !== target.id) { doc.activeLayer = target; }
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(T_KEY, TXLR, txt);
        executeAction(SETD, d, DialogModes.NO);
    }

    function val(obj, key) {
        if (!obj || !obj.hasKey(key)) { return "<absent>"; }
        try { return "s\"" + obj.getString(key) + "\""; } catch (e1) { /* next */ }
        try { return "u" + obj.getUnitDoubleValue(key); } catch (e2) { /* next */ }
        try { return "d" + obj.getDouble(key); } catch (e3) { /* next */ }
        try { return "i" + obj.getInteger(key); } catch (e4) { /* next */ }
        try { return "e:" + AM.keyName(obj.getEnumerationValue(key)); } catch (e5) { return "<unreadable>"; }
    }

    function dumpKeys(obj, path) {
        if (!obj) { return; }
        var count = 0;
        try { count = obj.count; } catch (e) { count = 0; }
        PS_DIAG.log("  " + path + " (" + count + " keys)");
        for (var i = 0; i < count && i < 200; i++) {
            var k;
            try { k = obj.getKey(i); } catch (e2) { continue; }
            PS_DIAG.log("    " + AM.keyName(k) + " = " + val(obj, k));
        }
    }

    function boundsOf(target) {
        try {
            var b = target.boundsNoEffects;
            return [b[0].as("px"), b[1].as("px"), b[2].as("px"), b[3].as("px")];
        } catch (e) { return null; }
    }

    function report(label, target) {
        var f = PS_DIAG.textFrame(target);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(boundsOf(target)) +
                    " frame=" + f.width + "x" + f.height);
        return boundsOf(target);
    }

    function shiftOf(txt) {
        try {
            var st = txt.getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        var originalBounds = report("original:", layer);
        var originalShift = shiftOf(readTxtOf(layer));
        PS_DIAG.log("original baselineShift: " + originalShift);

        var harvestedParaStyle = null;
        var harvestedParaRange = null;

        // ==============================================================
        PS_DIAG.section("H1: harvest full paragraph style from a duplicate");
        PS_DIAG.withUndoGuard("H1 duplicate + materialise", function () {
            var temp = layer.duplicate();
            temp.name = "PSTextAlign-harvest-tmp";
            doc.activeLayer = temp;
            PS_DIAG.log("duplicate id: " + temp.id);
            report("duplicate before materialise:", temp);

            // Materialising write on the duplicate: send the descriptor back.
            var txt = readTxtOf(temp);
            var beforeKeys = 0;
            try { beforeKeys = txt.getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count; }
            catch (e0) { beforeKeys = -1; }
            PS_DIAG.log("duplicate paragraph style keys before: " + beforeKeys);

            var err = null;
            try { writeTxtOf(temp, txt); } catch (e) { err = e; }
            PS_DIAG.log("materialise write: " + (err ? ("ERROR " + err) : "accepted"));

            var txt2 = readTxtOf(temp);
            try {
                var pr = txt2.getList(PRANGE);
                harvestedParaRange = pr.getObjectValue(0);
                harvestedParaStyle = harvestedParaRange.getObjectValue(PSTYLE);
                PS_DIAG.log("harvested paragraph style keys: " + harvestedParaStyle.count);
                dumpKeys(harvestedParaStyle, "harvested.paragraphStyle");
            } catch (e1) {
                PS_DIAG.log("harvest failed: " + e1);
            }
            report("duplicate after materialise:", temp);

            temp.remove();
            PS_DIAG.log("duplicate removed");
            doc.activeLayer = layer;
        });

        if (!harvestedParaStyle) {
            PS_DIAG.section("Harvest failed");
            PS_DIAG.log("Could not obtain a full paragraph style; stopping.");
            PS_DIAG.close();
            return;
        }

        // Rebuild a paragraph style for the real layer from the harvest.
        // The harvest is stored in an ActionList item; copy its keys.
        function paragraphStyleCopy() {
            var copy = new ActionDescriptor();
            for (var i = 0; i < harvestedParaStyle.count; i++) {
                var k = harvestedParaStyle.getKey(i);
                var name = AM.keyName(k);
                // Copy by type; unknown types are skipped and will fall back to
                // defaults, which is exactly what H3 is meant to expose.
                try { copy.putString(k, harvestedParaStyle.getString(k)); continue; } catch (e1) { /* next */ }
                try { copy.putDouble(k, harvestedParaStyle.getDouble(k)); continue; } catch (e2) { /* next */ }
                try { copy.putInteger(k, harvestedParaStyle.getInteger(k)); continue; } catch (e3) { /* next */ }
                try { copy.putBoolean(k, harvestedParaStyle.getBoolean(k)); continue; } catch (e4) { /* next */ }
                try { copy.putEnumerated(k, harvestedParaStyle.getEnumerationType(k),
                                            harvestedParaStyle.getEnumerationValue(k)); continue; } catch (e5) { /* next */ }
                PS_DIAG.log("  (skipped paragraph key: " + name + ")");
            }
            return copy;
        }

        function withFullParagraphStyle(txt, shiftPt) {
            var pr = txt.getList(PRANGE);
            var newPr = new ActionList();
            for (var i = 0; i < pr.count; i++) {
                var pitem = pr.getObjectValue(i);
                pitem.putObject(PSTYLE, pitem.getObjectType(PSTYLE), paragraphStyleCopy());
                newPr.putObject(pr.getObjectType(i), pitem);
            }
            txt.putList(PRANGE, newPr);

            if (shiftPt !== null) {
                var rl = txt.getList(RANGE);
                var newRl = new ActionList();
                for (var j = 0; j < rl.count; j++) {
                    var item = rl.getObjectValue(j);
                    if (item.hasKey(STYLE)) {
                        var st = item.getObjectValue(STYLE);
                        var cur = 0;
                        if (st.hasKey(SHIFT)) {
                            try { cur = parseFloat(st.getString(SHIFT)); } catch (e1) {
                                try { cur = st.getUnitDoubleValue(SHIFT); } catch (e2) { cur = 0; }
                            }
                        }
                        st.putString(SHIFT, String(cur + shiftPt));
                        item.putObject(STYLE, item.getObjectType(STYLE), st);
                    }
                    newRl.putObject(rl.getObjectType(j), item);
                }
                txt.putList(RANGE, newRl);
            }
            return txt;
        }

        // ==============================================================
        PS_DIAG.section("H3: control write with full paragraph style, no shift change");
        PS_DIAG.withUndoGuard("H3", function () {
            report("  before:", layer);
            var txt = withFullParagraphStyle(readTxtOf(layer), null);
            var err = null;
            try { writeTxtOf(layer, txt); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write failed: " + err); return; }
            report("  after :", layer);
            PS_DIAG.log("  baselineShift: " + shiftOf(readTxtOf(layer)));
        });

        // ==============================================================
        PS_DIAG.section("H4: full paragraph style + baselineShift +" + PROBE_SHIFT_PT + " pt");
        PS_DIAG.withUndoGuard("H4", function () {
            report("  before:", layer);
            var txt = withFullParagraphStyle(readTxtOf(layer), PROBE_SHIFT_PT);
            var err = null;
            try { writeTxtOf(layer, txt); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write failed: " + err); return; }
            report("  after :", layer);
            PS_DIAG.log("  baselineShift read back: " + shiftOf(readTxtOf(layer)));
        });

        PS_DIAG.section("How to read this");
        PS_DIAG.log("H3 bounds == original bounds  => the write is stable once the paragraph");
        PS_DIAG.log("   style is complete. Reflow was caused by materialised defaults.");
        PS_DIAG.log("H4 read back 10 and moved down ~10 px => route A works; implement it.");
        PS_DIAG.log("H4 read back 0 even with a complete descriptor => the engine refuses");
        PS_DIAG.log("   the property on write; route A is finished on this build.");
        PS_DIAG.log("original bounds for comparison: " + PS_DIAG.formatBounds(originalBounds));
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
