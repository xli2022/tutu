/* ── Tututodo · ui ───────────────────────────────────────────────────────
   Small DOM kit shared by every view: an element builder, line icons,
   popovers and menus, the toast, a confirm dialog and pointer dragging. */
(function (kit) {
  "use strict";

  /* ── Elements ─────────────────────────────────────────────────────── */

  var PROPS = { value: 1, checked: 1, disabled: 1, selected: 1, indeterminate: 1 };

  // h("button.btn.btn-pink", { type: "button", onclick: fn }, "Label", child...)
  function h(tag, props) {
    var bits = tag.split(".");
    var n = document.createElement(bits[0] || "div");
    if (bits.length > 1) n.className = bits.slice(1).join(" ");
    if (props) {
      for (var k in props) {
        var v = props[k];
        if (v == null || v === false) continue;
        if (k === "text") n.textContent = v;
        else if (k === "html") n.innerHTML = v;
        else if (k === "class") n.className += (n.className ? " " : "") + v;
        else if (k === "style" && typeof v === "object") {
          for (var s in v) n.style.setProperty(s, v[s]);
        } else if (k === "dataset") {
          for (var d in v) if (v[d] != null) n.dataset[d] = v[d];
        } else if (k.slice(0, 2) === "on" && typeof v === "function") n.addEventListener(k.slice(2), v);
        else if (PROPS[k]) n[k] = v;
        else n.setAttribute(k, v === true ? "" : v);
      }
    }
    for (var i = 2; i < arguments.length; i++) add(n, arguments[i]);
    return n;
  }

  function add(n, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(n, x); });
    else n.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }

  function clear(n) {
    while (n.firstChild) n.removeChild(n.firstChild);
    return n;
  }

  function $(id) { return document.getElementById(id); }

  /* ── Icons: 24px line drawings in the text colour ────────────────── */
  var ICONS = {
    tasks: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M8 12.2l2.8 2.8 5.4-5.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    matrix: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    focus: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5"/>',
    habits: '<path d="M12 21v-8"/><path d="M12 13c0-4 2.5-7 7.5-7 0 4.5-3 7-7.5 7z"/><path d="M12 15.5c0-3.5-2-6-6.5-6 0 3.8 2.6 6 6.5 6z"/>',
    board: '<rect x="3.5" y="4" width="4.6" height="16" rx="1.6"/><rect x="9.7" y="4" width="4.6" height="10" rx="1.6"/><rect x="15.9" y="4" width="4.6" height="13" rx="1.6"/>',
    battery: '<rect x="3" y="7.5" width="15.5" height="9" rx="2.5"/><path d="M21.5 10.8v2.4"/><rect class="f" x="5.6" y="10" width="3.4" height="4" rx="1"/>',
    bolt: '<path d="M13 3L5.5 13.5H11L10 21l8-11h-5.5z"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle class="f" cx="8.6" cy="8.6" r="1.5"/><circle class="f" cx="15.4" cy="8.6" r="1.5"/><circle class="f" cx="12" cy="12" r="1.5"/><circle class="f" cx="8.6" cy="15.4" r="1.5"/><circle class="f" cx="15.4" cy="15.4" r="1.5"/>',
    hourglass: '<path d="M6.5 3.5h11M6.5 20.5h11M8 3.5v3.2c0 2.4 4 3.6 4 5.3s-4 2.9-4 5.3v3.2M16 3.5v3.2c0 2.4-4 3.6-4 5.3s4 2.9 4 5.3v3.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    week: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 15h8"/>',
    inbox: '<path d="M3.5 13.5l2.6-7.2A2 2 0 0 1 8 5h8a2 2 0 0 1 1.9 1.3l2.6 7.2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5"/>',
    all: '<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12.5L12 17l8.5-4.5"/><path d="M3.5 16.5L12 21l8.5-4.5"/>',
    hash: '<path d="M9.5 3.5l-2 17M16.5 3.5l-2 17M4 9h17M3 15h17"/>',
    done: '<circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.3l2.6 2.6 5-5.2"/>',
    trash: '<path d="M4 6.5h16M9.5 6.5v-2h5v2M6 6.5l1 13a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4l1-13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    more: '<circle class="f" cx="5.5" cy="12" r="1.6"/><circle class="f" cx="12" cy="12" r="1.6"/><circle class="f" cx="18.5" cy="12" r="1.6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5"/>',
    flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2.5 4 2.5 4h-11"/>',
    repeat: '<path d="M17 2.5l3 3-3 3"/><path d="M4 11.5v-1a5 5 0 0 1 5-5h11"/><path d="M7 21.5l-3-3 3-3"/><path d="M20 12.5v1a5 5 0 0 1-5 5H4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    list: '<path d="M9 6.5h11.5M9 12h11.5M9 17.5h11.5"/><circle class="f" cx="4.5" cy="6.5" r="1.4"/><circle class="f" cx="4.5" cy="12" r="1.4"/><circle class="f" cx="4.5" cy="17.5" r="1.4"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    down: '<path d="M6 9.5l6 6 6-6"/>',
    play: '<path class="f" d="M8 5.2v13.6L18.6 12z"/>',
    pause: '<rect class="f" x="6.5" y="5" width="4" height="14" rx="1.2"/><rect class="f" x="13.5" y="5" width="4" height="14" rx="1.2"/>',
    stop: '<rect class="f" x="6" y="6" width="12" height="12" rx="2.5"/>',
    skip: '<path class="f" d="M5.5 5.5v13L15 12z"/><path d="M18.5 5.5v13"/>',
    note: '<path d="M5.5 3.5h9l4 4v13h-13z"/><path d="M14.5 3.5v4h4M8.5 12h7M8.5 16h5"/>',
    checklist: '<path d="M11 6.5h9.5M11 12h9.5M11 17.5h9.5"/><path d="M3.5 6.5l1.6 1.6 2.6-3M3.5 17.5l1.6 1.6 2.6-3"/><path d="M4 12h3"/>',
    tag: '<path d="M3.5 12V4.5a1 1 0 0 1 1-1H12l8.5 8.5-8.5 8.5z"/><circle class="f" cx="8" cy="8" r="1.5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    sliders: '<path d="M4 7h9M18 7h2M4 17h3M12 17h8"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/>',
    undo: '<path d="M9 14.5l-5-5 5-5"/><path d="M4 9.5h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    sort: '<path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V5A1.5 1.5 0 0 0 14 3.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5"/>',
    restore: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4v5h5"/>',
    arrow: '<path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M4.5 19.5h15"/>',
    upload: '<path d="M12 15.5v-11M7.5 9L12 4.5 16.5 9M4.5 19.5h15"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M17.5 10h.5M7 14h10"/>',
    edit: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4"/>',
    panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M14.5 4.5v15"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };

  function icon(name, cls) {
    var s = document.createElement("span");
    s.className = "ico" + (cls ? " " + cls : "");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + (ICONS[name] || "") + "</svg>";
    return s;
  }

  /* ── Popovers ─────────────────────────────────────────────────────── */
  // One at a time. On phones they rise from the bottom as a sheet.

  var current = null;

  function closePop() {
    if (current) current.close(false);
  }

  function popover(anchor, opts) {
    closePop();
    var sheet = !opts.inline && window.matchMedia("(max-width: 640px)").matches;
    var pop = h("div.pop" + (sheet ? ".pop-sheet" : "") + (opts.cls ? "." + opts.cls : ""), {
      role: opts.role || "dialog",
      "aria-label": opts.label || null,
      tabindex: "-1"
    });
    var scrim = sheet ? h("div.pop-scrim") : null;
    var fkey = anchor && anchor.dataset ? anchor.dataset.fkey : null;
    var closed = false;
    var api = {
      el: pop,
      anchor: anchor,
      close: close,
      place: place
    };

    function place() {
      if (sheet || closed) return;
      var a = anchor && anchor.isConnected ? anchor : (fkey && document.querySelector('[data-fkey="' + fkey + '"]'));
      if (a) api.anchor = anchor = a;
      var r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3 };
      var pw = pop.offsetWidth, ph = pop.offsetHeight;
      var left = opts.align === "end" ? r.right - pw : r.left;
      left = Math.max(8, Math.min(left, innerWidth - pw - 8));
      var top = r.bottom + 6;
      if (top + ph > innerHeight - 8 && r.top - ph - 6 >= 8) top = r.top - ph - 6;
      top = Math.max(8, Math.min(top, innerHeight - ph - 8));
      pop.style.left = left + "px";
      pop.style.top = top + "px";
    }

    function onDown(e) {
      if (pop.contains(e.target)) return;
      if (anchor && anchor.contains && anchor.contains(e.target)) return;
      close(false);
    }

    function onKey(e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        close(true);
      }
    }

    function close(refocus) {
      if (closed) return;
      closed = true;
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", place);
      var hadFocus = pop.contains(document.activeElement);
      pop.remove();
      if (scrim) scrim.remove();
      if (current === api) current = null;
      if (opts.onClose) opts.onClose();
      if (refocus || hadFocus) {
        var a = anchor && anchor.isConnected ? anchor : (fkey && document.querySelector('[data-fkey="' + fkey + '"]'));
        if (a && a.focus) a.focus({ preventScroll: true });
      }
    }

    if (scrim) {
      scrim.addEventListener("click", function () { close(true); });
      document.body.appendChild(scrim);
    }
    document.body.appendChild(pop);
    opts.build(pop, api);
    place();
    current = api;
    setTimeout(function () {
      if (!closed) document.addEventListener("pointerdown", onDown, true);
    }, 0);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", place);
    var first = pop.querySelector("[autofocus]") || (opts.focusFirst && pop.querySelector("button:not([disabled]), input, select, textarea"));
    (first || pop).focus({ preventScroll: true });
    return api;
  }

  // items: [{ label, icon, iconCls, dot, emoji, hint, checked, danger, disabled, run }, "-", { heading }]
  function menu(anchor, items, opts) {
    opts = opts || {};
    return popover(anchor, {
      role: "menu",
      cls: "menu" + (opts.cls ? " " + opts.cls : ""),
      align: opts.align,
      label: opts.label,
      focusFirst: true,
      build: function (pop, api) {
        items.forEach(function (it) {
          if (!it) return;
          if (it === "-") {
            pop.appendChild(h("div.menu-sep", { role: "separator" }));
            return;
          }
          if (it.heading) {
            pop.appendChild(h("div.menu-head", { text: it.heading }));
            return;
          }
          var radio = it.checked != null;
          pop.appendChild(h("button.menu-item" + (it.danger ? ".danger" : ""), {
            type: "button",
            role: radio ? "menuitemradio" : "menuitem",
            "aria-checked": radio ? String(!!it.checked) : null,
            disabled: !!it.disabled,
            onclick: function () {
              api.close(true);
              it.run();
            }
          },
          it.icon ? icon(it.icon, it.iconCls) : it.dot ? h("span.dot", { style: { "--c": it.dot } }) : it.emoji ? h("span.menu-emoji", { text: it.emoji, "aria-hidden": "true" }) : null,
          h("span.menu-label", { text: it.label }),
          it.hint ? h("span.menu-hint", { text: it.hint }) : null,
          it.checked ? icon("check", "menu-check") : null));
        });
        pop.addEventListener("keydown", function (e) {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
          var all = Array.prototype.slice.call(pop.querySelectorAll(".menu-item:not([disabled])"));
          if (!all.length) return;
          var i = all.indexOf(document.activeElement);
          if (e.key === "Home") i = 0;
          else if (e.key === "End") i = all.length - 1;
          else i = (i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length;
          all[i].focus();
          e.preventDefault();
        });
      }
    });
  }

  /* ── Toast ────────────────────────────────────────────────────────── */
  var toastTimer = null;

  function toast(text, action, run, ms) {
    var box = $("toast"), btn = $("toast-action");
    $("toast-text").textContent = text;
    btn.hidden = !action;
    btn.textContent = action || "";
    btn.onclick = function () {
      hideToast();
      if (run) run();
    };
    box.hidden = false;
    box.classList.remove("out");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms || (action ? 6000 : 3200));
  }

  function hideToast() {
    var box = $("toast");
    clearTimeout(toastTimer);
    if (box.hidden) return;
    box.classList.add("out");
    toastTimer = setTimeout(function () { box.hidden = true; }, 200);
  }

  /* ── Confirm ──────────────────────────────────────────────────────── */
  function confirm(opts) {
    var dlg = $("dlg-confirm");
    $("confirm-title").textContent = opts.title;
    $("confirm-text").textContent = opts.text || "";
    var ok = $("confirm-ok");
    ok.textContent = opts.ok || "OK";
    ok.className = "btn " + (opts.danger ? "btn-danger" : "btn-pink");
    return new Promise(function (resolve) {
      dlg.returnValue = "";
      dlg.onclose = function () { resolve(dlg.returnValue === "ok"); };
      dlg.showModal();
      ok.focus();
    });
  }

  /* ── Dragging ─────────────────────────────────────────────────────── */
  /* A mouse drags once it moves 6px; a finger after a 350ms press (moving
     sooner is a scroll). Targets are elements with data-drop; the view
     says what each accepts. Holding near the top or bottom of the
     scrolling area scrolls it, and near the sides of a [data-hscroll]. */
  var dragging = null;
  var swallowClick = false;

  document.addEventListener("touchmove", function (e) {
    if (dragging) e.preventDefault();
  }, { passive: false });
  document.addEventListener("contextmenu", function (e) {
    if (dragging || pressing) e.preventDefault();
  });
  document.addEventListener("click", function (e) {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  var pressing = false;

  // opts: { data: () => payload, accepts(target, payload) -> bool,
  //         drop(payload, target, before), handle: selector (optional) }
  function draggable(node, opts) {
    node.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || dragging) return;
      if (e.target.closest("input, textarea, select, [contenteditable], [data-nodrag]")) return;
      var sx = e.clientX, sy = e.clientY, id = e.pointerId;
      var touch = e.pointerType !== "mouse";
      var timer = null, active = false;
      pressing = touch;
      if (touch) timer = setTimeout(function () { begin(); }, 350);

      function move(ev) {
        if (ev.pointerId !== id) return;
        var dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!active) {
          if (touch) {
            if (dx * dx + dy * dy > 100) stop();
            return;
          }
          if (dx * dx + dy * dy < 36) return;
          begin();
        }
        ev.preventDefault();
        track(ev.clientX, ev.clientY);
      }
      function begin() {
        if (active) return;
        active = true;
        clearTimeout(timer);
        startDrag(node, opts, sx, sy);
        if (touch && navigator.vibrate) navigator.vibrate(8);
      }
      function up(ev) {
        if (ev.pointerId !== id) return;
        stop();
        if (active) finish(ev.clientX, ev.clientY);
      }
      function cancel(ev) {
        if (ev.pointerId !== id) return;
        stop();
        if (active) abort();
      }
      function stop() {
        pressing = false;
        clearTimeout(timer);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
      }
      window.addEventListener("pointermove", move, { passive: false });
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
    });
  }

  function startDrag(node, opts, x, y) {
    var r = node.getBoundingClientRect();
    var ghost = node.cloneNode(true);
    ghost.classList.add("drag-ghost");
    ghost.removeAttribute("id");
    ghost.style.width = r.width + "px";
    ghost.style.left = r.left + "px";
    ghost.style.top = r.top + "px";
    document.body.appendChild(ghost);
    node.classList.add("dragging");
    document.body.classList.add("is-dragging");
    dragging = { node: node, opts: opts, data: opts.data(), ghost: ghost, dx: x - r.left, dy: y - r.top, target: null, before: false, x: x, y: y, raf: 0 };
    track(x, y);
    scrollLoop();
  }

  function targetAt(x, y) {
    var el = document.elementFromPoint(x, y);
    var t = el && el.closest("[data-drop]");
    if (t && dragging.opts.accepts && !dragging.opts.accepts(t, dragging.data)) t = null;
    return t;
  }

  function track(x, y) {
    var d = dragging;
    if (!d) return;
    d.x = x;
    d.y = y;
    d.ghost.style.transform = "translate(" + (x - d.dx - parseFloat(d.ghost.style.left)) + "px," + (y - d.dy - parseFloat(d.ghost.style.top)) + "px) rotate(1.5deg)";
    var t = targetAt(x, y);
    var before = false;
    if (t && t.hasAttribute("data-line")) {
      var r = t.getBoundingClientRect();
      before = y < r.top + r.height / 2;
    }
    if (t !== d.target || before !== d.before) {
      if (d.target) d.target.classList.remove("drop-over", "drop-before", "drop-after");
      d.target = t;
      d.before = before;
      if (t) t.classList.add(t.hasAttribute("data-line") ? (before ? "drop-before" : "drop-after") : "drop-over");
    }
  }

  function scrollLoop() {
    var d = dragging;
    if (!d) return;
    var el = document.elementFromPoint(d.x, d.y);
    var box = el && el.closest(".scroll");
    if (box) {
      var r = box.getBoundingClientRect();
      var edge = 44;
      if (d.y < r.top + edge) box.scrollTop -= Math.ceil((r.top + edge - d.y) / 4);
      else if (d.y > r.bottom - edge) box.scrollTop += Math.ceil((d.y - (r.bottom - edge)) / 4);
    }
    var wide = el && el.closest("[data-hscroll]");
    if (wide) {
      var w = wide.getBoundingClientRect();
      var side = 36;
      if (d.x < w.left + side) wide.scrollLeft -= Math.ceil((w.left + side - d.x) / 3);
      else if (d.x > w.right - side) wide.scrollLeft += Math.ceil((d.x - (w.right - side)) / 3);
    }
    d.raf = requestAnimationFrame(scrollLoop);
  }

  function endDrag() {
    var d = dragging;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    d.node.classList.remove("dragging");
    document.body.classList.remove("is-dragging");
    if (d.target) d.target.classList.remove("drop-over", "drop-before", "drop-after");
    dragging = null;
    swallowClick = true;
    setTimeout(function () { swallowClick = false; }, 0);
    return d;
  }

  function finish(x, y) {
    track(x, y);
    var d = endDrag();
    if (d.target) d.opts.drop(d.data, d.target, d.before);
  }

  function abort() { endDrag(); }

  /* ── Bits ─────────────────────────────────────────────────────────── */

  function autoGrow(ta) {
    function fit() {
      ta.style.height = "auto";
      ta.style.height = ta.scrollHeight + "px";
    }
    ta.addEventListener("input", fit);
    requestAnimationFrame(fit);
    return fit;
  }

  function isTyping(el) {
    el = el || document.activeElement;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
  }

  kit.ui = {
    h: h,
    clear: clear,
    $: $,
    icon: icon,
    ICONS: ICONS,
    popover: popover,
    closePop: closePop,
    menu: menu,
    toast: toast,
    hideToast: hideToast,
    confirm: confirm,
    draggable: draggable,
    autoGrow: autoGrow,
    isTyping: isTyping,
    get dragging() { return !!dragging; }
  };
})(window.TututodoKit = window.TututodoKit || {});
