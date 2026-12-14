// PS-TextAlign — tests / diagnostics / 16_character_style_targeted.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 15 was invalid and this probe exists because of it. Two mistakes:
//
//   1. The document was left with Baseline Shift 10 pt from the manual test of
//      14, and 15 wrote 10 pt again. "Read back 10, no movement" is what a
//      write that does nothing produces. A test whose expected change is zero
//      cannot distinguish success from a no-op.
//   2. W3 and W5 rebuilt each textStyleRange item from scratch with only
//      'from', 'to' and 'textStyle'. Photoshop rejects a range item that lacks
//      the rest of its keys, which has nothing to do with string vs integer
//      addressing — 11's C2 was accepted precisely because it kept the
//      original item intact.
//
// This probe therefore:
//
//   * reads the current baseline shift S and writes a value that differs from
//     it, so a successful write always shows a movement;
//   * mutates the existing range item in place instead of rebuilding it;
//   * logs S, the target value and the expected movement explicitly.
//
//   X1  mutate item, integer from/to, full style        (the hypothesis)
//   X2  mutate item, string from/to, full style         (addressing control)
//   X3  mutate item, from/to untouched, full style      (the 11 C2 control)
//   X4  X1 with class 'Txt ' instead of 'TxLr'
//   X5  X1 with 'paragraphStyleRange' kept              (expect the 740 -> 768
//                                                        re-wrap as a reference)
//   X6  X1 applied twice                                (absolute write)
//
// Success is all four at once: shift reads back the target, paragraph style
// still 3 keys, vertical move equals the expected delta, horizontal move 0.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("16-character-style-targeted");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var T_KEY  = AM.charID("T   ");
    var TXLR   = AM.charID("TxLr");
    var TXTCLS = AM.charID("Txt ");
    var LYR    = AM.charID("Lyr ");
    var ORDN   = AM.charID("Ordn");
    var TRGT   = AM.charID("Trgt");
    var NULLR  = AM.charID("null");
    var SETD   = AM.charID("setd");

    var RANGE  = AM.stringID("textStyleRange");
    var PRANGE = AM.stringID("paragraphStyleRange");
    var STYLE  = AM.stringID("textStyle");
    var PSTYLE = AM.stringID("paragraphStyle");
    var SHIFT  = AM.stringID("baselineShift");
    var FROM   = AM.stringID("from");
    var TO     = AM.stringID("to");

    var SHIFT_STEP = 10;

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function val(obj, key) {
        if (!obj || !obj.hasKey(key)) { return "<absent>"; }
        try { return "s\"" + obj.getString(key) + "\""; } catch (e1) { /* next */ }
        try { return "u" + obj.getUnitDoubleValue(key); } catch (e2) { /* next */ }
        try { return "d" + obj.getDouble(key); } catch (e3) { /* next */ }
        try { return "i" + obj.getInteger(key); } catch (e4) { /* next */ }
        try { return "e:" + AM.keyName(obj.getEnumerationValue(key)); } catch (e5) { return "<unreadable>"; }
    }

    function currentShiftPt() {
        try {
            var st = readTxt().getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            try { return parseFloat(st.getString(SHIFT)); } catch (e1) { return st.getUnitDoubleValue(SHIFT); }
        } catch (e2) { return 0; }
    }

    // The value written is always different from the current one, so a silent
    // no-op can never be mistaken for success.
    function chooseTarget(current) {
        return current > 5 ? current - SHIFT_STEP : current + SHIFT_STEP;
    }

    function toInt(obj, key) {
        try { return obj.getInteger(key); } catch (e1) { /* next */ }
        try { return parseInt(String(obj.getString(key)), 10); } catch (e2) { return 0; }
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height);
        return b;
    }

    function paragraphKeyCount() {
        try {
            return readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count;
        } catch (e) { return -1; }
    }

    function readShift() {
        try {
            var st = readTxt().getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    // rangeMode: "int" | "string" | "asis"
    // keepParagraph: true keeps 'paragraphStyleRange' in the payload
    function buildPayload(rangeMode, keepParagraph, target) {
        var txt = readTxt();
        if (!txt) { return null; }
        if (!keepParagraph && txt.hasKey(PRANGE)) { txt.erase(PRANGE); }

        var oldList = txt.getList(RANGE);
        var newList = new ActionList();
        for (var i = 0; i < oldList.count; i++) {
            var item = oldList.getObjectValue(i);
            if (item.hasKey(STYLE)) {
                var st = item.getObjectValue(STYLE);
                st.putString(SHIFT, String(target));
                item.putObject(STYLE, item.getObjectType(STYLE), st);
            }
            if (rangeMode === "int") {
                item.putInteger(FROM, toInt(item, FROM));
                item.putInteger(TO, toInt(item, TO));
            } else if (rangeMode === "string") {
                item.putString(FROM, String(toInt(item, FROM)));
                item.putString(TO, String(toInt(item, TO)));
            }
            newList.putObject(oldList.getObjectType(i), item);
        }
        txt.putList(RANGE, newList);
        return txt;
    }

    function write(kind, cls, payload) {
        if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(kind, cls, payload);
        executeAction(SETD, d, DialogModes.NO);
    }

    function trial(label, rangeMode, keepParagraph, kind, cls) {
        PS_DIAG.section(label);
        PS_DIAG.withUndoGuard(label, function () {
            var startShift = currentShiftPt();
            var target = chooseTarget(startShift);
            var expected = -(target - startShift);   // positive shift moves up
            PS_DIAG.log("  current shift: " + startShift + " pt   writing: " + target +
                        " pt   expected vertical move: " + expected.toFixed(3) + " px");

            var before = measure("  before:");
            var payload = buildPayload(rangeMode, keepParagraph, target);
            if (!payload) { PS_DIAG.log("  no descriptor; skipped"); return; }
            PS_DIAG.log("  payload: " + (keepParagraph ? "with" : "without") +
                        " paragraphStyleRange, ranges addressed as " + rangeMode);

            var err = null;
            try { write(kind, cls, payload); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }

            var after = measure("  after :");
            var readBack = readShift();
            var verticalMove = after[1] - before[1];
            PS_DIAG.log("  shift read back : " + readBack + "   (target " + target + ")");
            PS_DIAG.log("  paragraph keys  : " + paragraphKeyCount() + "   (3 = layout-safe)");
            PS_DIAG.log("  vertical move   : " + verticalMove.toFixed(3) + " px");
            PS_DIAG.log("  horizontal move : dLeft=" + (after[0] - before[0]).toFixed(3) +
                        " dRight=" + (after[2] - before[2]).toFixed(3) + "   (expect 0 0)");

            var stored = (String(readBack).indexOf(String(target)) !== -1);
            var moved = Math.abs(verticalMove - expected) < 0.01;
            var layoutSafe = (paragraphKeyCount() === 3);
            var noHorizontal = Math.abs(after[0] - before[0]) < 0.01 &&
                               Math.abs(after[2] - before[2]) < 0.01;
            PS_DIAG.log("  VERDICT stored=" + stored + " moved=" + moved +
                        " layoutSafe=" + layoutSafe + " noHorizontal=" + noHorizontal +
                        (stored && moved && layoutSafe && noHorizontal ? "  => THIS IS THE PATH" : ""));
        });
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        var original = measure("original:");
        PS_DIAG.log("original shift: " + readShift() +
                    "   paragraph keys: " + paragraphKeyCount());

        trial("X1: integer from/to, full style, T   /TxLr", "int", false, T_KEY, TXLR);
        trial("X2: string from/to, full style", "string", false, T_KEY, TXLR);
        trial("X3: from/to untouched, full style (11 C2 control)", "asis", false, T_KEY, TXLR);
        trial("X4: integer from/to, full style, T   /Txt ", "int", false, T_KEY, TXTCLS);
        trial("X5: integer from/to, paragraphStyleRange kept", "int", true, T_KEY, TXLR);

        PS_DIAG.section("X6: X1 twice in a row");
        PS_DIAG.withUndoGuard("X6", function () {
            var startShift = currentShiftPt();
            var target = chooseTarget(startShift);
            measure("  before first :");
            try { write(T_KEY, TXLR, buildPayload("int", false, target)); }
            catch (e) { PS_DIAG.log("  first REJECTED: " + e); return; }
            var b1 = measure("  after first  :");
            try { write(T_KEY, TXLR, buildPayload("int", false, target)); }
            catch (e2) { PS_DIAG.log("  second REJECTED: " + e2); return; }
            var b2 = measure("  after second :");
            PS_DIAG.log("  first == second: " + (Math.abs(b1[1] - b2[1]) < 0.01));
            PS_DIAG.log("  shift after second: " + readShift() + "   (target " + target + ")");
        });

        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original: " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("A stage with stored=true moved=true layoutSafe=true noHorizontal=true");
        PS_DIAG.log("   is the write path the panel uses. Build the core on it.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
