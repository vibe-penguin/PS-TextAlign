// PS-TextAlign — tests / diagnostics / 25_palette_no_refresh.jsx
//
// Follow-up to probe 24, whose log showed two things:
//   * app.refresh() inside a modal dialog costs 1.0-9.6 s and grows with every
//     call, which is the "1-2 s delay" the user feels;
//   * a non-modal palette does work in this host (probe 24 stage 4).
//
// So the question this probe answers is the only one left: with the UI on a
// non-modal palette, does the document canvas repaint by itself when the click
// handler returns to Photoshop's own event loop - i.e. can app.refresh() be
// dropped entirely?
//
// Every click is timed and logged. No app.refresh() call anywhere.
//
// PASS evidence: the text visibly moves on the canvas after each click, the
// palette stays open, and the logged click time stays small and flat instead
// of growing.

#targetengine "PS_TA_Probe25"

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

// suspendHistory evaluates its script in the global scope of this engine.
function probe25Run(vertical) {
    var doc = app.activeDocument;
    return PSTextAlign.alignVertical(doc, doc.activeLayer, vertical);
}

// A persistent engine keeps this window between runs; close a leftover one so
// re-running the file does not stack palettes.
if (typeof PS_TA25_WIN !== "undefined" && PS_TA25_WIN) {
    try { PS_TA25_WIN.close(); } catch (eW0) {}
    PS_TA25_WIN = null;
}

(function () {

var clicks = 0;
var win = null;
var status = null;
var answers = [];

function ask(question) {
    var yes = confirm(question + "\n\nOK = YES    Cancel = NO");
    PS_DIAG.log("    answer: " + (yes ? "YES" : "NO"));
    answers.push([question.substring(0, 40), yes]);
    return yes;
}

function apply(vertical) {
    clicks++;
    var t0 = new Date().getTime();
    PS_DIAG.log("click " + clicks + ": vertical=" + vertical);
    try {
        var doc = app.activeDocument;
        doc.suspendHistory("probe25 " + vertical, "probe25Run('" + vertical + "')");
    } catch (e) {
        PS_DIAG.log("  suspendHistory threw: " + e);
        status.text = "error: " + e;
        return;
    }
    // Deliberately no app.refresh(): the click handler returns to Photoshop's
    // event loop right here, and Photoshop is expected to repaint itself.
    var dt = new Date().getTime() - t0;
    PS_DIAG.log("  click took " + dt + " ms (no app.refresh)");
    status.text = "click " + clicks + ": " + vertical + ", " + dt + " ms";
}

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("25-palette-no-refresh");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
    } else {
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("engine: #targetengine \"PS_TA_Probe25\"   app.refresh(): disabled");
        PS_DIAG.log("");

        win = new Window("palette", "probe 25 - palette, no refresh", undefined,
                         { resizeable: false });
        win.orientation = "column";
        win.alignChildren = ["fill", "top"];
        win.margins = 12;
        win.spacing = 6;

        status = win.add("statictext", undefined, "clicks: 0");
        status.alignment = ["center", "top"];

        var row = win.add("group");
        row.orientation = "row";
        row.alignment = ["center", "top"];
        row.spacing = 6;

        var opts = [["Top", "top"], ["Center", "center"], ["Bottom", "bottom"]];
        for (var i = 0; i < opts.length; i++) {
            (function (label, value) {
                var b = row.add("button", undefined, label);
                b.preferredSize = [62, 24];
                b.onClick = function () { apply(value); };
            })(opts[i][0], opts[i][1]);
        }

        var fin = win.add("button", undefined, "Finish");
        fin.preferredSize = [-1, 24];
        fin.onClick = function () {
            PS_DIAG.log("");
            PS_DIAG.log("total clicks: " + clicks);
            ask("Did the text move on the canvas after each click, with this palette kept open?");
            ask("Did the pointer keep flickering while this palette was open?");
            PS_DIAG.section("summary");
            for (var n = 0; n < answers.length; n++) {
                PS_DIAG.log("  " + answers[n][0] + "...: " + (answers[n][1] ? "YES" : "NO"));
            }
            try { win.close(); } catch (eC) {}
            PS_DIAG.close();
        };

        win.onClose = function () {
            PS_DIAG.log("");
            PS_DIAG.log("palette closed by user after " + clicks + " clicks");
            try { PS_DIAG.close(false); } catch (eD) {}
            return true;
        };

        PS_TA25_WIN = win;
        win.show();
        PS_DIAG.log("palette.show() returned; visible=" + win.visible);
        PS_DIAG.log("click Top / Center / Bottom a few times, watch the canvas,");
        PS_DIAG.log("then click Finish.");
    }
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 25 failed: " + e); }
}

})();
