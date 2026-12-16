/* ── Tututodo · focus ────────────────────────────────────────────────────
   A pomodoro timer: focus, then a short break, and a long break after
   every few rounds. A focus can be tied to a task, and every finished
   one is logged (a stopped one too, once it reached five minutes).

   The timer is kept with the data (db.focus.timer) as an end time, not a
   countdown, so it keeps time across reloads and in a background tab. A
   focus that ended while the page was closed is logged when it next
   opens, without the chime. The chime is made with Web Audio; there are
   no sound files and no notifications.

   timer: { phase: "focus" | "short" | "long",
            status: "idle" | "running" | "paused",
            length, endsAt, left, started, task, round }               */
(function (kit) {
  "use strict";

  var D = kit.dates, M = kit.model, ui = kit.ui, h = ui.h, icon = ui.icon;
  var A = null, root = null, ticker = 0, audio = null;

  var PHASES = { focus: "Focus", short: "Short break", long: "Long break" };
  var RING = 2 * Math.PI * 52;

  function S() { return A.db.focus.settings; }

  function state() {
    var t = A.db.focus.timer;
    if (!t || !PHASES[t.phase] || ["idle", "running", "paused"].indexOf(t.status) < 0) {
      return { phase: "focus", status: "idle", round: (t && t.round) || 0, task: (t && t.task) || null };
    }
    return t;
  }

  function lengthOf(phase) { return S()[phase] * 60000; }

  function left(s) {
    s = s || state();
    if (s.status === "running") return Math.max(0, s.endsAt - A.now());
    if (s.status === "paused") return s.left;
    return lengthOf(s.phase);
  }

  function clock(ms) {
    var sec = Math.ceil(ms / 1000);
    return Math.floor(sec / 60) + ":" + D.pad(sec % 60);
  }

  function set(t) {
    A.db.focus.timer = t;
    A.save();
    sync();
    A.render();
  }

  /* ── Controls ─────────────────────────────────────────────────────── */

  function start() {
    var s = state(), len = lengthOf(s.phase), now = A.now();
    unlockAudio();
    set({ phase: s.phase, status: "running", length: len, endsAt: now + len, started: now, task: s.task, round: s.round || 0 });
  }

  function pause() {
    var s = state();
    set(Object.assign({}, s, { status: "paused", left: left(s) }));
  }

  function resume() {
    var s = state();
    unlockAudio();
    set(Object.assign({}, s, { status: "running", endsAt: A.now() + s.left }));
  }

  function stop() {
    var s = state();
    if (s.phase === "focus" && s.status !== "idle") {
      var min = Math.floor((s.length - left(s)) / 60000);
      if (min >= 5) {
        log(s, A.now(), min);
        ui.toast("Stopped. " + min + " minutes of focus logged.", "Undo", A.undo);
      } else ui.toast("Stopped. Under five minutes isn't logged.");
    }
    set({ phase: "focus", status: "idle", task: s.task, round: s.round || 0 });
  }

  function skipBreak() {
    var s = state();
    set({ phase: "focus", status: "idle", task: s.task, round: s.phase === "long" ? 0 : s.round || 0 });
  }

  function setPhase(p) {
    var s = state();
    if (s.status !== "idle") return;
    set({ phase: p, status: "idle", task: s.task, round: s.round || 0 });
  }

  function setTask(id) {
    var s = state();
    set(Object.assign({}, s, { task: id }));
  }

  function log(s, end, min) {
    var t = s.task ? M.task(A.db, s.task) : null;
    A.change("Log focus", function () {
      M.addSession(A.db, { start: s.started || end - min * 60000, end: end, min: min, task: s.task, title: t ? t.title : "" });
    }, { render: false });
  }

  // A phase ran out. `quiet` when it ran out while nobody was here.
  function complete(s, quiet) {
    var now = A.now();
    if (s.phase === "focus") {
      log(s, s.endsAt, Math.round(s.length / 60000));
      var round = (s.round || 0) + 1;
      var next = round % S().every === 0 ? "long" : "short";
      var t = { phase: next, status: "idle", task: s.task, round: round };
      if (S().autoBreak && !quiet) {
        t.status = "running";
        t.length = lengthOf(next);
        t.started = now;
        t.endsAt = now + t.length;
      }
      set(t);
      if (!quiet) {
        chime();
        ui.toast("Focus done. Time for a " + (next === "long" ? "long" : "short") + " break.", null, null, 8000);
      }
    } else {
      var f = { phase: "focus", status: "idle", task: s.task, round: s.phase === "long" ? 0 : s.round || 0 };
      if (S().autoFocus && !quiet) {
        f.status = "running";
        f.length = lengthOf("focus");
        f.started = now;
        f.endsAt = now + f.length;
      }
      set(f);
      if (!quiet) {
        chime();
        ui.toast("Break's over. Ready for the next round?", null, null, 8000);
      }
    }
  }

  function startFor(id) {
    var s = state();
    if (s.status !== "idle" && s.phase === "focus") {
      setTask(id);
      ui.toast("Now focusing on this task");
    } else {
      A.db.focus.timer = { phase: "focus", status: "idle", task: id, round: s.round || 0 };
      start();
    }
    A.go("focus");
  }

  /* ── Ticking ──────────────────────────────────────────────────────── */

  function tick() {
    var s = state();
    if (s.status === "running" && s.endsAt <= A.now()) {
      complete(s, A.now() - s.endsAt > 90000);
      return;
    }
    paint();
  }

  function sync() {
    clearInterval(ticker);
    ticker = 0;
    if (state().status === "running") ticker = setInterval(tick, 250);
    paint();
  }

  function titlePrefix() {
    var s = state();
    if (s.status === "idle") return "";
    return (s.status === "running" ? "▶ " : "⏸ ") + clock(left(s)) + " · ";
  }

  function badge() {
    var s = state();
    return s.status === "idle" ? "" : clock(left(s));
  }

  // Update the numbers in place, once a quarter second.
  function paint() {
    var s = state();
    var ms = left(s);
    var b = document.querySelector('.rail-btn[data-mode="focus"] .rail-badge');
    if (b) b.textContent = badge();
    document.title = document.title.replace(/^[▶⏸] [\d:]+ · /, "");
    document.title = titlePrefix() + document.title;
    if (!root || root.hidden) return;
    var time = root.querySelector(".focus-time");
    if (time) time.textContent = clock(ms);
    var arc = root.querySelector(".ring-arc");
    if (arc) {
      var len = s.length || lengthOf(s.phase);
      arc.style.strokeDashoffset = String(RING * (1 - ms / len));
    }
  }

  /* ── Sound ────────────────────────────────────────────────────────── */

  function unlockAudio() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!audio && Ctx) audio = new Ctx();
      if (audio && audio.state === "suspended") audio.resume();
    } catch (e) { /* no audio */ }
  }

  // Three soft bell tones going up.
  function chime() {
    if (!S().sound) return;
    unlockAudio();
    if (!audio) return;
    try {
      var t0 = audio.currentTime + 0.02;
      [[659.25, 0], [880, 0.2], [1318.5, 0.4]].forEach(function (n) {
        var o = audio.createOscillator(), g = audio.createGain();
        o.type = "sine";
        o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t0 + n[1]);
        g.gain.exponentialRampToValueAtTime(0.2, t0 + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + 1.2);
        o.connect(g);
        g.connect(audio.destination);
        o.start(t0 + n[1]);
        o.stop(t0 + n[1] + 1.3);
      });
    } catch (e) { /* no audio */ }
  }

  /* ── View ─────────────────────────────────────────────────────────── */

  function mount(el, api) {
    root = el;
    A = api;
    // A focus that ran out while the page was closed.
    var s = state();
    if (s.status === "running" && s.endsAt <= A.now()) complete(s, true);
    sync();
  }

  function taskMenu(anchor) {
    var td = A.today();
    var open = A.db.tasks.filter(function (t) { return !t.deletedAt && !t.done; });
    var soon = M.sortTasks(open.filter(function (t) { return t.due && t.due <= td; }), "date");
    var rest = M.sortTasks(open.filter(function (t) { return !t.due || t.due > td; }), "priority").slice(0, Math.max(4, 14 - soon.length));
    var cur = state().task;
    var items = [{ label: "No task", icon: "x", checked: !cur, run: function () { setTask(null); } }];
    if (soon.length) items.push("-", { heading: "Today" });
    soon.slice(0, 14).forEach(function (t) {
      items.push({ label: t.title || "Untitled", dot: A.listColor(t.list), checked: cur === t.id, run: function () { setTask(t.id); } });
    });
    if (rest.length) items.push("-", { heading: soon.length ? "Other tasks" : "Tasks" });
    rest.forEach(function (t) {
      items.push({ label: t.title || "Untitled", dot: A.listColor(t.list), checked: cur === t.id, run: function () { setTask(t.id); } });
    });
    ui.menu(anchor, items, { label: "Focus on", cls: "menu-tall" });
  }

  function settingsPop(anchor) {
    ui.popover(anchor, {
      cls: "pop-form focus-settings",
      label: "Timer settings",
      align: "end",
      build: function (pop) {
        var st = S();
        function num(key, label, max) {
          var input = h("input.field-input.num-input", {
            type: "number", min: "1", max: String(max), value: String(st[key]), "aria-label": label,
            onchange: function () {
              var n = Math.floor(+input.value);
              if (n >= 1 && n <= max) {
                st[key] = n;
                A.save();
                A.render();
              } else input.value = String(st[key]);
            }
          });
          return h("label.set-row", null, h("span", { text: label }), input);
        }
        function check(key, label) {
          var input = h("input", {
            type: "checkbox", checked: !!st[key],
            onchange: function () {
              st[key] = input.checked;
              A.save();
            }
          });
          return h("label.set-check", null, input, h("span", { text: label }));
        }
        pop.appendChild(h("h3.pop-title", { text: "Timer" }));
        pop.appendChild(num("focus", "Focus (minutes)", 180));
        pop.appendChild(num("short", "Short break", 60));
        pop.appendChild(num("long", "Long break", 90));
        pop.appendChild(num("every", "Long break after rounds", 12));
        pop.appendChild(check("autoBreak", "Start breaks by themselves"));
        pop.appendChild(check("autoFocus", "Start the next focus by itself"));
        pop.appendChild(check("sound", "Chime when time is up"));
      }
    });
  }

  // Plain HTML columns rather than an SVG, so the labels keep their size
  // however wide the card is.
  function bars(stats) {
    var max = Math.max(25, Math.max.apply(null, stats.days.map(function (d) { return d.min; })));
    var td = A.today();
    return h("div.focus-bars", {
      role: "img",
      "aria-label": "Focus minutes, last 7 days: " + stats.days.map(function (d) {
        return D.WEEKDAYS[D.weekday(d.day)] + " " + d.min;
      }).join(", ")
    }, stats.days.map(function (d) {
      var pct = d.min ? Math.max(3, Math.round(100 * d.min / max)) : 0;
      return h("div.bar-col" + (d.day === td ? ".is-today" : ""), {
        title: D.longLabel(d.day, { dayFirst: A.dayFirst }) + ": " + d.min + " min",
        "aria-hidden": "true"
      },
      h("span.bar-track", null,
        d.min ? h("span.bar-value", { text: String(d.min) }) : null,
        h("span.bar" + (d.min ? "" : ".is-zero"), { style: { height: pct + "%" } })),
      h("span.bar-label", { text: D.WEEKDAYS[D.weekday(d.day)].slice(0, 2) }));
    }));
  }

  function render() {
    var s = state(), st = S(), td = A.today();
    var stats = M.focusStats(A.db, td);
    var ms = left(s), len = s.length || lengthOf(s.phase);
    var task = s.task ? M.task(A.db, s.task) : null;
    if (task && (task.deletedAt || task.done)) task = null;
    ui.clear(root);

    root.appendChild(h("div.view-head", null,
      h("h2.view-title", { text: "Focus" }),
      h("span.spacer"),
      h("button.icon-btn", { type: "button", "aria-label": "Timer settings", title: "Timer settings", dataset: { fkey: "focus-settings" }, onclick: function (e) { settingsPop(e.currentTarget); } }, icon("sliders"))));

    var wrap = h("div.focus-grid.scroll");

    // The timer
    var idle = s.status === "idle";
    var tabs = h("div.seg.focus-phases", { role: "group", "aria-label": "Timer" });
    Object.keys(PHASES).forEach(function (p) {
      tabs.appendChild(h("button", {
        type: "button",
        "aria-pressed": String(s.phase === p),
        disabled: !idle && s.phase !== p,
        dataset: { fkey: "phase:" + p },
        onclick: function () { setPhase(p); }
      }, PHASES[p]));
    });

    var svgNS = "http://www.w3.org/2000/svg";
    var ring = document.createElementNS(svgNS, "svg");
    ring.setAttribute("viewBox", "0 0 120 120");
    ring.setAttribute("class", "ring ring-" + s.phase);
    ring.setAttribute("aria-hidden", "true");
    ring.innerHTML =
      '<defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">' +
      (s.phase === "focus" ? '<stop offset="0" stop-color="#ffa8d8"/><stop offset="1" stop-color="#e0328f"/>' : '<stop offset="0" stop-color="#8ff0e2"/><stop offset="1" stop-color="#12a596"/>') +
      "</linearGradient></defs>" +
      '<circle class="ring-track" cx="60" cy="60" r="52"/>' +
      '<circle class="ring-arc" cx="60" cy="60" r="52" stroke="url(#ringGrad)" stroke-dasharray="' + RING + '" stroke-dashoffset="' + (RING * (1 - ms / len)) + '" transform="rotate(-90 60 60)"/>';

    var dots = h("div.rounds", { "aria-label": "Round " + ((s.round || 0) % st.every + (s.phase === "focus" ? 1 : 0)) + " of " + st.every });
    var done = (s.round || 0) % st.every;
    if (s.phase === "long") done = st.every;
    for (var i = 0; i < st.every; i++) dots.appendChild(h("span" + (i < done ? ".is-done" : ""), { "aria-hidden": "true" }));

    var face = h("div.focus-face", null, ring,
      h("div.focus-readout", null,
        h("span.focus-time", { role: "timer", "aria-live": "off", text: clock(ms) }),
        h("span.focus-phase", { text: s.status === "paused" ? "Paused" : PHASES[s.phase] })));

    var controls = h("div.focus-controls");
    if (idle) {
      controls.appendChild(h("button.btn.btn-pink.btn-lg", { type: "button", dataset: { fkey: "focus-go" }, onclick: start }, icon("play"), s.phase === "focus" ? "Start focus" : "Start break"));
      if (s.phase !== "focus") controls.appendChild(h("button.btn.btn-ghost", { type: "button", onclick: skipBreak }, icon("skip"), "Skip break"));
    } else {
      if (s.status === "running") controls.appendChild(h("button.btn.btn-pink.btn-lg", { type: "button", dataset: { fkey: "focus-go" }, onclick: pause }, icon("pause"), "Pause"));
      else controls.appendChild(h("button.btn.btn-pink.btn-lg", { type: "button", dataset: { fkey: "focus-go" }, onclick: resume }, icon("play"), "Resume"));
      if (s.phase === "focus") controls.appendChild(h("button.btn.btn-ghost", { type: "button", dataset: { fkey: "focus-stop" }, onclick: stop }, icon("stop"), "Stop"));
      else controls.appendChild(h("button.btn.btn-ghost", { type: "button", dataset: { fkey: "focus-stop" }, onclick: skipBreak }, icon("skip"), "Skip break"));
    }

    var picker = h("button.focus-task" + (task ? ".has-task" : ""), {
      type: "button", dataset: { fkey: "focus-task" },
      onclick: function (e) { taskMenu(e.currentTarget); }
    }, task ? h("span.dot", { style: { "--c": A.listColor(task.list) } }) : icon("tasks"),
    h("span.focus-task-text", null,
      h("span.focus-task-label", { text: task ? "Focusing on" : "Focus on a task" }),
      h("span.focus-task-name", { text: task ? task.title || "Untitled" : "Optional: pick one to log the time against" })),
    icon("down"));

    wrap.appendChild(h("section.card.focus-main", { "aria-label": "Timer" }, tabs, face, dots, controls, picker,
      task ? h("button.link-btn.focus-open", { type: "button", onclick: function () { A.openTask(task.id); } }, "Open task") : null));

    // The numbers
    var today = stats.today;
    var week = stats.days.reduce(function (a, d) { return a + d.min; }, 0);
    var side = h("section.card.focus-stats", { "aria-label": "Focus so far" });
    side.appendChild(h("div.stat-tiles", null,
      tile(String(today.count), today.count === 1 ? "focus today" : "focuses today"),
      tile(minutes(today.min), "focused today"),
      tile(minutes(week), "this week"),
      tile(minutes(stats.total), "all time")));
    side.appendChild(h("h3.card-title", { text: "Last 7 days" }));
    side.appendChild(bars(stats));
    var todays = A.db.focus.sessions.filter(function (x) { return M.dayOf(x.start) === td; }).sort(function (a, b) { return b.start - a.start; });
    side.appendChild(h("h3.card-title", { text: "Today's sessions" }));
    if (!todays.length) side.appendChild(h("p.muted", { text: "None yet. Each finished focus shows up here." }));
    else {
      var ul = h("ul.sessions");
      todays.forEach(function (x) {
        var from = new Date(x.start), to = new Date(x.end);
        var range = D.timeLabel(D.pad(from.getHours()) + ":" + D.pad(from.getMinutes()), A.h12()) + "–" + D.timeLabel(D.pad(to.getHours()) + ":" + D.pad(to.getMinutes()), A.h12());
        var t = x.task ? M.task(A.db, x.task) : null;
        ul.appendChild(h("li", null,
          h("span.session-range", { text: range }),
          h("span.session-task", { text: t ? t.title || "Untitled" : x.title || "No task" }),
          h("span.session-min", { text: x.min + " min" })));
      });
      side.appendChild(ul);
    }
    wrap.appendChild(side);
    root.appendChild(wrap);
    paint();
  }

  function tile(value, label) {
    return h("div.stat-tile", null, h("span.stat-value", { text: value }), h("span.stat-label", { text: label }));
  }

  function minutes(m) {
    if (m < 60) return m + "m";
    return Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "");
  }

  kit.views = kit.views || {};
  kit.views.focus = {
    mount: mount,
    render: render,
    sync: sync,
    badge: badge,
    titlePrefix: titlePrefix,
    startFor: startFor,
    state: function () { return JSON.parse(JSON.stringify(state())); },
    start: start,
    pause: pause,
    resume: resume,
    stop: stop,
    tick: tick
  };
})(window.TututodoKit = window.TututodoKit || {});
