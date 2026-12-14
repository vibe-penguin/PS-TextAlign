// PS-TextAlign — tests / diagnostics / 05_canonical_write.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 04 showed that writing the 'Txt ' object through a layer reference with the
// "T   " key does not change the stored descriptor at all, yet re-lays out the
// text. This probe tests the canonical property form instead:
//
//   reference = Prpr:"Txt " + Lyr:Ordn:Trgt
//   value     = <the same 'Txt ' object, set back>
//
// Three experiments, in order:
//
//   E1  Read the 'Txt ' object through the property reference and dump it with
//       a probing dumper (no DescValueType dispatch) so the real style-range
//       keys and values are finally visible.
//
//   E2  Null write: set the descriptor back unchanged. If the text re-lays out
//       even with no modification, this write path is lossy by nature and
//       route A cannot be built on it.
//
//   E3  Real write: add the shift to every style run, set back, then read the
//       value from a fresh property read and measure the glyph bounds.
//
// Every step records bounds, anchor and the value read back from the engine.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("05-canonical-write");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var PRPR  = AM.charID("Prpr");
    var TXT   = AM.charID("Txt ");
    var LYR   = AM.charID("Lyr ");
    var ORDN  = AM.charID("Ordn");
    var TRGT  = AM.charID("Trgt");
    var NULLR = AM.charID("null");
    var SETD  = AM.charID("setd");

    var RANGE = AM.stringID("textStyleRange");
    var STYLE = AM.stringID("textStyle");
    var SHIFT = AM.stringID("baselineShift");

    var PROBE_SHIFT_PT = 10;

    // ------------------------------------------------------------------
    // Probing dumper: try each getter, report the first that works.
    // Deliberately ignores DescValueType, which misreports here.
    // ------------------------------------------------------------------
    function probeValue(container, key, isList, index) {
        var g = function (name) {
            try {
                if (isList) { return container[name](index); }
                return container[name](key);
            } catch (e) { return { failed: true, err: e }; }
        };
        var v;
        v = g("getString");
        if (!v || !v.failed) { return "string \"" + String(v).substring(0, 80) + "\""; }
        v = g("getInteger");
        if (!v || !v.failed) { return "integer " + v; }
        v = g("getDouble");
        if (!v || !v.failed) { return "double " + v; }
        v = g("getBoolean");
        if (!v || !v.failed) { return "bool " + v; }
        try {
            var ud = isList ? container.getUnitDoubleValue(index) : container.getUnitDoubleValue(key);
            var ut = "?";
            try {
                ut = AM.keyName(isList ? container.getUnitDoubleType(index) : container.getUnitDoubleType(key));
            } catch (e1) { ut = "?"; }
            return "unitdouble " + ud + " " + ut;
        } catch (e2) { /* not a unit double */ }
        try {
            var ev = isList ? container.getEnumerationValue(index) : container.getEnumerationValue(key);
            return "enum " + AM.keyName(ev);
        } catch (e3) { /* not an enum */ }
        try {
            var lv = isList ? container.getList(index) : container.getList(key);
            return "list[" + lv.count + "]";
        } catch (e4) { /* not a list */ }
        try {
            var ov = isList ? container.getObjectValue(index) : container.getObjectValue(key);
            return "object(" + ov.count + " keys)";
        } catch (e5) { /* not an object */ }
        return "<unreadable>";
    }

    function probeObject(desc, path, out, depth) {
        if (depth > 12) { out.push(path + " : <depth>"); return; }
        var count = 0;
        try { count = desc.count; } catch (e) { count = 0; }
        for (var i = 0; i < count; i++) {
            var key;
            try { key = desc.getKey(i); } catch (e2) { continue; }
            var name = AM.keyName(key);
            var p = path + "." + name;
            out.push(p + " : " + probeValue(desc, key, false));
            try {
                out.push.apply(out, []);
                var sub = null;
                try { sub = desc.getObjectValue(key); } catch (e3) { sub = null; }
                if (sub) { probeObject(sub, p, out, depth + 1); continue; }
                var lst = null;
                try { lst = desc.getList(key); } catch (e4) { lst = null; }
                if (lst) { probeList(lst, p, out, depth + 1); }
            } catch (e5) { /* ignore */ }
        }
    }

    function probeList(list, path, out, depth) {
        if (depth > 12) { out.push(path + " : <depth>"); return; }
        var count = 0;
        try { count = list.count; } catch (e) { count = 0; }
        out.push(path + " : list[" + count + "]");
        for (var i = 0; i < count && i < 24; i++) {
            var p = path + "[" + i + "]";
            out.push(p + " : " + probeValue(list, null, true, i));
            try {
                var sub = null;
                try { sub = list.getObjectValue(i); } catch (e3) { sub = null; }
                if (sub) { probeObject(sub, p, out, depth + 1); continue; }
                var inner = null;
                try { inner = list.getList(i); } catch (e4) { inner = null; }
                if (inner) { probeList(inner, p, out, depth + 1); }
            } catch (e5) { /* ignore */ }
        }
    }

    function dumpText(path, out) {
        var d = readTextProperty();
        if (!d) { out.push(path + " : <unavailable>"); return; }
        probeObject(d, path, out, 0);
    }

    // ------------------------------------------------------------------
    // Property access
    // ------------------------------------------------------------------
    function textPropertyRef() {
        var ref = new ActionReference();
        ref.putProperty(PRPR, TXT);
        ref.putEnumerated(LYR, ORDN, TRGT);
        return ref;
    }

    function readTextProperty() {
        try { return executeActionGet(textPropertyRef()); }
        catch (e) {
            PS_DIAG.log("readTextProperty failed: " + e);
            return null;
        }
    }

    // Canonical set: reference the property, supply the object.
    function writeTextProperty(textDesc) {
        var d = new ActionDescriptor();
        d.putReference(NULLR, textPropertyRef());
        d.putObject(TXT, TXT, textDesc);
        executeAction(SETD, d, DialogModes.NO);
    }

    function shiftOfFirstRange(desc) {
        try {
            var list = desc.getList(RANGE);
            if (!list || list.count === 0) { return null; }
            var item = list.getObjectValue(0);
            if (!item.hasKey(STYLE)) { return null; }
            var st = item.getObjectValue(STYLE);
            if (!st.hasKey(SHIFT)) { return "0 (absent)"; }
            return st.getUnitDoubleValue(SHIFT) + " " + AM.keyName(st.getUnitDoubleType(SHIFT));
        } catch (e) {
            return "<error " + e + ">";
        }
    }

    function rewriteWithShift(deltaPt) {
        var desc = readTextProperty();
        if (!desc) { return -1; }
        var oldList = desc.getList(RANGE);
        var newList = new ActionList();
        var written = 0;
        for (var i = 0; i < oldList.count; i++) {
            var item = oldList.getObjectValue(i);
            if (item.hasKey(STYLE)) {
                var st = item.getObjectValue(STYLE);
                var cur = 0, units = AM.stringID("pointsUnit");
                if (st.hasKey(SHIFT)) {
                    try { cur = st.getUnitDoubleValue(SHIFT); } catch (e1) { cur = 0; }
                    try { units = st.getUnitDoubleType(SHIFT); } catch (e2) { /* default */ }
                }
                st.putUnitDouble(SHIFT, units, cur + deltaPt);
                item.putObject(STYLE, item.getObjectType(STYLE), st);
                written++;
            }
            newList.putObject(oldList.getObjectType(i), item);
        }
        desc.putList(RANGE, newList);
        writeTextProperty(desc);
        return written;
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " anchor=[" + f.positionX + ", " + f.positionY + "]");
        return b;
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");

        // ==============================================================
        PS_DIAG.section("E1: 'Txt ' via property reference");
        var prop = readTextProperty();
        if (!prop) {
            PS_DIAG.log("property read unavailable; cannot continue.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("property descriptor keys: " + prop.count);
        var dump = [];
        probeObject(prop, "txt", dump, 0);
        PS_DIAG.lines(dump);

        PS_DIAG.section("E1b: first style range, raw keys");
        var rangeKeys = [];
        try {
            var lst = prop.getList(RANGE);
            PS_DIAG.log("textStyleRange count: " + lst.count +
                        ", item type: " + AM.keyName(lst.getObjectType(0)));
            var item0 = lst.getObjectValue(0);
            for (var i = 0; i < item0.count; i++) {
                var k = item0.getKey(i);
                rangeKeys.push(AM.keyName(k));
                PS_DIAG.log("  item0." + AM.keyName(k) + " : " + probeValue(item0, k, false));
            }
            if (item0.hasKey(STYLE)) {
                var s0 = item0.getObjectValue(STYLE);
                PS_DIAG.log("  textStyle keys: " + s0.count);
                for (var j = 0; j < s0.count; j++) {
                    var sk = s0.getKey(j);
                    PS_DIAG.log("    textStyle." + AM.keyName(sk) + " : " + probeValue(s0, sk, false));
                }
            }
        } catch (e0) {
            PS_DIAG.log("range inspection failed: " + e0);
        }

        // ==============================================================
        PS_DIAG.section("E2: null write (descriptor unchanged)");
        PS_DIAG.withUndoGuard("null write", function () {
            measure("before:");
            var d = readTextProperty();
            writeTextProperty(d);
            measure("after :");
            var after = readTextProperty();
            PS_DIAG.log("shift read back: " + shiftOfFirstRange(after));
        });

        // ==============================================================
        PS_DIAG.section("E3: real write, +" + PROBE_SHIFT_PT + " pt");
        PS_DIAG.withUndoGuard("real write", function () {
            measure("before:");
            PS_DIAG.log("shift before: " + shiftOfFirstRange(readTextProperty()));
            var written = rewriteWithShift(PROBE_SHIFT_PT);
            PS_DIAG.log("runs rewritten: " + written);
            var after = readTextProperty();
            PS_DIAG.log("shift after : " + shiftOfFirstRange(after));
            measure("after :");
        });

        PS_DIAG.section("Verdict inputs");
        PS_DIAG.log("E2 reflowed?  compare the two 'after/before' bounds lines above.");
        PS_DIAG.log("E3 stored?    'shift after' should read " + PROBE_SHIFT_PT + " pointsUnit.");
        PS_DIAG.log("E3 moved?     bounds top should drop by ~" + PROBE_SHIFT_PT + " px at 72 ppi.");
        PS_DIAG.log("If E2 reflows without any modification, this write path is lossy.");
        PS_DIAG.log("If E3 stores but never moves, the engine ignores the property on redraw.");
        PS_DIAG.log("Range keys found: " + rangeKeys.join(", "));
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
