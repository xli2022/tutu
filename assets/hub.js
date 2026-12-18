/* Renders the app cards and the ticker on the tutu home page from
   window.TUTU_APPS. */
(function () {
  "use strict";

  // Card colours, used in turn for apps that don't name their own.
  var PALETTE = ["#ff7a59", "#8fd3ff", "#7fe0b6", "#b9a7ff", "#ffd23f", "#ff9fcb"];

  // App icons, drawn in currentColor. Shown on the card of an app that has
  // no art of its own (see ART).
  var ICONS = {
    candy:
      '<svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">' +
      '<path d="M8 28 L30 50 L8 72 Z M92 28 L70 50 L92 72 Z" opacity=".55"/>' +
      '<circle cx="50" cy="50" r="26"/>' +
      "</svg>",
    scape:
      '<svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">' +
      '<path d="M8 66 C22 50 34 58 48 46 S74 32 92 40 V86 H8 Z" opacity=".35"/>' +
      '<path d="M8 74 C24 62 38 68 52 60 S78 54 92 58 V86 H8 Z" opacity=".6"/>' +
      '<path d="M8 82 C24 76 40 80 56 75 S80 72 92 74 V86 H8 Z"/>' +
      "</svg>",
    check:
      '<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M18 30 l7 7 l12 -13 M18 56 l7 7 l12 -13"/>' +
      '<path d="M50 31 H84 M50 57 H78"/>' +
      "</svg>",
  };

  // Flat card art with black outlines, keyed like ICONS.
  var ART = {
    // Three candies in a row.
    candy:
      '<svg class="art-candy" viewBox="0 0 140 80" aria-hidden="true">' +
      '<g stroke="#111" stroke-width="3">' +
      '<circle cx="30" cy="40" r="22" fill="#fff"/>' +
      '<circle cx="70" cy="40" r="22" fill="#ffd23f"/>' +
      '<circle cx="110" cy="40" r="22" fill="#fff"/>' +
      "</g></svg>",
    // A bar chart of monthly spending.
    scape:
      '<svg class="art-bars" viewBox="0 0 140 90" aria-hidden="true">' +
      '<g stroke="#111" stroke-width="3" stroke-linejoin="round">' +
      '<rect x="10" y="50" width="22" height="36" fill="#fff"/>' +
      '<rect x="42" y="30" width="22" height="56" fill="#ffd23f"/>' +
      '<rect x="74" y="58" width="22" height="28" fill="#fff"/>' +
      '<rect x="106" y="14" width="22" height="72" fill="#b9a7ff"/>' +
      "</g></svg>",
    // A checklist card with two ticked rows.
    check:
      '<svg class="art-list" viewBox="0 0 140 90" aria-hidden="true">' +
      '<rect x="20" y="8" width="100" height="74" rx="10" fill="#fff" stroke="#111" stroke-width="3"/>' +
      '<g fill="none" stroke="#111" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path class="tick" d="M34 28 l5 5 l9 -10"/>' +
      '<path class="tick" d="M34 54 l5 5 l9 -10"/>' +
      '<path d="M58 28 H104 M58 54 H94"/>' +
      "</g></svg>",
  };

  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function card(app, i) {
    var el = document.createElement("article");
    el.className = "card";
    el.style.setProperty("--c", app.color || PALETTE[i % PALETTE.length]);
    el.style.setProperty("--d", i + 3);

    var art = ART[app.icon] ||
      '<span class="art-icon">' + (ICONS[app.icon] || "<b>" + esc(app.name.charAt(0)) + "</b>") + "</span>";
    var tags = (app.tags || []).map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
    var cta = app.cta || "Play";   // games play; tools open

    el.innerHTML =
      '<div class="art"><span class="num" aria-hidden="true">' + pad(i + 1) + "</span>" + art + "</div>" +
      '<div class="body">' +
      "<h3>" + esc(app.name) + "</h3>" +
      '<p class="tl">' + esc(app.tagline) + "</p>" +
      '<p class="blurb">' + esc(app.blurb) + "</p>" +
      '<div class="foot">' +
      '<ul class="tags" aria-label="Tags">' + tags + "</ul>" +
      // One link per card, stretched over the whole card in CSS.
      '<a class="go" href="apps/' + app.slug + '/">' + cta +
      '<span class="sr-only"> ' + esc(app.name) + "</span>" + ARROW + "</a>" +
      "</div></div>";
    return el;
  }

  // The ticker scrolls a row of copies of its list. Enough copies are
  // added to cover the screen twice over, and the row moves by exactly one
  // copy's width per loop, so it never shows a seam.
  function ticker() {
    var root = document.getElementById("ticker");
    if (!root) return;
    var track = root.querySelector(".ticker-track");
    var group = track.querySelector(".ticker-group");
    var toggle = root.querySelector(".ticker-toggle");

    function fill() {
      Array.prototype.forEach.call(track.querySelectorAll("[data-copy]"), function (c) { c.remove(); });
      var w = group.getBoundingClientRect().width;
      if (!w) return;
      var copies = Math.ceil((root.clientWidth + 80) / w) + 1;
      for (var k = 0; k < copies; k++) {
        var c = group.cloneNode(true);
        c.setAttribute("aria-hidden", "true");
        c.removeAttribute("aria-label");
        c.setAttribute("data-copy", "");
        track.appendChild(c);
      }
      track.style.setProperty("--shift", w + "px");
      track.style.setProperty("--dur", Math.round(w / 70) + "s");   // ~70px a second
    }

    fill();
    var t;
    window.addEventListener("resize", function () {
      clearTimeout(t);
      t = setTimeout(fill, 150);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fill);

    if (toggle) {
      toggle.hidden = false;
      var label = toggle.querySelector(".sr-only");
      toggle.addEventListener("click", function () {
        var paused = root.classList.toggle("is-paused");
        toggle.setAttribute("aria-pressed", String(paused));
        label.textContent = paused ? "Play the ticker" : "Pause the ticker";
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    var grid = document.getElementById("app-grid");
    var apps = window.TUTU_APPS || [];
    if (!grid) return;

    var soon = grid.querySelector(".soon");
    apps.forEach(function (app, i) {
      grid.insertBefore(card(app, i), soon);
    });
    var soonNum = document.getElementById("soon-num");
    if (soonNum) soonNum.textContent = pad(apps.length + 1);

    var count = document.getElementById("app-count");
    var countLabel = document.getElementById("app-count-label");
    if (count) count.textContent = apps.length;
    if (countLabel && apps.length === 1) countLabel.innerHTML = "app on<br>the shelf";

    ticker();
  });
})();
