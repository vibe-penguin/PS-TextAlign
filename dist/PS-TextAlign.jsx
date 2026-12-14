// PS-TextAlign — dist / PS-TextAlign.jsx
//
// Full distribution: core library + ScriptUI panel.
// Run directly in Photoshop: File > Scripts > Browse, or drag onto the
// Photoshop icon. Requires at least one paragraph text layer to be selected.
//
// The ScriptUI panel is intentionally minimal for the initial release:
// nine buttons arranged in a 3x3 grid (top/center/bottom × left/center/right),
// plus a "Vertical only" and "Horizontal only" pair.

#include "../src/core/ActionManager.jsxinc"
#include "../src/core/Geometry.jsxinc"
#include "../src/core/Style.jsxinc"
#include "../src/core/Align.jsxinc"
#include "../src/PSTextAlign.jsxinc"

(function () {
    // ------------------------------------------------------------------
    // Guard: needs an open document with at least one selected text layer
    // ------------------------------------------------------------------
    function getTargetLayers() {
        var doc;
        try { doc = app.activeDocument; } catch (e) { return null; }
        var layers = [];
        try {
            var sel = doc.activeLayer;
            if (sel && sel.kind === LayerKind.TEXT &&
                sel.textItem.kind === TextType.PARAGRAPHTEXT) {
                layers.push(sel);
            }
        } catch (e2) { /* no layer */ }
        return { doc: doc, layers: layers };
    }

    // ------------------------------------------------------------------
    // Apply and report
    // ------------------------------------------------------------------
    function apply(horizontal, vertical) {
        var t = getTargetLayers();
        if (!t || !t.layers.length) {
            alert("Select at least one paragraph text layer first.");
            return;
        }
        var results = PSTextAlign.alignBatch(
            t.doc, t.layers, horizontal, vertical, { ownHistory: true }
        );
        var warnings = [];
        var errors   = [];
        for (var i = 0; i < results.length; i++) {
            var r = results[i];
            if (!r.success && r.error) { errors.push("Layer " + r.layerId + ": " + r.error); }
            for (var w = 0; w < r.warnings.length; w++) {
                var wt = r.warnings[w];
                var already = false;
                for (var k = 0; k < warnings.length; k++) { if (warnings[k] === wt) { already = true; break; } }
                if (!already) { warnings.push(wt); }
            }
        }
        if (errors.length) { alert("Errors:\n" + errors.join("\n")); }
        if (warnings.length) { alert("Note:\n" + warnings.join("\n")); }
    }

    // ------------------------------------------------------------------
    // ScriptUI
    // ------------------------------------------------------------------
    var dlg = new Window("palette", "PS-TextAlign", undefined, { resizeable: false });
    dlg.orientation = "column";
    dlg.alignChildren = ["fill", "fill"];
    dlg.margins = 10;
    dlg.spacing = 6;

    // 3×3 grid of combined alignment buttons
    var COMBOS = [
        ["top-left",    "left",   "top"],
        ["top-center",  "center", "top"],
        ["top-right",   "right",  "top"],
        ["mid-left",    "left",   "center"],
        ["mid-center",  "center", "center"],
        ["mid-right",   "right",  "center"],
        ["btm-left",    "left",   "bottom"],
        ["btm-center",  "center", "bottom"],
        ["btm-right",   "right",  "bottom"]
    ];

    var LABELS = {
        "top-left":   "↖", "top-center":  "↑", "top-right":   "↗",
        "mid-left":   "←", "mid-center":  "·", "mid-right":   "→",
        "btm-left":   "↙", "btm-center":  "↓", "btm-right":   "↘"
    };

    var grid = dlg.add("group");
    grid.orientation = "row";
    grid.alignChildren = ["fill", "fill"];
    grid.spacing = 4;

    var cols = [grid.add("group"), grid.add("group"), grid.add("group")];
    for (var c = 0; c < 3; c++) {
        cols[c].orientation = "column";
        cols[c].spacing = 4;
    }

    for (var bi = 0; bi < COMBOS.length; bi++) {
        var combo = COMBOS[bi];
        var btn = cols[bi % 3].add("button", undefined, LABELS[combo[0]]);
        btn.preferredSize = [44, 36];
        (function (h, v) {
            btn.onClick = function () { apply(h, v); };
        })(combo[1], combo[2]);
    }

    // Separator
    dlg.add("panel").preferredSize = [-1, 1];

    // Single-axis row
    var row = dlg.add("group");
    row.orientation = "row";
    row.alignChildren = ["fill", "center"];
    row.spacing = 4;

    var H_OPTIONS = [
        ["L", "left"], ["C", "center"], ["R", "right"], ["J", "justify"]
    ];
    var V_OPTIONS = [
        ["T", "top"], ["M", "center"], ["B", "bottom"]
    ];

    var hGroup = row.add("group");
    hGroup.orientation = "row";
    hGroup.spacing = 2;
    hGroup.add("statictext", undefined, "H:");
    for (var hi = 0; hi < H_OPTIONS.length; hi++) {
        (function (label, val) {
            var b = hGroup.add("button", undefined, label);
            b.preferredSize = [30, 24];
            b.onClick = function () { apply(val, null); };
        })(H_OPTIONS[hi][0], H_OPTIONS[hi][1]);
    }

    var vGroup = row.add("group");
    vGroup.orientation = "row";
    vGroup.spacing = 2;
    vGroup.add("statictext", undefined, "V:");
    for (var vi = 0; vi < V_OPTIONS.length; vi++) {
        (function (label, val) {
            var b = vGroup.add("button", undefined, label);
            b.preferredSize = [30, 24];
            b.onClick = function () { apply(null, val); };
        })(V_OPTIONS[vi][0], V_OPTIONS[vi][1]);
    }

    dlg.show();
})();
