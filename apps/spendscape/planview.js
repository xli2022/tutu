/* ── Spendscape · plan, us and wrapped ───────────────────────────────────
   The screens around the budget: Plan (safe to spend, the split, the
   envelopes, what is coming up), Us (who spent what) and Wrapped (a month
   told as a story), and the sheets that change them: the split, one
   envelope, a goal, a person, moving money and adding a purchase.

   The numbers come from plan.js; the state, storage and transactions stay
   in spendscape.js, which hands this file the pieces it needs as `app`.  */
(function (kit) {
  "use strict";

  var P = kit.plan, A = kit.analysis, C = kit.categories, F = kit.formats, V = kit.charts;

  // Who is who: checked for colour vision and contrast in this order.
  var PEOPLE_COLORS = ["#3987e5", "#c98500", "#d55181", "#9085e9", "#008300", "#e66767"];
  var SHARED_COLOR = "#a39e93";
  var GOAL_ICONS = ["🌱", "☔", "🏖️", "🚲", "🏡", "🎓", "🎄", "🚗", "💍", "🎮"];
  var NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

  kit.planView = function (app) {
    var state = app.state, $ = app.$, el = app.el, clear = app.clear;
    var money = app.money, whole = app.whole, catName = app.catName, catIcon = app.catIcon;
    var charts = {};
    var ui = { month: null, who: "all", all: false, wrap: null, slide: 0 };

    /* ── Small pieces ──────────────────────────────────────────────── */
    // Round amounts read better without their zero cents.
    function moneyR(v) { return Math.abs(v - Math.round(v)) < 0.005 ? whole(Math.round(v) || 0) : app.moneyR(v); }

    function button(cls, parent, text, fn) {
      var b = el("button", cls, parent, text);
      b.type = "button";
      if (fn) b.addEventListener("click", fn);
      return b;
    }

    function hide(n) { n.setAttribute("aria-hidden", "true"); return n; }

    function card(parent, cls, title, sub) {
      var c = el("section", "card " + (cls || ""), parent);
      if (title) {
        var head = el("header", "card-head", c);
        var h = el("div", "card-heading", head);
        el("h3", "card-title", h, title);
        if (sub) el("p", "card-sub", h, sub);
        c.tools = el("div", "card-tools", head);
      }
      return c;
    }

    function lower(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

    function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }

    function nowKey() { return A.keyOf(app.today(), "month"); }

    function monthName(key) {
      var long = A.periodLabel(key, "month", true);
      return Math.floor(key / 12) === Math.floor(nowKey() / 12) ? long.replace(/[\s,]*\d{4}.*$/, "") : long;
    }

    function dayName(day) { return A.formatDay(day, { month: "short", day: "numeric" }); }

    // "the 31st"
    function ordinal(n) {
      var t = n % 100;
      return n + (t > 10 && t < 14 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    }

    function person(id) {
      return state.people.filter(function (p) { return p.id === id; })[0] || null;
    }

    function personColor(id) {
      for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) return PEOPLE_COLORS[i % PEOPLE_COLORS.length];
      return SHARED_COLOR;
    }

    function avatar(parent, id, cls) {
      var p = person(id), a = el("span", "avatar " + (cls || ""), parent, p ? p.name.charAt(0).toUpperCase() : "∞");
      a.style.setProperty("--who", personColor(id));
      return hide(a);
    }

    function warn(parent) {
      var s = V.svgEl("svg", { viewBox: "0 0 24 24", class: "warn", "aria-hidden": "true" }, parent);
      V.svgEl("path", { d: "M12 4l9 16H3zM12 10v4M12 17v.2" }, s);
      return s;
    }

    /* ── Reports ───────────────────────────────────────────────────── */
    function draft() {
      return P.isEmpty(state.plan) ? P.suggest(state.all, app.data(), nowKey()) : null;
    }

    function hasPlan() { return !P.isEmpty(state.plan); }

    function report(key) {
      return P.month({
        plan: state.plan, version: draft(), txns: state.all, data: app.data(), recurring: app.recurring(),
        key: key, today: app.today()
      });
    }

    // The plan as it stands now, ready to change.
    function current() {
      var v = P.versionFor(state.plan, nowKey()) || draft() || P.emptyVersion();
      v = P.copy(v);
      delete v.basis;
      delete v.noPay;
      return v;
    }

    /* Change the plan from this month on. Every change can be undone. */
    function change(fn, msg, quiet) {
      var before = JSON.stringify(state.plan), fresh = P.isEmpty(state.plan), v = current();
      fn(v);
      P.edit(state.plan, nowKey(), v);
      app.changed();
      if (msg) app.toast(msg, "Undo", function () { state.plan = JSON.parse(before); app.changed(); app.toast("Undone."); });
      if (fresh && !quiet) burst($("tab-plan").querySelector(".hero"));
      app.askToKeep();
    }

    function monthNav(host, key, lo, hi, go) {
      var nav = el("div", "month-nav", host);
      var back = button("icon-btn", nav, null, function () { go(key - 1); });
      back.setAttribute("aria-label", "Month before");
      hide(el("span", null, back, "‹"));
      back.disabled = key <= lo;
      var next = button("icon-btn", nav, null, function () { go(key + 1); });
      next.setAttribute("aria-label", "Month after");
      hide(el("span", null, next, "›"));
      next.disabled = key >= hi;
      return nav;
    }

    function firstMonth() {
      var data = app.data(), k = data ? A.keyOf(data.from, "month") : nowKey();
      return Math.min(k, nowKey());
    }

    // A little celebration, unless the user prefers less motion.
    function burst(from) {
      if (!from || V.calm()) return;
      var r = from.getBoundingClientRect(), host = hide(el("div", "burst", document.body));
      for (var i = 0; i < 22; i++) {
        var b = el("i", null, host), a = Math.PI * (1 + i / 21), far = 90 + (i * 37 % 90);
        b.style.background = ["#38bdf8", "#9085e9", "#d95926", "#199e70", "#ffe680"][i % 5];
        b.style.left = (r.left + r.width / 2) + "px";
        b.style.top = (r.top + 70) + "px";
        b.style.setProperty("--dx", Math.round(Math.cos(a) * far * 1.6) + "px");
        b.style.setProperty("--dy", Math.round(Math.sin(a) * far) + "px");
        b.style.setProperty("--turn", (i * 67 % 360) + "deg");
      }
      setTimeout(function () { document.body.removeChild(host); }, 1300);
    }

    /* ════════════════════════════════════════════════════════════════
       Plan
       ════════════════════════════════════════════════════════════════ */
    function renderPlan() {
      var host = $("tab-plan"), key = ui.month === null ? nowKey() : ui.month;
      if (key > nowKey()) key = nowKey();
      if (key < firstMonth()) key = firstMonth();
      ui.month = key === nowKey() ? null : key;
      clear(host);
      charts.flow = null;

      var head = el("div", "tab-head", host);
      el("h2", "tab-title", head, monthName(key));
      monthNav(head, key, firstMonth(), nowKey(), function (k) { ui.month = k; renderPlan(); });
      if (state.people.length) {
        var who = button("avatars", head, null, function () { app.setTab("us"); });
        who.setAttribute("aria-label", "The household: " + state.people.map(function (p) { return p.name; }).join(", "));
        state.people.slice(0, 5).forEach(function (p) { avatar(who, p.id); });
      }

      var v = P.versionFor(state.plan, key) || draft();
      if (!v) { planStart(host); return; }
      var r = report(key), live = key === nowKey();

      if (!hasPlan()) draftBanner(host, v);
      var grid = el("div", "plan-grid", host);
      var left = el("div", "plan-col", grid), right = el("div", "plan-col", grid);
      hero(left, r);
      if (live) { asks(left); cover(left, r); }
      pots(left, r, live);
      if (live) comingUp(left);
      quietDays(left, r, live);
      envelopes(right, r, live);
      flow(host, r, live);
    }

    // Nothing to base a plan on yet: ask for the one number that matters.
    function planStart(host) {
      var c = card(host, "plan-start");
      el("h3", "plan-start-title", c, "What comes in a month?");
      el("p", "card-sub", c, "Pay, after tax, for everyone in the household. That is all it takes to start; statements can fill in the rest later.");
      var form = el("form", "plan-start-form", c);
      var lab = el("label", "sr-only", form, "Monthly income");
      lab.htmlFor = "start-income";
      var input = el("input", "text-input big-input", form);
      input.id = "start-income";
      input.inputMode = "decimal";
      input.placeholder = "4,000";
      input.autocomplete = "off";
      var ok = el("button", "btn btn-pink", form, "Plan it");
      ok.type = "submit";
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var n = readAmount(input.value);
        if (!(n > 0)) { input.focus(); return; }
        openSplit(n);
      });
    }

    function draftBanner(host, v) {
      var b = el("div", "banner", host);
      var t = el("div", "banner-text", b);
      el("strong", null, t, "Here's a first plan. ");
      t.appendChild(document.createTextNode(v.noPay
        ? "It's built from what you usually spend. No pay was found, so tell it what comes in."
        : v.basis ? "It's built from your last " + (v.basis === 1 ? "full month" : v.basis + " full months") + ": what usually comes in, and what usually goes where."
          : "It's a rough one, from the few weeks you've added so far."));
      var act = el("div", "banner-actions", b);
      button("btn btn-ghost btn-sm", act, v.noPay ? "Set what comes in" : "Change it", function () { openSplit(); });
      if (!v.noPay) button("btn btn-pink btn-sm", act, "Use this plan", function () {
        change(function () {}, "This is your plan now. Change any part of it whenever you like.");
      });
    }

    /* The number that matters today. */
    function hero(host, r) {
      var c = el("section", "card hero", host), e = r.everyday;
      var top = el("div", "hero-top", c);
      var big = el("p", "hero-main", c), num, label;
      if (r.finished) {
        var kept = r.pots.savings.kept, goal = r.pots.savings.plan;
        el("h3", "hero-label", top, "How it ended");
        status(top, kept >= goal ? "good" : kept >= 0 ? "" : "over", kept >= goal ? "Plan kept" : kept >= 0 ? "Short of the plan" : "Overspent");
        num = whole(Math.abs(kept));
        label = kept >= 0 ? "kept" : "more spent than came in";
        el("span", "hero-num", big, num);
        el("span", "hero-unit", big, label);
        el("p", "hero-sub", c, moneyR(r.spent) + " spent" + (r.income > 0 ? " of the " + moneyR(r.income) + " that came in" : "") + ". The plan was to keep " + moneyR(goal) + ".");
        return;
      }
      var end = "the " + ordinal(r.days);
      el("h3", "hero-label", top, e.status === "over" ? "Everyday money" : "Safe to spend");
      status(top, e.status, { good: "On track", tight: "Go easy", over: "Over" }[e.status]);
      if (e.status === "over") {
        el("span", "hero-num", big, whole(Math.abs(e.left)));
        el("span", "hero-unit", big, "over until " + end);
        el("p", "hero-sub", c, "Everyday money for " + monthName(r.key) + " is used up. What you spend now comes out of savings, unless you move money between envelopes.");
      } else {
        el("span", "hero-num", big, whole(Math.floor(e.perDay)));
        el("span", "hero-unit", big, r.daysLeft === 1 ? "for today, the last day" : "a day until " + end);
        // Bills are only held back once there's a sign of them.
        var billed = r.bills.length || r.envelopes.some(function (x) { return x.has && x.kind === "bills"; });
        el("p", "hero-sub", c, moneyR(e.left) + " of everyday money left for " + plural(r.daysLeft, "day") + ". " +
          (billed ? "Bills to come and savings are already set aside." : r.pots.savings.plan > 0 ? "Savings are already set aside, bills aren't yet." : "Bills aren't set aside yet."));
        if (!billed) {
          var tip = el("p", "hero-note", c);
          button("link-inline", tip, "Give rent and bills an envelope", function () { openEnvelope(null, "housing"); });
          add(tip, " so this number leaves them out.");
        }
      }
      if (state.all.length && r.seen < app.today() - 4) {
        el("p", "hero-note", c, "Your records end " + dayName(r.seen) + ". Add what you've bought since, or a newer statement, to keep this right.");
      }
    }

    function status(parent, kind, text) {
      var s = el("span", "status" + (kind ? " is-" + kind : ""), parent);
      if (kind === "over") warn(s);
      else hide(el("span", null, s, kind === "good" ? "✓" : "•"));
      el("span", null, s, text);
    }

    function meter(parent, share, color, over) {
      var bar = hide(el("span", "meter" + (over ? " is-over" : ""), parent));
      var i = el("i", null, bar);
      i.style.width = Math.max(0, Math.min(100, share * 100)) + "%";
      i.style.background = color;
    }

    /* The split: three pots. */
    function pots(host, r, live) {
      var saved = carried(r);
      var c = card(host, "pots", "Where " + moneyR(r.planned) + " goes", saved ? "Plus " + moneyR(saved) + " saved up in earlier months" : null);
      if (live) button("tool", c.tools, "Change the split", function () { openSplit(); });
      P.GROUPS.forEach(function (g) {
        var p = r.pots[g.id], row = el("div", "pot", c);
        var line = el("p", "pot-line", row);
        var name = el("span", "pot-name", line);
        hide(el("span", "cat-dot", name)).style.background = g.color;
        el("span", null, name, g.name);
        var val = el("span", "pot-value", line), share, over = false;
        if (g.id === "savings") {
          var done = r.finished ? p.kept : p.moved;
          share = p.plan ? done / p.plan : 0;
          if (r.finished) { el("strong", null, val, moneyR(Math.max(0, done))); add(val, " kept of " + moneyR(p.plan)); }
          else if (done >= p.plan && p.plan > 0) { el("strong", null, val, moneyR(done)); add(val, " put away ✓"); }
          else { el("strong", null, val, moneyR(p.plan - done)); add(val, " to put away of " + moneyR(p.plan)); }
        } else {
          over = p.left < -0.5;
          share = p.total ? p.spent / p.total : 0;
          if (over) warn(val);
          el("strong", null, val, moneyR(Math.abs(p.left)));
          add(val, (over ? " over " : " left of ") + moneyR(p.total));
        }
        meter(row, share, g.color, over);
      });
      var spare = r.unplanned;
      if (Math.abs(spare) >= 1) {
        var n = el("p", "pot-note", c, spare > 0 ? moneyR(spare) + " still needs a job. " : "The plan spends " + moneyR(-spare) + " more than comes in. ");
        if (live) button("link-inline", n, spare > 0 ? "Give it one" : "Fix the split", function () { openSplit(); });
      }
      if (live && r.pots.savings.plan > 0 && !r.goals.length && r.pots.savings.moved < r.pots.savings.plan) {
        el("p", "pot-note", c, "Transfers to a savings account count by themselves once their statement is in.");
      }
    }

    // What the saving-up envelopes brought along.
    function carried(r) {
      var sum = r.pots.needs.carry + r.pots.wants.carry;
      return sum >= 1 ? sum : 0;
    }

    function add(parent, text) { parent.appendChild(document.createTextNode(text)); }

    /* An overspent envelope, and who could help. */
    function cover(host, r) {
      if (!r.over.length || !hasPlan()) return;
      var e = r.over[0], from = P.spareIn(r, e.cat).slice(0, 2);
      var c = el("section", "card cover", host);
      var h = el("h3", "card-title cover-title", c);
      warn(h);
      el("span", null, h, catName(e.cat) + " is " + moneyR(e.over) + " over");
      if (!from.length) { el("p", "card-sub", c, "Nothing else has money to spare this month."); return; }
      el("p", "card-sub", c, "Cover it from another envelope?");
      var list = el("ul", "cover-list", c);
      from.forEach(function (f) {
        var li = el("li", null, list), amt = Math.min(e.over, f.free);
        amt = amt < e.over ? Math.floor(amt) : Math.round(amt * 100) / 100;
        hide(el("span", null, li, catIcon(f.cat)));
        var t = el("span", "cover-name", li, catName(f.cat));
        el("small", null, t, moneyR(f.free) + " to spare");
        button("btn btn-ghost btn-sm", li, "Move " + moneyR(amt), function () { move(f.cat, e.cat, amt); });
      });
      if (r.over.length > 1) el("p", "card-sub cover-more", c, "Also over: " + r.over.slice(1, 5).map(function (o) { return C.byId[o.cat].short + " by " + moneyR(o.over); }).join(", ") + ".");
    }

    function move(from, to, amount) {
      var before = JSON.stringify(state.plan), key = nowKey();
      if (P.isEmpty(state.plan)) P.edit(state.plan, key, current());
      (state.plan.moves[key] || (state.plan.moves[key] = [])).push({ from: from, to: to, amount: Math.round(amount * 100) / 100 });
      app.changed();
      app.toast("Moved " + moneyR(amount) + " from " + C.byId[from].short + " to " + C.byId[to].short + ".", "Undo", function () { state.plan = JSON.parse(before); app.changed(); });
    }

    /* Something typed in that might also be on a statement. */
    function asks(host) {
      app.asks().slice(0, 3).forEach(function (a) {
        var t = a.txn, h = a.hand, c = el("section", "card cover", host);
        el("h3", "card-title", c, "Is this the same purchase?");
        el("p", "card-sub", c, "You added " + h.desc + " for " + money(Math.abs(h.amount)) + " on " + dayName(h.date) + ". Your statement has " +
          t.merchant + " for " + money(Math.abs(t.amount)) + " on " + dayName(t.date) + ". Until you say, both count.");
        var row = el("div", "banner-actions", c);
        button("btn btn-pink btn-sm", row, "Same one", function () { h.same = t.id; app.reload(); app.toast("Counted once, from the statement."); });
        button("btn btn-ghost btn-sm", row, "Two purchases", function () { (h.not || (h.not = [])).push(t.id); app.reload(); });
      });
    }

    /* Envelopes */
    function envelopeStatus(e, r) {
      if (!e.has) return { text: moneyR(e.spent) + " spent", brief: whole(e.spent), tone: "plain" };
      if (e.over >= 1) return { text: moneyR(e.over) + " over", brief: whole(e.over) + " over", tone: "bad" };
      if (r.finished) return { text: moneyR(Math.max(0, e.left)) + " left", brief: whole(Math.max(0, e.left)) + " left" };
      if (e.due > 0 && e.kind === "bills") return { text: moneyR(e.due) + " to come", brief: whole(e.due) + " due" };
      if (e.kind === "bills" && e.spent >= e.total * 0.85) return { text: "Paid", brief: "Paid", tone: "good" };
      if (e.free < -1) return { text: "Short by " + moneyR(-e.free), brief: whole(-e.free) + " short", tone: "bad" };
      if (e.kind === "saveup") return { text: moneyR(e.free) + " saved up", brief: whole(e.free) + " saved" };
      return { text: moneyR(Math.max(0, e.free)) + " left", brief: whole(Math.max(0, e.free)) + " left" };
    }

    function ring(parent, share, color, icon, bad) {
      var wrap = hide(el("span", "ring", parent)), r = 17.5, L = 2 * Math.PI * r;
      var svg = V.svgEl("svg", { viewBox: "0 0 40 40" }, wrap);
      V.svgEl("circle", { cx: 20, cy: 20, r: r, class: "ring-track" }, svg);
      var s = Math.max(0, Math.min(1, share));
      if (s > 0.004) V.svgEl("circle", { cx: 20, cy: 20, r: r, class: "ring-fill", stroke: bad ? "#ff8a9b" : color, "stroke-dasharray": (L * s).toFixed(1) + " " + L.toFixed(1), transform: "rotate(-90 20 20)" }, svg);
      el("span", "ring-icon", wrap, icon);
    }

    function envelopes(host, r, live) {
      var c = card(host, "envelopes", "Envelopes", live ? "Tap one to change it" : "What each one had and used");
      var hidden = 0;
      ["needs", "wants"].forEach(function (g) {
        var list = r.envelopes.filter(function (e) { return e.group === g; }), pot = r.pots[g];
        var head = el("div", "env-group", c);
        var h = el("h4", null, head);
        hide(el("span", "cat-dot", h)).style.background = P.GROUP[g].color;
        el("span", null, h, P.GROUP[g].name);
        el("span", "env-group-sum", head, moneyR(pot.spent) + " of " + moneyR(pot.total));
        var ul = el("ul", "env-list", c);
        list.forEach(function (e) {
          var st = envelopeStatus(e, r);
          var extra = !(st.tone === "bad" || e.has && e.kind === "everyday" && e.limit >= pot.plan * 0.04);
          if (extra) hidden++;
          var li = el("li", extra ? "is-extra" : null, ul);
          var b = button("env", li, null, live ? function () { openEnvelope(e.cat); } : function () { app.openSpending(e.cat, r.key); });
          ring(b, e.has && e.total ? e.spent / e.total : 0, P.GROUP[g].color, catIcon(e.cat), st.tone === "bad");
          var mid = el("span", "env-mid", b);
          el("span", "env-name", mid, catName(e.cat));
          var sub = e.has ? moneyR(Math.max(0, e.spent)) + " of " + moneyR(e.total) : "No limit";
          if (e.carry > 0) sub += " · " + moneyR(e.carry) + " carried over";
          else if (e.moved) sub += " · " + (e.moved > 0 ? "+" : "−") + moneyR(Math.abs(e.moved)) + " moved";
          el("span", "env-sub", mid, sub);
          var s = el("span", "env-status" + (st.tone ? " is-" + st.tone : ""), b);
          if (st.tone === "bad") warn(s);
          el("span", null, s, st.text);
        });
        if (!list.length) el("li", "env-none", ul, "Nothing here yet.");
        if (Math.abs(pot.spare) >= 1) {
          var n = el("p", "pot-note", c, pot.spare > 0
            ? moneyR(pot.spare) + " of " + P.GROUP[g].name + " isn't in an envelope. It's still yours to spend."
            : "These envelopes add up to " + moneyR(-pot.spare) + " more than " + P.GROUP[g].name + " has. ");
          if (pot.spare < 0 && live) button("link-inline", n, "Trim them to fit", function () {
            change(function (v) { P.trim(v, g); }, P.GROUP[g].name + " envelopes trimmed to fit. Bills stayed as they were.");
          });
        }
      });
      goals(c, r, live);
      if (live) {
        var row = el("div", "env-actions", c);
        button("tool", row, "+ Envelope", function () { openEnvelope(null); });
        button("tool", row, "+ Savings goal", function () { openGoal(null); });
        if (hasPlan()) button("tool", row, "Move money", function () { openMove(); });
      }
      if (hidden) {
        c.classList.toggle("is-all", ui.all);
        var more = button("env-more", c, ui.all ? "Show fewer" : "See all " + r.envelopes.length, function () { ui.all = !ui.all; renderPlan(); });
        more.setAttribute("aria-expanded", ui.all ? "true" : "false");
      }
    }

    function goals(c, r, live) {
      if (!r.goals.length) return;
      var head = el("div", "env-group", c), h = el("h4", null, head), g = P.GROUP.savings;
      hide(el("span", "cat-dot", h)).style.background = g.color;
      el("span", null, h, g.name);
      el("span", "env-group-sum", head, moneyR(r.pots.savings.moved) + " of " + moneyR(r.pots.savings.plan));
      var ul = el("ul", "env-list", c);
      r.goals.forEach(function (x) {
        var li = el("li", "goal", ul);
        var b = button("env", li, null, live ? function () { openGoal(x.id); } : null);
        b.disabled = !live;
        ring(b, x.target ? x.saved / x.target : x.monthly ? x.put / x.monthly : 0, g.color, x.icon || "🌱");
        var mid = el("span", "env-mid", b);
        el("span", "env-name", mid, x.name);
        el("span", "env-sub", mid, moneyR(x.saved) + (x.target ? " of " + moneyR(x.target) : " saved") + " · " + moneyR(x.monthly) + " a month");
        var done = x.put >= x.monthly - 0.005;
        if (!live || done) {
          var s = el("span", "env-status" + (done ? " is-good" : ""), b);
          if (done) { el("span", "env-status-word", s, "Put away"); el("span", null, s, "✓"); }
          else el("span", null, s, "Not yet");
        }
        if (live) {
          var t = button("tool goal-put", li, done ? "Undo" : "Put away", function () {
            var put = state.plan.put[r.key] || (state.plan.put[r.key] = {});
            if (done) delete put[x.id]; else put[x.id] = x.monthly;
            app.changed();
          });
          t.setAttribute("aria-label", done ? "Take back this month's " + moneyR(x.monthly) + " for " + x.name : "Mark " + moneyR(x.monthly) + " for " + x.name + " as put away");
        }
      });
      var sum = r.goals.reduce(function (s, x) { return s + x.monthly; }, 0), left = r.pots.savings.plan - sum;
      if (Math.abs(left) >= 1) el("p", "pot-note", c, left > 0 ? moneyR(left) + " of Savings has no goal yet." : "These goals ask for " + moneyR(-left) + " more than Savings has.");
    }

    /* Bills on their way */
    function comingUp(host) {
      var today = app.today(), data = app.data(), v = P.versionFor(state.plan, nowKey()) || draft();
      if (!data) return;
      var list = P.upcoming(app.recurring(), Math.min(today, data.to + 1) - 7, today + 28, data.to, state.all, v);
      if (!list.length) return;
      var sum = list.reduce(function (s, b) { return s + b.amount; }, 0);
      var c = card(host, "coming", "Coming up", moneyR(sum) + " of bills in the next four weeks");
      var ul = el("ul", "coming-list", c);
      list.slice(0, 6).forEach(function (b) {
        var li = el("li", null, ul);
        el("span", "coming-when", li, b.date < today ? "Due" : b.date === today ? "Today" : dayName(b.date));
        var n = el("span", "coming-name", li);
        hide(el("span", null, n, catIcon(b.cat) + " "));
        add(n, b.name);
        el("span", "coming-amount", li, (b.varies ? "~" : "") + moneyR(b.amount));
      });
      if (list.length > 6) el("p", "card-sub", c, "and " + (list.length - 6) + " more, " + moneyR(list.slice(6).reduce(function (s, b) { return s + b.amount; }, 0)) + " in all");
    }

    /* No-spend days */
    function quietDays(host, r, live) {
      var data = app.data();
      if (!data || data.to < r.from) return;
      var last = Math.min(data.to, app.today(), r.to);
      var q = P.noSpend(state.all, app.recurring(), r.key, data.from, last, r.version);
      var c = card(host, "quiet", plural(q.count, "no-spend day"),
        q.count ? (q.best > 1 ? "Best streak: " + q.best + " in a row." : "One at a time.") + (live && q.current > 1 && q.current < q.best + 1 ? " You're on " + q.current + " now." : "") + " Bills don't count against you."
          : "Nothing bought all day, bills aside. The next one starts tomorrow.");
      quietGrid(c, q);
    }

    function quietGrid(parent, q) {
      var grid = el("div", "quiet-grid", parent);
      grid.setAttribute("role", "img");
      grid.setAttribute("aria-label", q.count ? "No-spend days: " + q.days.filter(function (d) { return d.none; }).map(function (d) { return dayName(d.day); }).join(", ") : "No no-spend days");
      var pad = (q.days[0].day + 3) % 7;
      for (var i = 0; i < 7; i++) el("span", "quiet-wd", grid, A.formatDay(q.days[0].day - pad + i, { weekday: "narrow" }));
      for (i = 0; i < pad; i++) el("span", null, grid);
      q.days.forEach(function (d) {
        var s = el("span", "quiet-day" + (d.none ? " is-none" : d.known ? "" : " is-unknown"), grid, String(F.ymd(d.day).d));
        s.title = dayName(d.day) + (d.none ? ": nothing spent" : d.known ? ": spent something" : ": not here yet");
      });
    }

    /* The whole month as one picture */
    function flow(host, r, live) {
      var c = card(host, "flow-card", "Where " + monthName(r.key) + " goes", "From what comes in, to each pot, to each envelope");
      var ul = el("ul", "legend alloc-legend", c);
      [["is-used", "Used"], ["is-plan", "Still in the plan"]].forEach(function (k) {
        var li = el("li", null, ul);
        hide(el("span", "key " + k[0], li));
        el("span", null, li, k[1]);
      });
      var box = el("div", null, c);
      charts.flow = new V.Allocation(box, {
        money: moneyR, short: app.short,
        onPick: function (id) {
          if (id.indexOf("goal:") === 0) { if (live) openGoal(id.slice(5)); }
          else if (live) openEnvelope(id);
          else app.openSpending(id, r.key);
        }
      });
      function item(e) {
        var st = envelopeStatus(e, r);
        return { id: e.cat, name: C.byId[e.cat].short, icon: catIcon(e.cat), plan: e.has ? e.total : e.spent, used: Math.max(0, e.spent), note: st.text, brief: st.brief, bad: st.tone === "bad" };
      }
      charts.flow.update(!$("tab-plan").classList.contains("is-still"), {
        title: "Where " + monthName(r.key) + " goes", value: r.planned + carried(r), note: carried(r) ? "with savings" : "comes in", spare: Math.max(0, r.unplanned),
        pots: P.GROUPS.map(function (g) {
          var p = r.pots[g.id];
          if (g.id === "savings") {
            return {
              id: g.id, name: g.name, color: g.color, plan: p.plan, used: Math.max(0, r.finished ? p.kept : p.moved),
              items: r.goals.map(function (x) {
                var done = x.put >= x.monthly - 0.005;
                return { id: "goal:" + x.id, name: x.name, icon: x.icon || "🌱", plan: x.monthly, used: x.put, note: done ? "Put away" : moneyR(x.monthly - x.put) + " to go", brief: done ? "Done" : whole(x.monthly - x.put) + " to go" };
              })
            };
          }
          return { id: g.id, name: g.name, color: g.color, plan: p.total, used: p.spent,
            items: r.envelopes.filter(function (e) { return e.group === g.id && (e.has || e.spent > 0); }).map(item) };
        })
      });
    }

    /* ── Amount fields ─────────────────────────────────────────────── */
    function readAmount(s) {
      var p = P.parse(String(s || ""), { today: app.today(), people: [], dayFirst: false });
      return p.amount || 0;
    }

    function plainNumber(v) {
      return Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2);
    }

    // A number with − and + beside it.
    function stepper(parent, label, get, set) {
      var box = el("div", "stepper", parent);
      function nudge(dir) {
        var v = get(), step = P.stepFor(Math.max(v, 20));
        set(Math.max(0, dir > 0 ? Math.floor(v / step + 1e-6) * step + step : Math.ceil(v / step - 1e-6) * step - step));
        sync();
      }
      var minus = button("icon-btn", box, null, function () { nudge(-1); });
      minus.setAttribute("aria-label", "Less for " + label);
      hide(el("span", null, minus, "−"));
      var input = el("input", "text-input", box);
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.setAttribute("aria-label", label);
      input.addEventListener("input", function () { set(readAmount(input.value)); });
      input.addEventListener("blur", sync);
      input.addEventListener("keydown", function (e) {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); nudge(e.key === "ArrowUp" ? 1 : -1); }
      });
      var plus = button("icon-btn", box, null, function () { nudge(1); });
      plus.setAttribute("aria-label", "More for " + label);
      hide(el("span", null, plus, "+"));
      function sync() { input.value = plainNumber(get()); }
      sync();
      box.sync = function () { if (document.activeElement !== input) sync(); };
      box.input = input;
      return box;
    }

    function openSheet(id) {
      var d = $(id);
      app.closeFloating();
      if (!d.open) d.showModal();
      return d;
    }

    /* ── The split ─────────────────────────────────────────────────── */
    function openSplit(income) {
      var v = current(), host = $("split-body");
      if (income) {
        v.income = income;
        if (!hasPlan() && !(v.split.needs + v.split.wants > 0)) apply(P.SPLITS[0]);
      }
      // Until they set the pots themselves, a first split follows the income.
      var follow = v.split.needs + v.split.wants + v.split.savings === 0;
      if (follow && v.income > 0) apply(P.SPLITS[0]);
      function apply(s) {
        ["needs", "wants", "savings"].forEach(function (g) { v.split[g] = Math.round(v.income * s[g] / 100); });
        v.split.wants += Math.round(v.income) - v.split.needs - v.split.wants - v.split.savings;
      }
      clear(host);
      var inc = el("div", "split-income", host);
      el("span", "split-label", inc, "Comes in each month");
      stepper(inc, "what comes in", function () { return v.income; }, function (n) { v.income = n; if (follow) { apply(P.SPLITS[0]); redraw(); } else sync(); });

      var bar = el("div", "split-bar", host);
      bar.setAttribute("role", "img");
      var segs = {}, pcts = {}, steps = {};
      P.GROUPS.forEach(function (g) {
        segs[g.id] = el("span", null, bar);
        segs[g.id].style.background = g.color;
      });
      segs.spare = el("span", "is-spare", bar);
      P.GROUPS.forEach(function (g) {
        var row = el("div", "split-row", host), t = el("div", "split-name", row);
        var n = el("span", null, t);
        hide(el("span", "cat-dot", n)).style.background = g.color;
        el("strong", null, n, g.name);
        pcts[g.id] = el("span", "split-pct", n);
        el("small", null, t, g.what);
        steps[g.id] = stepper(row, g.name, function () { return v.split[g.id]; }, function (x) { v.split[g.id] = x; follow = false; sync(); });
      });

      var from = el("div", "split-from", host);
      el("span", "split-label", from, "Or start from");
      var usual = P.suggest(state.all, app.data(), nowKey());
      if (usual && !usual.noPay) {
        button("tool", from, "What you do now", function () {
          follow = false;
          v.split = P.copy(usual.split);
          if (!v.income) v.income = usual.income;
          v.split.savings = Math.max(0, v.income - v.split.needs - v.split.wants);
          redraw();
        });
      }
      P.SPLITS.forEach(function (s) { button("tool", from, s.name, function () { follow = false; apply(s); redraw(); }); });

      var note = el("p", "split-note", host), fix;
      note.setAttribute("aria-live", "polite");
      function redraw() { sync(); P.GROUPS.forEach(function (g) { steps[g.id].sync(); }); }
      function sync() {
        var used = v.split.needs + v.split.wants + v.split.savings, spare = Math.round((v.income - used) * 100) / 100, all = Math.max(v.income, used, 1);
        P.GROUPS.forEach(function (g) {
          segs[g.id].style.flexGrow = v.split[g.id] / all;
          pcts[g.id].textContent = v.income ? Math.round(v.split[g.id] / v.income * 100) + "%" : "";
        });
        segs.spare.style.flexGrow = Math.max(0, spare) / all;
        bar.setAttribute("aria-label", P.GROUPS.map(function (g) { return g.name + " " + moneyR(v.split[g.id]); }).join(", "));
        clear(note);
        note.className = "split-note" + (spare < -0.5 ? " is-bad" : Math.abs(spare) < 0.5 ? " is-good" : "");
        if (spare > 0.5) {
          add(note, moneyR(spare) + " still needs a job. ");
          fix = button("link-inline", note, "Put it in Savings", function () { v.split.savings += spare; redraw(); });
        } else if (spare < -0.5) {
          warn(note);
          add(note, "That's " + moneyR(-spare) + " more than comes in. ");
          if (v.split.savings + spare >= 0) fix = button("link-inline", note, "Take it from Savings", function () { v.split.savings += spare; redraw(); });
        } else add(note, "✓ Every bit of it has a job.");
        $("split-ok").disabled = !(v.income > 0);
      }
      sync();
      $("split-ok").onclick = function () {
        var first = !hasPlan();
        $("dlg-split").close();
        change(function (now) { now.income = v.income; now.split = v.split; }, first ? "Your plan is set. It counts from " + monthName(nowKey()) + "." : "New split saved. It counts from " + monthName(nowKey()) + " on.");
      };
      openSheet("dlg-split");
    }

    /* ── One envelope ──────────────────────────────────────────────── */
    var KINDS = [
      ["everyday", "Everyday", "Spent bit by bit. Counts towards what's safe to spend."],
      ["bills", "Bills", "Held back for what's due, so it never looks spendable."],
      ["saveup", "Saves up", "Whatever is left rolls into next month. Good for trips and gifts."]
    ];

    function segment(parent, label, options, value, pick) {
      var s = el("div", "seg seg-sm", parent);
      s.setAttribute("role", "radiogroup");
      s.setAttribute("aria-label", label);
      options.forEach(function (o) {
        var b = button(null, s, o[1], function () { pick(o[0]); mark(o[0]); });
        b.setAttribute("role", "radio");
        b.setAttribute("data-value", o[0]);
      });
      function mark(v) {
        [].forEach.call(s.children, function (b) {
          var on = b.getAttribute("data-value") === v;
          b.setAttribute("aria-checked", on ? "true" : "false");
          b.tabIndex = on ? 0 : -1;
        });
      }
      mark(value);
      app.radioKeys(s);
      s.mark = mark;
      return s;
    }

    function openEnvelope(cat, first) {
      var v = current(), host = $("env-body"), r = report(nowKey());
      clear(host);
      var limit = 0, group = "wants", kind = "everyday", box, gseg, kseg, about, hist;
      var adding = !cat;
      $("env-title").textContent = adding ? "New envelope" : catIcon(cat) + " " + catName(cat);
      if (adding) {
        var lab = el("label", "field", host);
        el("span", null, lab, "What for");
        var sel = el("select", null, lab);
        C.list.forEach(function (c) {
          if (c.kind !== "expense" || v.limits[c.id] > 0) return;
          var o = el("option", null, sel, c.icon + " " + c.name);
          o.value = c.id;
        });
        sel.addEventListener("change", function () { load(sel.value); });
        if (first && [].some.call(sel.options, function (o) { return o.value === first; })) sel.value = first;
        cat = sel.value;
        if (!cat) { app.toast("Every category has an envelope already."); return; }
      }
      hist = el("div", "env-hist", host);
      var lim = el("div", "split-income", host);
      el("span", "split-label", lim, "Limit each month");
      box = stepper(lim, "the monthly limit", function () { return limit; }, function (n) { limit = n; draw(); });
      var usual = el("p", "pot-note", host);
      var f1 = el("div", "field", host);
      el("span", null, f1, "Comes out of");
      gseg = segment(f1, "Comes out of", [["needs", "Needs"], ["wants", "Wants"]], group, function (x) { group = x; draw(); });
      var f2 = el("div", "field", host);
      el("span", null, f2, "How it works");
      kseg = segment(f2, "How it works", KINDS, kind, function (x) { kind = x; draw(); });
      about = el("p", "pot-note", host);
      var months = [];
      function load(c) {
        cat = c;
        months = P.history(state.all, app.data(), nowKey(), cat, 6);
        var avg = months.length ? months.reduce(function (s, m) { return s + m.value; }, 0) / months.length : 0;
        limit = v.limits[cat] || (adding ? P.nice(avg) : 0);
        group = P.groupOf(cat, v);
        kind = P.kindOf(cat, v);
        gseg.mark(group);
        kseg.mark(kind);
        box.sync();
        clear(usual);
        if (avg > 0) {
          add(usual, "You usually spend about " + moneyR(avg) + ". ");
          button("link-inline", usual, "Use " + moneyR(P.nice(avg, kind === "bills")), function () { limit = P.nice(avg, kind === "bills"); box.sync(); draw(); });
        }
        draw();
      }
      function draw() {
        about.textContent = KINDS.filter(function (k) { return k[0] === kind; })[0][2];
        clear(hist);
        if (!months.some(function (m) { return m.value > 0; })) { hist.hidden = true; return; }
        hist.hidden = false;
        var max = Math.max.apply(null, months.map(function (m) { return m.value; }).concat([limit, 1])) * 1.08;
        var plot = el("div", "env-bars", hist);
        plot.setAttribute("role", "img");
        plot.setAttribute("aria-label", months.map(function (m) { return A.periodLabel(m.key, "month") + " " + moneyR(m.value); }).join(", "));
        months.forEach(function (m) {
          var col = el("div", "env-bar", plot);
          el("span", "env-bar-v", col, app.short(m.value));
          var b = el("i", null, col);
          b.style.height = Math.max(2, m.value / max * 86) + "px";
          b.style.background = P.GROUP[group].color;
          el("span", "env-bar-m", col, A.periodLabel(m.key, "month"));
        });
        if (limit > 0) {
          var line = el("div", "env-line", plot);
          line.style.bottom = (22 + limit / max * 86) + "px";
          el("span", null, line, "limit");
        }
      }
      load(cat);

      var e = r.envelopes.filter(function (x) { return x.cat === cat; })[0];
      var acts = el("div", "sheet-actions sheet-actions-row", host);
      if (!adding) {
        button("tool", acts, "See its purchases", function () { $("dlg-env").close(); app.openSpending(cat, nowKey()); });
        if (v.limits[cat] > 0) button("tool", acts, "Remove the limit", function () {
          $("dlg-env").close();
          change(function (n) { delete n.limits[cat]; }, catName(cat) + " has no limit now.");
        });
        if (hasPlan() && e && e.has) button("tool", acts, "Move money", function () { $("dlg-env").close(); openMove(cat); });
      }
      el("span", "spacer", acts);
      button("btn btn-pink", acts, "Save", function () {
        $("dlg-env").close();
        change(function (n) {
          if (limit > 0) n.limits[cat] = limit; else delete n.limits[cat];
          var grew = P.groupOf(cat, n) !== group && limit > 0;
          if (group === P.groupOf(cat)) delete n.groups[cat]; else n.groups[cat] = group;
          if (kind === P.kindOf(cat)) delete n.kinds[cat]; else n.kinds[cat] = kind;
          // Its money moves pots with it.
          if (grew) {
            var other = group === "needs" ? "wants" : "needs", take = Math.min(limit, n.split[other]);
            n.split[other] -= take;
            n.split[group] += take;
          }
        }, catName(cat) + (limit > 0 ? " gets " + moneyR(limit) + " a month." : " has no limit now."));
      });
      openSheet("dlg-env");
    }

    /* ── Moving money ──────────────────────────────────────────────── */
    function openMove(cat) {
      var r = report(nowKey()), host = $("move-body");
      var from = P.spareIn(r, null), all = r.envelopes.filter(function (e) { return e.has; });
      if (!from.length) { app.toast("No envelope has money to spare this month."); return; }
      clear(host);
      function select(label, list, text) {
        var l = el("label", "field", host);
        el("span", null, l, label);
        var s = el("select", null, l);
        list.forEach(function (e) {
          var o = el("option", null, s, text(e));
          o.value = e.cat;
        });
        return s;
      }
      var a = select("From", from, function (e) { return catIcon(e.cat) + " " + catName(e.cat) + " (" + moneyR(e.free) + " to spare)"; });
      var b = select("To", all, function (e) { return catIcon(e.cat) + " " + catName(e.cat) + (e.over >= 1 ? " (" + moneyR(e.over) + " over)" : ""); });
      var target = all.filter(function (e) { return e.cat === cat; })[0];
      if (target && target.over < 1 && from.some(function (e) { return e.cat === cat; })) a.value = cat;
      b.value = target && a.value !== cat ? cat : (r.over[0] || all.filter(function (e) { return e.cat !== a.value; })[0] || all[0]).cat;
      if (a.value === b.value) a.value = (from.filter(function (e) { return e.cat !== b.value; })[0] || from[0]).cat;
      var amount = 0;
      var row = el("div", "split-income", host);
      el("span", "split-label", row, "How much");
      var box = stepper(row, "how much to move", function () { return amount; }, function (n) { amount = n; check(); });
      var note = el("p", "pot-note", host);
      note.setAttribute("aria-live", "polite");
      function find(list, id) { return list.filter(function (e) { return e.cat === id; })[0]; }
      function guess() {
        var f = find(from, a.value), t = find(all, b.value);
        amount = Math.round(Math.min(f.free, t.over >= 1 ? t.over : f.free / 2) * 100) / 100;
        if (t.over < 1) amount = Math.floor(amount);
        box.sync();
        check();
      }
      function check() {
        var f = find(from, a.value), same = a.value === b.value;
        note.textContent = same ? "Pick two different envelopes." : amount > f.free + 0.005 ? catName(f.cat) + " only has " + moneyR(f.free) + " to spare." : "Only this month changes. The plan for next month stays as it is.";
        $("move-ok").disabled = same || !(amount > 0) || amount > f.free + 0.005;
      }
      a.addEventListener("change", guess);
      b.addEventListener("change", guess);
      guess();
      $("move-ok").onclick = function () { $("dlg-move").close(); move(a.value, b.value, amount); };
      openSheet("dlg-move");
    }

    /* ── A savings goal ────────────────────────────────────────────── */
    function openGoal(id) {
      var v = current(), host = $("goal-body");
      var old = (v.goals || []).filter(function (g) { return g.id === id; })[0];
      var sum = (v.goals || []).reduce(function (s, g) { return s + g.monthly; }, 0);
      var g = old ? P.copy(old) : { id: "g" + app.newId(), name: "", icon: "🌱", monthly: Math.max(0, Math.floor(v.split.savings - sum)) || 0, target: 0, have: 0 };
      clear(host);
      $("goal-title").textContent = old ? g.icon + " " + g.name : "New savings goal";
      var l = el("label", "field", host);
      el("span", null, l, "What are you saving for?");
      var name = el("input", "text-input", l);
      name.value = g.name;
      name.placeholder = "Summer trip";
      name.maxLength = 40;
      name.autocomplete = "off";
      name.addEventListener("input", function () { g.name = name.value.trim(); ok.disabled = !g.name; });
      var pick = el("div", "icon-pick", host);
      pick.setAttribute("role", "radiogroup");
      pick.setAttribute("aria-label", "Picture");
      GOAL_ICONS.forEach(function (i) {
        var b = button(null, pick, i, function () { g.icon = i; mark(); });
        b.setAttribute("role", "radio");
      });
      function mark() {
        [].forEach.call(pick.children, function (b) {
          var on = b.textContent === g.icon;
          b.setAttribute("aria-checked", on ? "true" : "false");
          b.tabIndex = on ? 0 : -1;
        });
      }
      mark();
      app.radioKeys(pick);
      var note = el("p", "pot-note");
      function line(label, key) {
        var row = el("div", "split-income", host);
        el("span", "split-label", row, label);
        stepper(row, label.toLowerCase(), function () { return g[key] || 0; }, function (n) { g[key] = n; tell(); });
      }
      line("Put away each month", "monthly");
      line("How much in the end (0 for no end)", "target");
      line("Already saved", "have");
      host.appendChild(note);
      function tell() {
        var put = 0;
        Object.keys(state.plan.put).forEach(function (k) { put += state.plan.put[k][g.id] || 0; });
        var left = g.target - (g.have || 0) - put;
        note.textContent = g.target > 0 && g.monthly > 0 ? left <= 0 ? "That's already there. Nice." : "At that pace you're there in " + monthName(nowKey() + Math.ceil(left / g.monthly) - 1) + "." : "";
      }
      tell();
      var acts = el("div", "sheet-actions sheet-actions-row", host);
      if (old) button("tool", acts, "Remove goal", function () {
        $("dlg-goal").close();
        change(function (n) { n.goals = n.goals.filter(function (x) { return x.id !== id; }); }, g.name + " is gone.");
      });
      el("span", "spacer", acts);
      var ok = button("btn btn-pink", acts, "Save", function () {
        $("dlg-goal").close();
        change(function (n) {
          n.goals = n.goals || [];
          var at = n.goals.map(function (x) { return x.id; }).indexOf(g.id);
          if (at < 0) n.goals.push(g); else n.goals[at] = g;
        }, g.name + (g.monthly > 0 ? " gets " + moneyR(g.monthly) + " a month." : " is saved."));
      });
      ok.disabled = !g.name;
      openSheet("dlg-goal");
      if (!old) name.focus();
    }

    /* ════════════════════════════════════════════════════════════════
       Adding a purchase
       ════════════════════════════════════════════════════════════════ */
    var draftAdd = null;

    function openAdd() {
      draftAdd = { cat: null, who: null, date: null };
      $("add-text").value = "";
      renderAdd();
      renderHand();
      openSheet("dlg-add");
      $("add-text").focus();
    }

    // Something they filed or typed before says what it is this time.
    function knownCat(desc) {
      var k = desc.toLowerCase();
      if (state.rules[k]) return state.rules[k];
      for (var i = state.hand.length - 1; i >= 0; i--) if (state.hand[i].desc.toLowerCase() === k && state.hand[i].cat !== "uncategorized") return state.hand[i].cat;
      return null;
    }

    function parsed() {
      var p = P.parse($("add-text").value, { today: app.today(), people: state.people, dayFirst: app.dayFirst(), known: knownCat });
      if (draftAdd.cat) { p.cat = draftAdd.cat; p.sign = p.cat === "income" ? 1 : p.income || p.sign > 0 && !/refund|return|back/i.test(p.desc) ? -1 : p.sign; p.picked = true; }
      if (draftAdd.who !== null) { p.who = draftAdd.who; p.newWho = ""; }
      if (draftAdd.date !== null) p.date = draftAdd.date;
      return p;
    }

    function renderAdd() {
      var p = parsed(), ok = p.amount > 0;
      $("add-ok").disabled = !ok;
      var sum = $("add-sum");
      clear(sum);
      if (ok) {
        el("strong", null, sum, (p.sign > 0 ? "+" : "") + money(p.amount));
        add(sum, " " + (p.sign > 0 && p.cat !== "income" ? "back from " : p.cat === "income" ? "in: " : "on ") + (p.desc || catName(p.cat)));
      } else add(sum, $("add-text").value.trim() ? "How much was it?" : "Try “ramen 18”, “gas 40 yesterday” or “" + (state.people.length ? "socks 12 " + state.people[0].name.toLowerCase() : "lego 35 #gifts") + "”.");

      var cat = $("add-cat");
      if (!cat.options.length) C.list.forEach(function (c) {
        if (c.kind === "transfer") return;
        el("option", null, cat, c.icon + " " + c.name).value = c.id;
      });
      cat.value = p.cat;
      var who = $("add-who");
      $("add-who-wrap").hidden = !state.people.length && !p.newWho;
      clear(who);
      el("option", null, who, "Together").value = "";
      state.people.forEach(function (x) { el("option", null, who, x.name).value = x.id; });
      if (p.newWho) el("option", null, who, p.newWho + " (new)").value = "_new";
      who.value = p.newWho ? "_new" : p.who || "";
      $("add-date").value = F.isoOf(p.date);
      $("add-date").max = F.isoOf(app.today());

      var fx = $("add-effect"), text = "", bad = false;
      if (ok && p.sign < 0 && A.keyOf(p.date, "month") === nowKey() && (hasPlan() || draft())) {
        var r = report(nowKey()), e = r.envelopes.filter(function (x) { return x.cat === p.cat && x.has; })[0];
        var pot = r.pots[P.groupOf(p.cat, r.version)], left = (e ? e.free : pot.left) - p.amount;
        bad = left < -0.5;
        text = (e ? catName(p.cat) : P.GROUP[pot.id].name) + (bad ? " will be " + moneyR(-left) + " over." : " will have " + moneyR(Math.max(0, left)) + " left.");
      }
      clear(fx);
      if (bad) warn(fx);
      add(fx, text);
      fx.className = "add-effect" + (bad ? " is-bad" : "");
    }

    function submitAdd() {
      var p = parsed();
      if (!(p.amount > 0)) { $("add-text").focus(); return; }
      var who = p.who;
      if (p.newWho) who = addPerson(p.newWho).id;
      var h = { id: "h" + app.newId(), date: p.date, amount: Math.round(p.amount * p.sign * 100) / 100, desc: p.desc || catName(p.cat), cat: p.cat };
      if (who !== null) h.who = who || "ours";
      state.hand.push(h);
      app.reload();
      $("add-text").value = "";
      draftAdd = { cat: null, who: null, date: null };
      renderAdd();
      renderHand();
      $("add-done").textContent = "Added " + h.desc + ", " + money(Math.abs(h.amount)) + ".";
      $("add-text").focus();
    }

    function renderHand() {
      var host = $("add-list"), list = state.hand.slice().sort(function (a, b) { return b.date - a.date || (a.id < b.id ? 1 : -1); });
      $("add-list-wrap").hidden = !list.length;
      clear(host);
      var pairs = app.pairs();
      list.slice(0, 30).forEach(function (h) {
        var li = el("li", null, host), t = pairs[h.id];
        hide(el("span", "rec-icon", li, catIcon(h.cat)));
        var mid = el("span", "env-mid", li);
        el("span", "env-name", mid, h.desc);
        var who = h.who && person(h.who);
        el("span", "env-sub", mid, dayName(h.date) + (who ? " · " + who.name : "") + (t ? " · on your statement as " + t.merchant : ""));
        el("span", "coming-amount", li, (h.amount > 0 ? "+" : "") + money(Math.abs(h.amount)));
        if (t) {
          button("tool", li, "Not the same", function () { delete h.same; (h.not || (h.not = [])).push(t.id); app.reload(); renderHand(); })
            .setAttribute("aria-label", h.desc + " is not the same purchase as " + t.merchant);
        } else {
          button("tool", li, "Remove", function () {
            state.hand = state.hand.filter(function (x) { return x !== h; });
            app.reload();
            renderHand();
            app.toast(h.desc + " is removed.", "Undo", function () { state.hand.push(h); app.reload(); if ($("dlg-add").open) renderHand(); });
          }).setAttribute("aria-label", "Remove " + h.desc);
        }
      });
    }

    /* ════════════════════════════════════════════════════════════════
       Us
       ════════════════════════════════════════════════════════════════ */
    function addPerson(name) {
      var p = { id: "p" + app.newId(), name: name, pocket: 0 };
      state.people.push(p);
      return p;
    }

    // Spending in a month per person ("" is together), by category and pot.
    function spentBy(r) {
      var out = {};
      [""].concat(state.people.map(function (p) { return p.id; })).forEach(function (id) { out[id] = { total: 0, needs: 0, wants: 0, cats: {} }; });
      state.all.forEach(function (t) {
        if (t.kind !== "expense" || t.date < r.from || t.date > r.to) return;
        var w = out[t.who] || out[""], g = P.groupOf(t.cat, r.version);
        w.total -= t.amount;
        w[g] -= t.amount;
        w.cats[t.cat] = (w.cats[t.cat] || 0) - t.amount;
      });
      return out;
    }

    function renderUs() {
      var host = $("tab-us"), key = ui.month === null ? nowKey() : ui.month;
      clear(host);
      if (ui.who !== "all" && ui.who !== "" && !person(ui.who)) ui.who = "all";
      if (!state.people.length) { usStart(host); return; }
      var r = report(key), by = spentBy(r);
      var head = el("div", "tab-head", host);
      el("h2", "tab-title", head, "Us");
      el("span", "tab-sub", head, moneyR(r.spent) + " spent in " + monthName(key));
      monthNav(head, key, firstMonth(), nowKey(), function (k) { ui.month = k === nowKey() ? null : k; renderUs(); });

      var bar = el("div", "who-tabs", host);
      var opts = [["all", "Everyone"], ["", "Together"]].concat(state.people.map(function (p) { return [p.id, p.name]; }));
      segment(bar, "Whose spending", opts, ui.who, function (x) { ui.who = x; keepFocus(renderUs, "#tab-us .who-tabs [aria-checked=true]"); });
      button("tool", bar, "+ Person", function () { openPerson(null); });

      var grid = el("div", "plan-grid", host), left = el("div", "plan-col", grid), right = el("div", "plan-col", grid);
      if (ui.who === "all") {
        whoSpent(left, r, by);
        pocket(left, r, by, state.people);
        whoPaid(left, by);
        cards(right);
      } else {
        onePerson(left, r, by[ui.who]);
        if (ui.who) pocket(left, r, by, [person(ui.who)]);
      }
      recent(right, r);
    }

    // Redraw, then put the focus back on what replaced the old button.
    function keepFocus(fn, selector) {
      fn();
      var n = document.querySelector(selector);
      if (n) n.focus();
    }

    function usStart(host) {
      var c = card(host, "plan-start");
      el("h3", "plan-start-title", c, "Who's in the household?");
      el("p", "card-sub", c, "Add everyone who spends, kids too. Then you can see who bought what, whose card pays for what, and give out pocket money. Everyone sees everything.");
      var form = el("form", "plan-start-form", c);
      var lab = el("label", "sr-only", form, "Names, separated by commas");
      lab.htmlFor = "us-names";
      var input = el("input", "text-input big-input", form);
      input.id = "us-names";
      input.placeholder = "Mia, Leo, Kai";
      input.autocomplete = "off";
      el("button", "btn btn-pink", form, "Add them").type = "submit";
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var names = input.value.split(/,|&|\band\b|\n/i).map(function (n) { return n.trim().slice(0, 24); }).filter(Boolean).slice(0, 8);
        if (!names.length) { input.focus(); return; }
        names.forEach(addPerson);
        app.changed();
        app.askToKeep();
      });
    }

    function whoSpent(host, r, by) {
      var c = card(host, "who-spent", "Who spent what");
      var ids = state.people.map(function (p) { return p.id; }).concat([""]).filter(function (id) { return id || by[id].total > 0; });
      var total = ids.reduce(function (s, id) { return s + Math.max(0, by[id].total); }, 0);
      if (!(total > 0)) { el("p", "card-sub", c, "Nothing spent in " + monthName(r.key) + " yet."); return; }
      stack(c, ids, by, "total", total);
      var ul = el("ul", "who-list", c);
      ids.forEach(function (id) {
        var w = by[id], li = el("li", null, ul);
        var b = button("env", li, null, function () { ui.who = id; keepFocus(renderUs, "#tab-us .who-tabs [aria-checked=true]"); });
        avatar(b, id);
        var mid = el("span", "env-mid", b), top = Object.keys(w.cats).sort(function (x, y) { return w.cats[y] - w.cats[x]; }).slice(0, 2);
        el("span", "env-name", mid, id ? person(id).name : "Together");
        el("span", "env-sub", mid, w.total > 0 ? "Mostly " + top.map(function (x) { return lower(C.byId[x].short); }).join(" and ") : "Nothing yet");
        el("span", "coming-amount", b, moneyR(Math.max(0, w.total)));
      });
    }

    function stack(parent, ids, by, key, total) {
      var bar = el("div", "who-bar", parent);
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", ids.map(function (id) { return (id ? person(id).name : "Together") + " " + moneyR(Math.max(0, by[id][key])); }).join(", "));
      ids.forEach(function (id) {
        if (!(by[id][key] > 0)) return;
        var s = el("span", null, bar);
        s.style.flexGrow = by[id][key] / total;
        s.style.background = personColor(id);
        s.title = (id ? person(id).name : "Together") + ": " + moneyR(by[id][key]);
      });
    }

    function whoPaid(host, by) {
      var ids = state.people.map(function (p) { return p.id; }).filter(function (id) { return by[id].needs > 0; });
      if (ids.length < 2) return;
      var total = ids.reduce(function (s, id) { return s + by[id].needs; }, 0);
      var c = card(host, "who-paid", "Who paid for the needs", "Food, bills and getting around, by whose purchase it was");
      stack(c, ids, by, "needs", total);
      var p = el("ul", "legend", c);
      ids.forEach(function (id) {
        var li = el("li", null, p);
        hide(el("span", "key", li)).style.background = personColor(id);
        add(li, person(id).name + " " + moneyR(by[id].needs));
      });
    }

    function pocket(host, r, by, people) {
      var list = people.filter(function (p) { return p.pocket > 0; });
      if (!list.length) {
        if (people.length === 1) {
          var c0 = card(host, "pocket", "Pocket money", "A monthly amount for " + people[0].name + "'s own wants.");
          button("tool", c0.tools, "Set it", function () { openPerson(people[0].id); });
        }
        return;
      }
      var c = card(host, "pocket", "Pocket money", "What each one spends on wants, out of a monthly amount");
      var ul = el("ul", "env-list", c);
      list.forEach(function (p) {
        var used = Math.max(0, by[p.id].wants), left = p.pocket - used, li = el("li", null, ul);
        var b = button("env", li, null, function () { openPerson(p.id); });
        ring(b, used / p.pocket, personColor(p.id), p.name.charAt(0).toUpperCase(), left < -0.5);
        var mid = el("span", "env-mid", b);
        el("span", "env-name", mid, p.name);
        el("span", "env-sub", mid, moneyR(used) + " of " + moneyR(p.pocket) + (r.running ? " · " + plural(r.daysLeft, "day") + " to go" : ""));
        var s = el("span", "env-status" + (left < -0.5 ? " is-bad" : ""), b);
        if (left < -0.5) warn(s);
        el("span", null, s, moneyR(Math.abs(left)) + (left < -0.5 ? " over" : " left"));
      });
    }

    function cards(host) {
      var accounts = app.accounts();
      if (!accounts.length) return;
      var c = card(host, "whose-card", "Whose card is it?", "Purchases on it count as theirs, unless you say otherwise");
      accounts.forEach(function (a) {
        var l = el("label", "card-row", c);
        el("span", null, l, a);
        var s = el("select", null, l);
        el("option", null, s, "Everyone's").value = "";
        state.people.forEach(function (p) { el("option", null, s, p.name).value = p.id; });
        s.value = state.who.accounts[a] || "";
        s.addEventListener("change", function () {
          if (s.value) state.who.accounts[a] = s.value; else delete state.who.accounts[a];
          app.changed();
        });
      });
    }

    function onePerson(host, r, w) {
      var p = person(ui.who), name = p ? p.name : "Together";
      var c = card(host, "one-person", name, p ? "Everything " + name + " bought" : "Bought for everyone, or not anyone's yet");
      if (p) button("tool", c.tools, "Edit", function () { openPerson(p.id); });
      var big = el("p", "hero-main", c);
      el("span", "hero-num is-mid", big, whole(Math.max(0, w.total)));
      el("span", "hero-unit", big, "in " + monthName(r.key));
      var cats = Object.keys(w.cats).filter(function (x) { return w.cats[x] > 0; }).sort(function (a, b) { return w.cats[b] - w.cats[a]; }).slice(0, 7);
      if (!cats.length) { el("p", "card-sub", c, p ? "Nothing yet. Put " + name + "'s name after a purchase when you add it, or tap a purchase to say it was " + name + "'s." : "Nothing yet."); return; }
      var ul = el("ul", "bars", c);
      cats.forEach(function (x) {
        var li = el("li", null, ul), line = el("span", "pot-line", li);
        el("span", null, line, catIcon(x) + " " + catName(x));
        el("strong", null, line, moneyR(w.cats[x]));
        meter(li, w.cats[x] / w.cats[cats[0]], personColor(ui.who));
      });
    }

    function recent(host, r) {
      var list = state.all.filter(function (t) {
        return t.kind === "expense" && t.date >= r.from && t.date <= r.to && (ui.who === "all" || t.who === ui.who);
      });
      if (!list.length) return;
      var c = card(host, "recent", "Latest", "Tap one to say whose it was");
      var ul = el("ul", "recent-list", c), n = ui.more ? 60 : 9;
      list.slice(0, n).forEach(function (t) {
        var li = el("li", null, ul);
        var b = button("env", li, null, function () { app.openCatPop(t, b); });
        b.setAttribute("aria-haspopup", "dialog");
        hide(el("span", "rec-icon", b, catIcon(t.cat)));
        var mid = el("span", "env-mid", b);
        el("span", "env-name", mid, t.merchant);
        el("span", "env-sub", mid, dayName(t.date) + " · " + (t.who ? person(t.who).name : "Together"));
        el("span", "coming-amount", b, (t.amount > 0 ? "+" : "") + money(Math.abs(t.amount)));
        avatar(b, t.who, "is-small");
      });
      if (list.length > 9) button("link-btn", c, ui.more ? "Show fewer" : "Show more", function () { ui.more = !ui.more; renderUs(); });
    }

    function openPerson(id) {
      var p = person(id), host = $("person-body"), name = p ? p.name : "", pocketMoney = p ? p.pocket || 0 : 0;
      clear(host);
      $("person-title").textContent = p ? p.name : "Add a person";
      var l = el("label", "field", host);
      el("span", null, l, "Name");
      var input = el("input", "text-input", l);
      input.value = name;
      input.maxLength = 24;
      input.autocomplete = "off";
      input.addEventListener("input", function () { name = input.value.trim(); ok.disabled = !name; });
      var row = el("div", "split-income", host);
      el("span", "split-label", row, "Pocket money a month (0 for none)");
      stepper(row, "pocket money", function () { return pocketMoney; }, function (n) { pocketMoney = n; });
      el("p", "pot-note", host, "It keeps count of what they spend on wants. It doesn't take money out of the plan twice.");
      var acts = el("div", "sheet-actions sheet-actions-row", host);
      if (p) button("tool", acts, "Remove", function () {
        var before = JSON.stringify({ people: state.people, who: state.who, hand: state.hand });
        $("dlg-person").close();
        state.people = state.people.filter(function (x) { return x !== p; });
        ["txns", "merchants", "accounts"].forEach(function (k) {
          for (var x in state.who[k]) if (state.who[k][x] === p.id) delete state.who[k][x];
        });
        state.hand.forEach(function (h) { if (h.who === p.id) delete h.who; });
        app.reload();
        app.toast(p.name + " is removed. Their purchases count as shared now.", "Undo", function () {
          var o = JSON.parse(before);
          state.people = o.people; state.who = o.who; state.hand = o.hand;
          app.reload();
        });
      });
      el("span", "spacer", acts);
      var ok = button("btn btn-pink", acts, "Save", function () {
        $("dlg-person").close();
        var x = p || addPerson(name);
        x.name = name;
        x.pocket = pocketMoney;
        app.changed();
        app.askToKeep();
      });
      ok.disabled = !name;
      openSheet("dlg-person");
      if (!p) input.focus();
    }

    /* ════════════════════════════════════════════════════════════════
       Wrapped
       ════════════════════════════════════════════════════════════════ */
    function tone() { return state.prefs.tone || "hype"; }

    function say(hype, roast, facts) { return tone() === "roast" ? roast : tone() === "facts" ? facts : hype; }

    function countWord(n) { return NUMBER_WORDS[n] || String(n); }

    function slides(w, r) {
      var out = [], month = monthName(w.key), diff = w.usual ? (w.spent - w.usual) / w.usual : null, pct = diff === null ? 0 : Math.round(Math.abs(diff) * 100);
      out.push({
        label: month + " in one number", big: moneyR(w.spent),
        title: diff === null ? "That's what " + month + " cost." :
          pct < 4 ? say("Steady as ever.", "Exactly as predictable as last time.", "About the same as usual.") :
            diff < 0 ? say(pct + "% less than usual. Look at you.", pct + "% less than usual. Who are you?", pct + "% less than your usual month.") :
              say(pct + "% more than usual. It happens.", pct + "% more than usual. Who had the card?", pct + "% more than your usual month."),
        text: plural(w.count, "purchase") + (w.usual ? ", against " + moneyR(w.usual) + " in a usual month." : ".")
      });
      if (w.ranked.length) {
        var top = w.ranked[0], name = C.byId[top.cat].short;
        out.push({
          label: "The main character", big: moneyR(top.spent), icon: catIcon(top.cat),
          title: say(name + " was the main character.", name + " ran this month like it pays rent.", name + " was the biggest, bills aside."),
          text: w.spot ? w.spot.name + ": " + (w.spot.count === 2 ? "twice" : lower(countWord(w.spot.count)) + " times") + ", " + moneyR(w.spot.total) + "." : "",
          bars: w.ranked.slice(0, 4)
        });
      }
      if (w.biggest) {
        out.push({
          label: "The big one", big: moneyR(w.biggest.amount), icon: catIcon(w.biggest.cat),
          title: say(w.biggest.name + " had its moment.", w.biggest.name + ". We need to talk.", w.biggest.name + " was the largest purchase."),
          text: "On " + A.formatDay(w.biggest.date, { weekday: "long", month: "long", day: "numeric" }) + "."
        });
      }
      if (state.people.length > 1) {
        var by = spentBy(r), ids = state.people.map(function (p) { return p.id; }).filter(function (id) { return by[id].wants > 0; })
          .sort(function (a, b) { return by[b].wants - by[a].wants; });
        if (ids.length > 1) {
          var first = person(ids[0]).name;
          out.push({
            label: "Who had the fun", big: moneyR(by[ids[0]].wants), icon: "👑",
            title: say(first + " knows how to live.", first + ", the group chat has questions.", first + " spent the most on wants."),
            text: "Wants only. The shared shopping doesn't count against anyone.", people: ids.map(function (id) { return { id: id, value: by[id].wants }; })
          });
        }
      }
      var q = w.quiet, n = countWord(q.count);
      out.push({
        label: "No-spend days", big: String(q.count), quiet: q,
        title: q.count ? say(n + (q.count === 1 ? " day" : " days") + ", nothing spent.", q.count < 5 ? n + ". Out of " + q.days.length + "." : n + " whole days. Touching grass is free.", n + " " + (q.count === 1 ? "day" : "days") + " without a purchase.")
          : say("A busy one, every single day.", "Not one. Impressive, in a way.", "No days without a purchase."),
        text: q.best > 1 ? "Best streak: " + lower(countWord(q.best)) + " in a row, " + dayName(q.bestFrom) + " to " + dayName(q.bestTo) + "." : "Bills don't count against you."
      });
      var beat = w.kept >= w.goal && w.goal > 0;
      out.push({
        label: "The verdict", big: (w.kept < 0 ? "−" : "") + moneyR(Math.abs(w.kept)), icon: beat ? "🏆" : w.kept >= 0 ? "🐷" : "🫠", cheer: beat,
        title: beat ? say("You beat the plan.", "Fine. That was actually good.", "More kept than planned.") :
          w.kept >= 0 ? say("You kept some of it. That counts.", "The plan said " + moneyR(w.goal) + ". Cute.", "Kept, against a plan of " + moneyR(w.goal) + ".") :
            say("Rough one. The next starts at zero.", "You out-spent your own pay. Bold.", "More went out than came in."),
        text: (w.envelopes ? w.fine + " of " + w.envelopes + " envelopes stayed inside their limit." : "") + (w.worst ? " " + C.byId[w.worst.cat].short + " missed by the most: " + moneyR(w.worst.over) + "." : "")
      });
      return out;
    }

    function renderWrapped() {
      var host = $("tab-wrapped"), data = app.data();
      clear(host);
      var keys = [];
      if (data) for (var k = A.keyOf(data.from, "month"); k <= Math.min(nowKey(), A.keyOf(data.to, "month")); k++) keys.push(k);
      var totals = {};
      state.all.forEach(function (t) { if (t.kind === "expense") { var m = A.keyOf(t.date, "month"); totals[m] = (totals[m] || 0) - t.amount; } });
      keys = keys.filter(function (x) { return totals[x] > 0; });
      if (!keys.length) {
        var c0 = card(host, "plan-start");
        el("h3", "plan-start-title", c0, "Nothing to wrap yet");
        el("p", "card-sub", c0, "Once a month has some spending in it, its story shows up here.");
        return;
      }
      // The last finished month, unless they picked one.
      var key = ui.wrap;
      if (keys.indexOf(key) < 0) {
        var done = keys.filter(function (x) { return x < nowKey(); });
        key = done.length ? done[done.length - 1] : keys[keys.length - 1];
      }
      ui.wrap = key;
      var r = report(key), last = Math.min(data.to, app.today());
      var w = P.wrapped({ report: r, txns: state.all, data: data, recurring: app.recurring(), last: last });
      var list = slides(w, r);
      ui.slide = Math.max(0, Math.min(ui.slide, list.length - 1));

      var head = el("div", "tab-head", host);
      el("h2", "tab-title", head, monthName(key) + " Wrapped");
      if (key === nowKey()) el("span", "tab-sub", head, "so far");
      segment(head, "How should it talk to you?", [["hype", "Hype me"], ["roast", "Roast me"], ["facts", "Just facts"]], tone(), function (x) {
        state.prefs.tone = x;
        app.save();
        keepFocus(renderWrapped, "#tab-wrapped .tab-head [aria-checked=true]");
      }).classList.add("tone");

      var grid = el("div", "wrap-grid", host);
      story(el("div", null, grid), list);
      past(grid, keys, key);
    }

    function story(host, list) {
      clear(host);
      var s = list[ui.slide], c = el("section", "card story", host);
      c.tabIndex = 0;
      c.setAttribute("aria-roledescription", "story");
      c.setAttribute("aria-label", "Slide " + (ui.slide + 1) + " of " + list.length);
      var prog = hide(el("div", "story-progress", c));
      list.forEach(function (x, i) { el("i", i <= ui.slide ? "is-on" : null, prog); });
      var body = el("div", "story-body", c);
      body.setAttribute("aria-live", "polite");
      el("p", "story-label", body, s.label);
      if (s.icon) hide(el("p", "story-icon", body, s.icon));
      el("p", "story-big", body, s.big);
      el("h3", "story-title", body, s.title);
      if (s.text) el("p", "story-text", body, s.text);
      if (s.bars) {
        var ul = el("ul", "bars", body);
        s.bars.forEach(function (b) {
          var li = el("li", null, ul), line = el("span", "pot-line", li);
          el("span", null, line, catIcon(b.cat) + " " + C.byId[b.cat].short);
          el("strong", null, line, moneyR(b.spent));
          meter(li, b.spent / s.bars[0].spent, "var(--accent)");
        });
      }
      if (s.people) {
        var pl = el("ul", "bars", body);
        s.people.forEach(function (x) {
          var li = el("li", null, pl), line = el("span", "pot-line", li);
          el("span", null, line, person(x.id).name);
          el("strong", null, line, moneyR(x.value));
          meter(li, x.value / s.people[0].value, personColor(x.id));
        });
      }
      if (s.quiet) quietGrid(body, s.quiet);
      var nav = el("div", "story-nav", c);
      function go(d, focus) {
        var to = ui.slide + d;
        if (to < 0) return;
        ui.slide = to >= list.length ? 0 : to;
        story(host, list);
        var n = host.querySelector(focus);
        if (n) n.focus();
      }
      var back = button("btn btn-ghost", nav, "Back", function () { go(-1, ".story-back"); });
      back.className += " story-back";
      back.disabled = ui.slide === 0;
      var next = button("btn btn-pink", nav, ui.slide === list.length - 1 ? "Watch again" : "Next", function () { go(1, ".story-next"); });
      next.className += " story-next";
      c.addEventListener("keydown", function (e) {
        if (e.target !== c) return;
        if (e.key === "ArrowRight") { e.preventDefault(); go(1, ".story"); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1, ".story"); }
      });
      if (s.cheer) burst(c);
    }

    function past(host, keys, now) {
      var c = card(host, "past", "Every month", "Pick one to wrap it");
      var ul = el("ul", "past-list", c);
      keys.slice().reverse().slice(0, 15).forEach(function (k) {
        var r = report(k), kept = r.pots.savings.kept, li = el("li", null, ul);
        var b = button("env" + (k === now ? " is-on" : ""), li, null, function () { ui.wrap = k; ui.slide = 0; keepFocus(renderWrapped, "#tab-wrapped .past .is-on"); });
        b.setAttribute("aria-pressed", k === now ? "true" : "false");
        var mid = el("span", "env-mid", b);
        el("span", "env-name", mid, A.periodLabel(k, "month", true));
        el("span", "env-sub", mid, moneyR(r.spent) + " spent" + (k === nowKey() ? " so far" : ""));
        if (k < nowKey()) el("span", "env-status" + (kept < 0 ? " is-bad" : " is-good"), b, moneyR(Math.abs(kept)) + (kept < 0 ? " over" : " kept"));
      });
    }

    /* ── Wiring ────────────────────────────────────────────────────── */
    $("add-form").addEventListener("submit", function (e) { e.preventDefault(); submitAdd(); });
    $("add-text").addEventListener("input", function () {
      $("add-done").textContent = "";
      if (!this.value.trim()) draftAdd = { cat: null, who: null, date: null };
      renderAdd();
    });
    $("add-cat").addEventListener("change", function () { draftAdd.cat = this.value; renderAdd(); });
    $("add-who").addEventListener("change", function () { draftAdd.who = this.value === "_new" ? null : this.value; renderAdd(); });
    $("add-date").addEventListener("change", function () {
      var p = this.value.split("-"), d = F.dayOf(+p[0], +p[1], +p[2]);
      draftAdd.date = d === null || d > app.today() ? null : d;
      renderAdd();
    });
    $("dlg-add").addEventListener("close", function () { if (state.hand.length) app.askToKeep(); });

    return {
      // Things only fly in when a tab opens, not each time a number changes.
      render: function (tab, fresh) {
        var host = $("tab-" + tab);
        host.classList.toggle("is-still", !fresh);
        if (fresh) setTimeout(function () { host.classList.add("is-still"); }, 900);
        if (tab === "plan") renderPlan();
        else if (tab === "us") renderUs();
        else if (tab === "wrapped") renderWrapped();
      },
      reset: function () { ui = { month: null, who: "all", all: false, wrap: null, slide: 0 }; },
      hasPlan: hasPlan,
      report: report,
      openAdd: openAdd,
      openSplit: openSplit,
      avatar: avatar,
      person: person,
      move: move
    };
  };
})(window.SpendscapeKit = window.SpendscapeKit || {});
