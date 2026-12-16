/* Renders the app grid on the tutu home page from window.TUTU_APPS. */
(function () {
  "use strict";

  var ICONS = {
    candy:
      '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<path d="M8 28 L30 50 L8 72 Z" fill="rgba(255,255,255,.75)"/>' +
      '<path d="M92 28 L70 50 L92 72 Z" fill="rgba(255,255,255,.75)"/>' +
      '<circle cx="50" cy="50" r="26" fill="#fff"/>' +
      '<circle cx="50" cy="50" r="26" fill="url(#hubGloss)"/>' +
      "</svg>",
    // Layered hills of a stacked area chart: a spending landscape.
    scape:
      '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<defs><clipPath id="hubScapeClip"><rect x="8" y="16" width="84" height="70" rx="16"/></clipPath></defs>' +
      '<rect x="8" y="16" width="84" height="70" rx="16" fill="rgba(255,255,255,.22)"/>' +
      '<g clip-path="url(#hubScapeClip)">' +
      '<circle cx="30" cy="37" r="8" fill="#fff"/>' +
      '<path d="M8 66 C22 50 34 58 48 46 S74 32 92 40 V90 H8 Z" fill="rgba(255,255,255,.5)"/>' +
      '<path d="M8 74 C24 62 38 68 52 60 S78 54 92 58 V90 H8 Z" fill="rgba(255,255,255,.75)"/>' +
      '<path d="M8 82 C24 76 40 80 56 75 S80 72 92 74 V90 H8 Z" fill="#fff"/>' +
      '<path d="M8 82 C24 76 40 80 56 75 S80 72 92 74 V90 H8 Z" fill="url(#hubGloss)"/>' +
      "</g></svg>",
    // A checklist card: two ticked rows and one still to do.
    check:
      '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<rect x="16" y="12" width="68" height="78" rx="16" fill="url(#hubGloss)"/>' +
      '<circle cx="34" cy="33" r="7.5" fill="#12a596"/>' +
      '<path d="M30.4 33.2 L33.2 36 L38 30.8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<rect x="47" y="29.5" width="26" height="7" rx="3.5" fill="rgba(18,165,150,.38)"/>' +
      '<circle cx="34" cy="52" r="7.5" fill="#12a596"/>' +
      '<path d="M30.4 52.2 L33.2 55 L38 49.8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<rect x="47" y="48.5" width="20" height="7" rx="3.5" fill="rgba(18,165,150,.38)"/>' +
      '<circle cx="34" cy="71" r="6.2" fill="none" stroke="#12a596" stroke-width="3"/>' +
      '<rect x="47" y="67.5" width="24" height="7" rx="3.5" fill="#12a596"/>' +
      "</svg>",
  };

  var ARROW =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function card(app, i) {
    var el = document.createElement("article");
    el.className = "app-card";
    el.style.setProperty("--a1", app.accent[0]);
    el.style.setProperty("--a2", app.accent[1]);
    el.style.setProperty("--i", i);

    var href = "apps/" + app.slug + "/";
    var cta = app.cta || "Play";   // games play; tools open
    var tags = app.tags
      .map(function (t) {
        return '<li class="tag">' + t + "</li>";
      })
      .join("");

    // One link per card: the CTA, stretched over the whole card in CSS.
    el.innerHTML =
      '<div class="app-thumb">' +
      '<span class="app-thumb-icon">' + (ICONS[app.icon] || "") + "</span>" +
      "</div>" +
      '<div class="app-body">' +
      '<h3 class="app-name">' + app.name + "</h3>" +
      '<p class="app-tagline">' + app.tagline + "</p>" +
      '<p class="app-blurb">' + app.blurb + "</p>" +
      '<ul class="tags">' + tags + "</ul>" +
      '<a class="app-cta" href="' + href + '">' +
      '<span class="app-cta-face">' + cta +
      '<span class="sr-only"> ' + app.name + "</span>" +
      '<span class="app-cta-arrow">' + ARROW + "</span></span></a>" +
      "</div>";
    return el;
  }

  // Cards: a soft spotlight and glowing rim that follow the pointer.
  function spotlight(el) {
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px");
      el.style.setProperty("--my", e.clientY - r.top + "px");
    });
  }

  // Hero: the floating candies drift against the pointer, by their --depth.
  function parallax(hero) {
    var frame = 0;
    var x = 0;
    var y = 0;
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      x = (e.clientX / window.innerWidth) * 2 - 1;
      y = (e.clientY / window.innerHeight) * 2 - 1;
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        hero.style.setProperty("--px", x.toFixed(3));
        hero.style.setProperty("--py", y.toFixed(3));
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var grid = document.getElementById("app-grid");
    var apps = window.TUTU_APPS || [];
    if (!grid) return;

    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    apps.forEach(function (app, i) {
      var el = card(app, i);
      grid.appendChild(el);
      spotlight(el);
    });

    var count = document.getElementById("app-count");
    if (count) {
      count.textContent = apps.length === 1 ? "1 app" : apps.length + " apps";
    }

    var hero = document.getElementById("hero");
    if (hero && !still) parallax(hero);

    // The wordmark's letters drop in once; after that, hovering makes them
    // hop. Without this, leaving the hover would replay the drop-in.
    var logo = document.querySelector(".logo");
    var last = document.querySelector(".logo-letters span:last-child");
    if (logo && last) {
      last.addEventListener("animationend", function landed() {
        logo.classList.add("landed");
        last.removeEventListener("animationend", landed);
      });
    }
  });
})();
