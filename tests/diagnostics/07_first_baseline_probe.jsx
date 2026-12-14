// PS-TextAlign — tests / diagnostics / 07_first_baseline_probe.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 06 killed the "rewrite the whole text object" path: a verbatim write re-lays
// out the text, so nothing built on it can be non-destructive.
//
// The descriptor dump from 05 did surface a better lever, inside textShape:
//
//   textShape[0].bounds                 top 0 / left 0 / bottom 649 / right 770
//   textShape[0].firstBaselineMinimum   string "0"
//   textShape[0].frameBaselineAlignment enum alignByAscent
//
// firstBaselineMinimum is the minimum distance from the frame top to the first
// baseline — a frame-level layout property. Raising it pushes the whole block
// down without touching a single character style. If it can be written, it is a
// cleaner mechanism than baseline shift and it is exactly the vertical lever
// this project needs.
//
// Experiments:
//   F1  partial write: send a descriptor containing ONLY textShape, changed.
//       If PS merges partial objects, this avoids re-composing the whole text.
//   F2  full-object write with only firstBaselineMinimum changed.
//   F3  sweep: 0 / 50 / 100 / 188, to learn the mapping from value to movement.
//   F4  frameBaselineAlignment enum, as a fallback lever.
//
// Every step records bounds, anchor, frame size and the style values that must
// not change.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("07-first-baseline");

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

    var SHAPE = AM.stringID("textShape");
    var FBM   = AM.stringID("firstBaselineMinimum");
    var FBA   = AM.stringID("frameBaselineAlignment");
    var RANGE = AM.stringID("textStyleRange");
    var STYLE = AM.stringID("textStyle");

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");

        // --------------------------------------------------------------
        // Reading
        // --------------------------------------------------------------
        function readTxt() {
            try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
            catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
        }

        function shapeItem() {
            var txt = readTxt();
            if (!txt || !txt.hasKey(SHAPE)) { return null; }
            var list = txt.getList(SHAPE);
            if (!list || list.count === 0) { return null; }
            return { txt: txt, list: list, item: list.getObjectValue(0) };
        }

        function readString(obj, key) {
            if (!obj || !obj.hasKey(key)) { return null; }
            try { return obj.getString(key); } catch (e1) { /* next */ }
            try { return String(obj.getInteger(key)); } catch (e2) { return null; }
        }

        // Style fingerprint: the values that must survive a write.
        function styleFingerprint(txt) {
            var parts = [];
            try {
                var list = txt.getList(RANGE);
                parts.push("runs=" + list.count);
                for (var i = 0; i < list.count; i++) {
                    var st = list.getObjectValue(i).getObjectValue(STYLE);
                    parts.push("[" + i + "] size=" + readString(st, AM.stringID("size")) +
                               " font=" + readString(st, AM.stringID("fontName")) +
                               " track=" + readString(st, AM.stringID("tracking")) +
                               " shift=" + readString(st, AM.stringID("baselineShift")));
                }
            } catch (e) {
                parts.push("<fingerprint failed: " + e + ">");
            }
            return parts.join(" ");
        }

        function measure(label) {
            var f = PS_DIAG.textFrame(layer);
            var b = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                        " frame=" + f.width + "x" + f.height +
                        " anchor=[" + f.positionX + ", " + f.positionY + "]");
            return b;
        }

        // --------------------------------------------------------------
        // Writing
        // --------------------------------------------------------------
        function setLayerTextObject(obj, key, cls) {
            var ref = new ActionReference();
            ref.putEnumerated(LYR, ORDN, TRGT);
            var d = new ActionDescriptor();
            d.putReference(NULLR, ref);
            d.putObject(key, cls, obj);
            executeAction(SETD, d, DialogModes.NO);
        }

        // Rebuild the shape list with a new firstBaselineMinimum.
        function withFirstBaseline(txt, value) {
            var list = txt.getList(SHAPE);
            var newList = new ActionList();
            for (var i = 0; i < list.count; i++) {
                var item = list.getObjectValue(i);
                item.putString(FBM, String(value));
                newList.putObject(list.getObjectType(i), item);
            }
            txt.putList(SHAPE, newList);
            return txt;
        }

        function withFrameBaselineAlign(txt, enumValue) {
            var list = txt.getList(SHAPE);
            var newList = new ActionList();
            for (var i = 0; i < list.count; i++) {
                var item = list.getObjectValue(i);
                item.putEnumerated(FBA, FBA, enumValue);
                newList.putObject(list.getObjectType(i), item);
            }
            txt.putList(SHAPE, newList);
            return txt;
        }

        // --------------------------------------------------------------
        // F0: read the current shape
        // --------------------------------------------------------------
        PS_DIAG.section("F0: current textShape");
        var s0 = shapeItem();
        if (!s0) {
            PS_DIAG.log("no textShape on this layer; cannot continue.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("chars: " + (function () {
            try { return AM.keyName(s0.item.getEnumerationValue(AM.stringID("char"))); }
            catch (e) { return "<unreadable>"; }
        })() + "  orientation: " + (function () {
            try { return AM.keyName(s0.item.getEnumerationValue(AM.stringID("orientation"))); }
            catch (e) { return "<unreadable>"; }
        })());
        PS_DIAG.log("firstBaselineMinimum: " + readString(s0.item, FBM));
        PS_DIAG.log("frameBaselineAlignment: " + (function () {
            try { return AM.keyName(s0.item.getEnumerationValue(FBA)); } catch (e) { return "<unreadable>"; }
        })());
        try {
            var boundsDesc = s0.item.getObjectValue(AM.stringID("bounds"));
            PS_DIAG.log("bounds: top=" + readString(boundsDesc, AM.stringID("top")) +
                        " left=" + readString(boundsDesc, AM.stringID("left")) +
                        " bottom=" + readString(boundsDesc, AM.stringID("bottom")) +
                        " right=" + readString(boundsDesc, AM.stringID("right")));
        } catch (e0) {
            PS_DIAG.log("bounds unreadable: " + e0);
        }
        PS_DIAG.log("style fingerprint: " + styleFingerprint(readTxt()));

        // --------------------------------------------------------------
        // F1: partial write — textShape only
        // --------------------------------------------------------------
        PS_DIAG.section("F1: partial write (textShape only)");
        PS_DIAG.withUndoGuard("F1", function () {
            var before = measure("  before:");
            var txt = readTxt();
            withFirstBaseline(txt, 100);

            var partial = new ActionDescriptor();
            partial.putList(SHAPE, txt.getList(SHAPE));
            var err = null;
            try {
                setLayerTextObject(partial, T_KEY, TXLR);
            } catch (e) {
                err = e;
                try { setLayerTextObject(partial, T_KEY, TXT); } catch (e2) { err = e2; }
            }
            PS_DIAG.log("  partial write: " + (err ? ("ERROR " + err) : "accepted"));
            var after = measure("  after :");
            PS_DIAG.log("  vertical movement: " + (after && before ? (after[1] - before[1]).toFixed(3) : "?") + " px");
            var s = shapeItem();
            PS_DIAG.log("  firstBaselineMinimum read back: " + (s ? readString(s.item, FBM) : "?"));
            PS_DIAG.log("  style fingerprint: " + styleFingerprint(readTxt()));
        });

        // --------------------------------------------------------------
        // F2/F3: full-object write, sweep
        // --------------------------------------------------------------
        PS_DIAG.section("F2/F3: full-object write, firstBaselineMinimum sweep");
        var sweep = [0, 50, 100, 188];
        for (var i = 0; i < sweep.length; i++) {
            (function (value) {
                PS_DIAG.withUndoGuard("F3 value " + value, function () {
                    var before = measure("  value " + value + " before:");
                    var txt = withFirstBaseline(readTxt(), value);
                    var err = null;
                    try { setLayerTextObject(txt, T_KEY, TXLR); } catch (e) { err = e; }
                    if (err) { PS_DIAG.log("  write failed: " + err); return; }
                    var after = measure("  value " + value + " after :");
                    var s = shapeItem();
                    PS_DIAG.log("  read back: " + (s ? readString(s.item, FBM) : "?") +
                                "  movement: " + (after && before ? (after[1] - before[1]).toFixed(3) : "?") + " px");
                    PS_DIAG.log("  style fingerprint: " + styleFingerprint(readTxt()));
                });
            })(sweep[i]);
        }

        // --------------------------------------------------------------
        // F4: frameBaselineAlignment enum
        // --------------------------------------------------------------
        PS_DIAG.section("F4: frameBaselineAlignment");
        var enums = ["alignByLeading", "alignByCapHeight", "alignByEmBox", "alignByXHeight"];
        var FBA_ID = AM.stringID("frameBaselineAlignment");
        for (var j = 0; j < enums.length; j++) {
            (function (name) {
                PS_DIAG.withUndoGuard("F4 " + name, function () {
                    var before = measure("  " + name + " before:");
                    var txt = readTxt();
                    var err = null;
                    try {
                        var v = AM.stringID(name);
                        if (!v) { throw new Error("unknown enum " + name); }
                        withFrameBaselineAlign(txt, v);
                        setLayerTextObject(txt, T_KEY, TXLR);
                    } catch (e) { err = e; }
                    if (err) { PS_DIAG.log("  " + name + ": " + err); return; }
                    var after = measure("  " + name + " after :");
                    PS_DIAG.log("  " + name + " movement: " +
                                (after && before ? (after[1] - before[1]).toFixed(3) : "?") + " px");
                });
            })(enums[j]);
        }

        PS_DIAG.section("Reading these results");
        PS_DIAG.log("F1 accepted + F3 movement tracks the value => firstBaselineMinimum is");
        PS_DIAG.log("the vertical lever: frame-level, style-preserving, save-persistent.");
        PS_DIAG.log("Style fingerprint identical before/after is the non-destructive check.");
        PS_DIAG.log("If the fingerprint changes, the write is destructive and is disqualified.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
