// PS-TextAlign — tests / diagnostics / 23_palette_live_probe.jsx
//
// Validates the shipped live-preview architecture without the full UI:
//   palette window (non-modal) + persistent engine + suspendHistory per click
//   + app.refresh().
//
// Run with one paragraph text layer selected. Click Top / Center / Bottom
// repeatedly and watch the Photoshop canvas while the palette stays open.
// Every click is logged. "Finish" closes the palette and shows the log path.
//
// PASS evidence: the text visibly moves on the canvas on each click, without
// closing the palette or re-running the script.

#targetengine "PS_TA_Probe23"

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

// Global worker for suspendHistory (its string is evaluated in this scope).
function probe23Run(vertical) {
    var doc = app.activeDocument;
    var layer = doc.activeLayer;
    var r = PSTextAlign.alignVertical(doc, layer, vertical);
    PS_DIAG.log("  core: success=" + r.success + " changed=" + r.changed +
                " shiftPt=" + r.shiftPt + (r.error ? " error=" + r.error : ""));
}

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("23-palette-live-probe");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("photoshop: " + app.version + "   engine: " + $.version);
    PS_DIAG.log("engine: #targetengine \"PS_TA_Probe23\"");
    PS_DIAG.log("");

    var clicks = 0;

    function apply(vertical) {
        clicks++;
        PS_DIAG.log("click " + clicks + ": vertical=" + vertical);
        var doc2 = app.activeDocument;
        try {
            doc2.suspendHistory("probe23 " + vertical, "probe23Run('" + vertical + "')");
        } catch (e) {
            PS_DIAG.log("  suspendHistory threw: " + e);
            return;
        }
        try { app.refresh(); PS_DIAG.log("  app.refresh() ok"); }
        catch (e2) { PS_DIAG.log("  app.refresh() threw: " + e2); }
        status.text = "clicks: " + clicks + " · last: " + vertical;
    }

    var win = null;
    try {
        win = new Window("palette", "probe 23 — palette live test", undefined, { resizeable: false });
        PS_DIAG.log("palette object created");
    } catch (eW) {
        PS_DIAG.log("!!! new Window(\"palette\") threw: " + eW);
        PS_DIAG.close();
        return;
    }
    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.margins = 12;
    win.spacing = 6;

    var status = win.add("statictext", undefined, "clicks: 0 · last: none");
    status.alignment = ["center", "top"];

    var row = win.add("group");
    row.orientation = "row";
    row.alignment = ["center", "top"];
    row.spacing = 6;

    var opts = [["Top", "top"], ["Center", "center"], ["Bottom", "bottom"]];
    for (var i = 0; i < opts.length; i++) {
        (function (label, val) {
            var b = row.add("button", undefined, label);
            b.preferredSize = [64, 26];
            b.onClick = function () { apply(val); };
        })(opts[i][0], opts[i][1]);
    }

    var fin = win.add("button", undefined, "Finish");
    fin.preferredSize = [-1, 26];
    fin.onClick = function () {
        PS_DIAG.log("");
        PS_DIAG.log("total clicks: " + clicks);
        PS_DIAG.close();
        win.close();
    };

    win.onClose = function () {
        PS_DIAG.log("");
        PS_DIAG.log("palette closed by user after " + clicks + " clicks");
        PS_DIAG.close();
        return true;
    };

    PS_TA_PROBE23_WIN = win;
    try {
        win.show();
        PS_DIAG.log("palette.show() returned; visible=" + win.visible);
    } catch (eS) {
        PS_DIAG.log("!!! palette.show() threw: " + eS);
        PS_DIAG.close();
    }
})();
