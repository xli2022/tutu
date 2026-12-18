/* Renders the app tiles on the tutu home page from window.TUTU_APPS. */
(function () {
  "use strict";

  // App icons, drawn in currentColor. Shown on the tile of an app that has
  // no preview of its own (see PREVIEWS).
  var ICONS = {
    candy:
      '<svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">' +
      '<path d="M8 28 L30 50 L8 72 Z M92 28 L70 50 L92 72 Z" opacity=".55"/>' +
      '<circle cx="50" cy="50" r="26"/>' +
      "</svg>",
    // Layered hills of a stacked area chart: a spending landscape.
    scape:
      '<svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">' +
      '<circle cx="30" cy="34" r="8"/>' +
      '<path d="M8 66 C22 50 34 58 48 46 S74 32 92 40 V86 H8 Z" opacity=".35"/>' +
      '<path d="M8 74 C24 62 38 68 52 60 S78 54 92 58 V86 H8 Z" opacity=".6"/>' +
      '<path d="M8 82 C24 76 40 80 56 75 S80 72 92 74 V86 H8 Z"/>' +
      "</svg>",
    // A checklist: two ticked rows and one still to do.
    check:
      '<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M18 30 l7 7 l12 -13 M18 56 l7 7 l12 -13"/>' +
      '<circle cx="26" cy="80" r="7"/>' +
      '<path d="M50 31 H84 M50 57 H78 M50 80 H82"/>' +
      "</svg>",
  };

  // A small, illustrative picture of each app, keyed like ICONS.
  var PREVIEWS = {
    // A pile of candies (the back layer dimmed) over a seven-slot tray.
    candy: function () {
      var c = { pink: "#ff6b9a", amber: "#fbbf24", green: "#4ade80", blue: "#60a5fa", violet: "#a78bfa" };
      function candy(x, y, fill, r) {
        r = r || 20;
        return (
          '<g class="lift"><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/>' +
          '<circle cx="' + (x - r * 0.35) + '" cy="' + (y - r * 0.35) + '" r="' + r * 0.24 + '" fill="#fff" opacity=".55"/></g>'
        );
      }
      var slots = "";
      [c.pink, c.pink, c.blue, null, null, null, null].forEach(function (fill, i) {
        var x = 58 + i * 30;
        slots += fill
          ? '<circle cx="' + x + '" cy="214" r="11" fill="' + fill + '"/>'
          : '<circle cx="' + x + '" cy="214" r="11" fill="none" stroke="rgba(255,255,255,.14)"/>';
      });
      return (
        '<svg class="pv-svg pv-candy" viewBox="0 0 300 250" aria-hidden="true">' +
        '<g opacity=".4">' +
        candy(90, 62, c.blue) + candy(140, 62, c.amber) + candy(190, 62, c.pink) + candy(240, 62, c.violet) +
        candy(90, 112, c.green) + candy(240, 112, c.blue) +
        "</g>" +
        "<g>" +
        candy(115, 87, c.pink) + candy(165, 87, c.green) + candy(215, 87, c.amber) +
        candy(140, 134, c.violet) + candy(190, 134, c.pink) +
        "</g>" +
        '<rect x="38" y="194" width="224" height="40" rx="12" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.1)"/>' +
        slots +
        "</svg>"
      );
    },

    // A stacked area chart with one point picked out.
    scape: function (app) {
      var id = "pv-" + app.slug;
      var layers = [
        ["#c084fc", "M0 150 C40 120 70 160 110 110 S180 90 220 70 S270 90 300 60 V300 H0 Z"],
        ["#818cf8", "M0 200 C40 180 80 210 120 170 S190 160 230 140 S280 150 300 130 V300 H0 Z"],
        ["#38bdf8", "M0 250 C50 236 90 250 130 226 S200 222 240 206 S285 212 300 200 V300 H0 Z"],
      ];
      var defs = "";
      var paths = "";
      layers.forEach(function (l, i) {
        defs +=
          '<linearGradient id="' + id + i + '" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="' + l[0] + '" stop-opacity=".9"/>' +
          '<stop offset="1" stop-color="' + l[0] + '" stop-opacity=".15"/></linearGradient>';
        paths += '<path class="layer" d="' + l[1] + '" fill="url(#' + id + i + ')"/>';
      });
      return (
        '<div class="pv-chart">' +
        '<svg class="pv-svg" viewBox="0 0 300 300" preserveAspectRatio="none" aria-hidden="true">' +
        "<defs>" + defs + "</defs>" +
        '<g stroke="rgba(255,255,255,.06)" vector-effect="non-scaling-stroke"><path d="M0 75H300M0 150H300M0 225H300" vector-effect="non-scaling-stroke"/></g>' +
        paths +
        '<line x1="220" y1="70" x2="220" y2="300" stroke="rgba(255,255,255,.4)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>' +
        "</svg>" +
        '<span class="pv-dot" style="left:73.3%;top:23.3%"></span>' +
        '<span class="pv-tip" style="left:73.3%;top:23.3%">Groceries · up 12%</span>' +
        "</div>"
      );
    },

    // A couple of tasks, one done.
    check: function () {
      return (
        '<div class="pv-tasks">' +
        '<div class="task todo"><i></i><span>Call mum</span><em class="hot">Fri 5pm · !!</em></div>' +
        '<div class="task done"><i></i><span>Water the plants</span><em>Today</em></div>' +
        "</div>"
      );
    },
  };

  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  // First app: a wide tile. Second: a tall one. The rest: one cell each.
  function shapeOf(i) {
    return i === 0 ? "wide" : i === 1 ? "tall" : "std";
  }

  function tile(app, i) {
    var shape = shapeOf(i);
    var el = document.createElement("article");
    el.className = "tile tile-app tile-" + shape;
    el.style.setProperty("--c", app.accent[0]);
    el.style.setProperty("--d", i + 4);
    if (shape === "tall") { el.style.setProperty("--gx", "50%"); el.style.setProperty("--gy", "100%"); }
    if (shape === "std") { el.style.setProperty("--gx", "100%"); el.style.setProperty("--gy", "100%"); }

    var href = "apps/" + app.slug + "/";
    var cta = app.cta || "Play";   // games play; tools open
    var title = /[.!?]$/.test(app.tagline) ? app.tagline : app.tagline + ".";
    var preview = PREVIEWS[app.icon]
      ? PREVIEWS[app.icon](app)
      : '<div class="pv-icon" style="color:' + app.accent[0] + '">' + (ICONS[app.icon] || "") + "</div>";

    var text =
      '<p class="label"><b>' + app.name + "</b><span>" + app.tags.join(" · ") + "</span></p>" +
      "<h3>" + title + "</h3>" +
      '<p class="blurb">' + app.blurb + "</p>";
    // One link per tile: the CTA, stretched over the whole tile in CSS.
    var link =
      '<a class="tile-cta" href="' + href + '">' + cta +
      '<span class="sr-only"> ' + app.name + "</span>" + ARROW + "</a>";

    el.innerHTML =
      shape === "wide"
        ? '<div class="text">' + text + link + '</div><div class="preview">' + preview + "</div>"
        : text + '<div class="preview">' + preview + "</div>" + link;
    return el;
  }

  // A soft spotlight and lit rim that follow the pointer across a tile.
  function spotlight(el) {
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px");
      el.style.setProperty("--my", e.clientY - r.top + "px");
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var grid = document.getElementById("app-grid");
    var apps = window.TUTU_APPS || [];
    if (!grid) return;

    var perks = grid.querySelector(".tile-perks");
    apps.forEach(function (app, i) {
      grid.insertBefore(tile(app, i), perks);
    });
    if (perks) {
      perks.style.setProperty("--d", apps.length + 4);
      // Cells taken before the perks tile: the wide tile spans two columns,
      // the tall one two rows (one row on two columns). The perks tile then
      // stretches over whatever is left of the last row.
      var n = apps.length;
      var used3 = n === 0 ? 0 : n === 1 ? 2 : n + 2;
      var used2 = n === 0 ? 0 : n + 1;
      perks.style.setProperty("--span3", 3 - (used3 % 3));
      perks.style.setProperty("--span2", 2 - (used2 % 2));
    }
    Array.prototype.forEach.call(grid.querySelectorAll(".tile"), spotlight);

    var count = document.getElementById("app-count");
    if (count) {
      count.textContent = apps.length === 1 ? "1 app" : apps.length + " apps";
    }
  });
})();
