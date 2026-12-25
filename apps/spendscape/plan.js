/* ── Spendscape · plan ───────────────────────────────────────────────────
   The maths behind the budget planner. Pure functions over the same
   resolved transactions analysis.js works on; planview.js draws it.

   A plan gives a month's income three jobs:

     needs     home, food, bills
     wants     everything that is nice to have
     savings   what is kept

   Needs and Wants can be split further into envelopes, one per spending
   category. An envelope has a kind, which decides what its money is for:

     everyday  spent bit by bit; counts towards "safe to spend"
     bills     held back for bills that are due
     saveup    irregular things (travel, gifts): what is left at the end of
               a month carries over to the next

   Savings can be split into goals. Plans are kept per month they were
   changed in, { months: { monthKey: version }, moves, put }, so changing
   December's plan leaves November's as it was. A version is

     { income, split: { needs, wants, savings },
       limits: { cat: amount }, kinds: { cat: kind }, groups: { cat: group },
       goals: [{ id, name, icon, monthly, target, have }] }

   Month keys are analysis.js's: year * 12 + month - 1.                   */
(function (kit) {
  "use strict";

  var A = kit.analysis, C = kit.categories, F = kit.formats;

  // The three colours passed the colour-vision and contrast checks
  // together on the card surface.
  var GROUPS = [
    { id: "needs", name: "Needs", color: "#9085e9", what: "Home, food, bills" },
    { id: "wants", name: "Wants", color: "#d95926", what: "Fun, food out, treats" },
    { id: "savings", name: "Savings", color: "#199e70", what: "Goals and rainy days" }
  ];
  var GROUP = {};
  GROUPS.forEach(function (g) { GROUP[g.id] = g; });

  var NEEDS = { housing: 1, groceries: 1, transport: 1, utilities: 1, health: 1, insurance: 1, education: 1, pets: 1, fees: 1, taxes: 1 };
  var BILLS = { housing: 1, utilities: 1, insurance: 1, education: 1, fees: 1, taxes: 1 };
  var SAVEUP = { travel: 1, gifts: 1 };

  var SPLITS = [
    { id: "503020", name: "50 / 30 / 20", needs: 50, wants: 30, savings: 20 },
    { id: "hard", name: "Save hard", needs: 50, wants: 15, savings: 35 }
  ];

  function round2(v) { return Math.round(v * 100) / 100; }

  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function empty() { return { months: {}, moves: {}, put: {} }; }

  function isEmpty(plan) {
    if (!plan) return true;
    for (var k in plan.months) return false;
    return true;
  }

  function groupOf(cat, v) {
    return v && v.groups && v.groups[cat] || (NEEDS[cat] ? "needs" : "wants");
  }

  function kindOf(cat, v) {
    return v && v.kinds && v.kinds[cat] || (BILLS[cat] ? "bills" : SAVEUP[cat] ? "saveup" : "everyday");
  }

  /* ── Round numbers ───────────────────────────────────────────────────
     Budgets are round: 437 of groceries becomes 450. Bills keep closer to
     what they really are. Scaled by size, so it works in yen too. */
  function nice(v, fine) {
    if (!(v > 0)) return 0;
    var mag = Math.pow(10, Math.floor(Math.log(v) / Math.LN10 + 1e-9));
    var step = fine ? mag / 20 : mag / (v / mag >= 5 ? 10 : 4);
    if (mag >= 10 && mag < 100) step = 5;
    step = Math.max(step, mag >= 10 ? 1 : 0.5);
    return round2(Math.ceil(v / step - 1e-6) * step);
  }

  // How far one tap of a − / + button moves an amount.
  function stepFor(v) {
    if (!(v > 0)) return 5;
    var mag = Math.pow(10, Math.floor(Math.log(v) / Math.LN10 + 1e-9));
    return Math.max(1, mag / 20);
  }

  /* ── Versions ────────────────────────────────────────────────────── */
  function versionKeys(plan) {
    return Object.keys(plan.months).map(Number).sort(function (a, b) { return a - b; });
  }

  // The plan in force in a month: the latest made up to then. A month from
  // before the first plan is measured against that first one.
  function versionFor(plan, key) {
    var keys = versionKeys(plan), best = null;
    keys.forEach(function (k) { if (k <= key || best === null) best = k; });
    return best === null ? null : plan.months[best];
  }

  function firstKey(plan) {
    var keys = versionKeys(plan);
    return keys.length ? keys[0] : null;
  }

  // Change the plan from a month on.
  function edit(plan, key, version) {
    plan.months[key] = copy(version);
    return plan;
  }

  function emptyVersion() {
    return { income: 0, split: { needs: 0, wants: 0, savings: 0 }, limits: {}, kinds: {}, groups: {}, goals: [] };
  }

  /* ── Reading the past ────────────────────────────────────────────── */
  var TO_SAVINGS = /\bsav(ings?)?\b|fidelity|vanguard|schwab|robinhood|wealthfront|betterment|acorns|\bstash\b|moneybox|trading 212|etoro|\binvest|brokerage|\bira\b|401k|\bisa\b|pension|emergency fund|rainy day/i;

  // Money moved to savings or investments rather than between everyday
  // accounts or to a card.
  function isSaving(t) {
    return t.kind === "transfer" && TO_SAVINGS.test(t.desc + " " + (t.memo || ""));
  }

  function byMonth(txns) {
    var out = {};
    txns.forEach(function (t) {
      var k = A.keyOf(t.date, "month");
      var m = out[k] || (out[k] = { cats: {}, spent: 0, income: 0, saved: 0, count: 0 });
      if (t.kind === "expense") {
        m.cats[t.cat] = (m.cats[t.cat] || 0) - t.amount;
        m.spent -= t.amount;
        m.count++;
      } else if (t.kind === "income") m.income += t.amount;
      else if (isSaving(t)) m.saved -= t.amount;
    });
    return out;
  }

  // The last `n` months the statements cover from end to end, oldest first.
  function fullMonths(data, before, n) {
    var out = [];
    if (!data) return out;
    for (var k = before - 1; out.length < n && A.endOf(k, "month") >= data.from; k--) {
      if (A.startOf(k, "month") >= data.from - 4 && A.endOf(k, "month") <= data.to + 4) out.unshift(k);
    }
    return out;
  }

  function mean(a) {
    return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : 0;
  }

  /* A first plan, from what usually happens: each category's average
     month becomes its envelope, and whatever income is left is savings.
     Pay is the middle month's, so one tax refund doesn't inflate it. */
  function suggest(txns, data, key) {
    var months = byMonth(txns);
    var year = fullMonths(data, key, 12);
    var v = emptyVersion();
    var scale = 1;
    if (!year.length) {
      // Less than a full month: scale up what there is, if it says anything.
      if (!data || data.to - data.from < 13) return null;
      var merged = { cats: {}, income: 0 };
      Object.keys(months).forEach(function (k) {
        for (var c in months[k].cats) merged.cats[c] = (merged.cats[c] || 0) + months[k].cats[c];
        merged.income += months[k].income;
      });
      months = { x: merged };
      year = ["x"];
      scale = Math.min(2, Math.max(1, 30.4375 / (data.to - data.from + 1)));
    }
    var zero = { cats: {}, income: 0 };
    var row = function (k) { return months[k] || zero; };
    var half = year.slice(-6);
    var cats = {}, small = {};
    year.forEach(function (k) { for (var c in row(k).cats) cats[c] = true; });
    Object.keys(cats).forEach(function (c) {
      var all = year.map(function (k) { return Math.max(0, row(k).cats[c] || 0); });
      var last = half.map(function (k) { return Math.max(0, row(k).cats[c] || 0); });
      var hits = last.filter(function (x) { return x > 0; }).length;
      var kind = kindOf(c);
      // Something that shows up now and then is better saved up for.
      if (kind === "everyday" && c !== "uncategorized" && half.length >= 4 && hits <= half.length / 2) kind = "saveup";
      var usual = (kind === "saveup" || hits <= half.length / 2 ? mean(all) : mean(last)) * scale;
      var amount = nice(usual, kind === "bills");
      if (!(usual > 0)) return;
      v.split[groupOf(c)] = round2(v.split[groupOf(c)] + amount);
      small[c] = amount;
      if (kind !== kindOf(c)) v.kinds[c] = kind;
    });
    // Odds and ends stay loose in their pot rather than getting an envelope.
    var all = v.split.needs + v.split.wants;
    Object.keys(small).forEach(function (c) {
      if (c !== "uncategorized" && small[c] >= all * 0.0025) v.limits[c] = small[c];
      else delete v.kinds[c];
    });
    var pay = half.map(function (k) { return Math.max(0, row(k).income); });
    var usualPay = A.median(pay) * scale, step = usualPay >= 1000 ? stepFor(usualPay) / 5 : 1;
    v.income = Math.floor(usualPay / step) * step;
    if (!(v.income > 0)) {
      v.income = round2(v.split.needs + v.split.wants);
      v.noPay = true;
    }
    v.split.savings = Math.max(0, round2(v.income - v.split.needs - v.split.wants));
    v.basis = year[0] === "x" ? 0 : half.length;
    return v.income > 0 ? v : null;
  }

  // What a category came to in each of the last `n` full months.
  function history(txns, data, key, cat, n) {
    var months = byMonth(txns);
    return fullMonths(data, key, n).map(function (k) {
      return { key: k, value: Math.max(0, months[k] && months[k].cats[cat] || 0) };
    });
  }

  /* ── Bills still to come ─────────────────────────────────────────── */
  function sameDayNextMonth(day, months) {
    var p = F.ymd(day), k = p.y * 12 + p.m - 1 + months;
    var y = Math.floor(k / 12), m = (k % 12) + 1;
    for (var d = p.d; d > 27; d--) {
      var r = F.dayOf(y, m, d);
      if (r !== null) return r;
    }
    return F.dayOf(y, m, d);
  }

  var MONTHS_EVERY = { monthly: 1, quarterly: 3, yearly: 12 };

  /* Charges the regular payments should still make from `from` to `to`.
     `seen` is the last day the statements cover: a charge due before that
     which didn't come is not waited for, give or take a week. */
  function upcoming(recurring, from, to, seen, txns, version) {
    var out = [];
    recurring.forEach(function (r) {
      if (!r.active) return;
      // A steady weekly habit is everyday money, not a bill.
      if (!MONTHS_EVERY[r.cadence] && kindOf(r.cat, version) !== "bills") return;
      var d = r.last, n = 0;
      for (var i = 1; i < 60; i++) {
        d = MONTHS_EVERY[r.cadence] ? sameDayNextMonth(r.last, MONTHS_EVERY[r.cadence] * i) : r.last + Math.round(r.every * i);
        if (d > to) break;
        if (d < seen - 7 || d < from) continue;
        out.push({ key: r.key, name: r.name, cat: r.cat, amount: r.amount, varies: r.varies, date: d, due: d });
        if (++n > 5) break;
      }
    });
    // A bill the user already typed in is paid, whatever they called it.
    txns.forEach(function (t) {
      if (t.source !== "hand" || t.kind !== "expense" || t.date < from - 10 || t.date > to) return;
      for (var i = 0; i < out.length; i++) {
        var b = out[i];
        if (b.cat === t.cat && Math.abs(b.date - t.date) <= 10 && Math.abs(-t.amount - b.amount) <= b.amount * 0.15) {
          out.splice(i, 1);
          return;
        }
      }
    });
    return out.sort(function (a, b) { return a.date - b.date; });
  }

  /* ── One month ───────────────────────────────────────────────────── */
  function netMoves(plan, key) {
    var out = {};
    (plan.moves[key] || []).forEach(function (m) {
      out[m.from] = (out[m.from] || 0) - m.amount;
      out[m.to] = (out[m.to] || 0) + m.amount;
    });
    return out;
  }

  // What a saving-up envelope brings into a month: each month since the
  // plan began adds its amount less what was spent, never below zero.
  function carryInto(plan, key, cat, months, data) {
    var first = firstKey(plan), left = 0;
    if (first === null) return 0;
    for (var k = first; k < key; k++) {
      var v = versionFor(plan, k);
      if (!v || kindOf(cat, v) !== "saveup") { left = 0; continue; }
      // A month with no records at all says nothing about what was spent.
      if (!data || A.endOf(k, "month") < data.from) continue;
      var spent = months[k] && months[k].cats[cat] || 0;
      left = Math.max(0, left + (v.limits[cat] || 0) + (netMoves(plan, k)[cat] || 0) - spent);
    }
    return round2(left);
  }

  /* Everything the Plan tab shows for a month. opts: plan, version (the
     draft, when there is no plan yet), txns, data, recurring, key, today. */
  function month(opts) {
    var plan = opts.plan, key = opts.key, today = opts.today;
    var v = opts.version || versionFor(plan, key) || emptyVersion();
    var from = A.startOf(key, "month"), to = A.endOf(key, "month");
    var nowKey = A.keyOf(today, "month");
    var running = key === nowKey, finished = key < nowKey;
    var months = byMonth(opts.txns);
    var got = months[key] || { cats: {}, spent: 0, income: 0, saved: 0, count: 0 };
    var moves = netMoves(plan, key);
    var seen = opts.data ? opts.data.to : from - 1;
    var bills = running || key > nowKey
      ? upcoming(opts.recurring, running ? from : from, to, Math.max(seen, from - 1), opts.txns, v) : [];
    var due = {};
    bills.forEach(function (b) { due[b.cat] = (due[b.cat] || 0) + b.amount; });

    var cats = {};
    C.list.forEach(function (c) {
      if (c.kind !== "expense") return;
      if (v.limits[c.id] > 0 || Math.abs(got.cats[c.id] || 0) >= 0.005 || moves[c.id] || due[c.id]) cats[c.id] = true;
    });
    var out = {
      key: key, from: from, to: to, days: to - from + 1, running: running, finished: finished,
      daysLeft: running ? to - today + 1 : finished ? 0 : to - from + 1,
      version: v, count: got.count, spent: round2(got.spent), income: round2(got.income), planned: v.income,
      envelopes: [], bills: bills, pots: {}, seen: seen
    };
    var pots = { needs: null, wants: null };
    ["needs", "wants"].forEach(function (g) {
      pots[g] = { id: g, plan: v.split[g] || 0, carry: 0, spent: 0, due: 0, held: 0, given: 0 };
    });
    Object.keys(cats).forEach(function (c) {
      var g = groupOf(c, v), kind = kindOf(c, v), pot = pots[g];
      var limit = v.limits[c] || 0, has = limit > 0 || !!moves[c];
      var spent = round2(got.cats[c] || 0), toCome = round2(due[c] || 0);
      var carry = kind === "saveup" && has ? carryInto(plan, key, c, months, opts.data) : 0;
      var total = round2(limit + (moves[c] || 0) + carry);
      var e = {
        cat: c, group: g, kind: kind, limit: limit, moved: round2(moves[c] || 0), carry: carry, total: total, has: has,
        spent: spent, due: toCome, left: round2(total - spent), over: has ? Math.max(0, round2(spent - total)) : 0
      };
      e.free = round2(e.left - toCome);
      out.envelopes.push(e);
      pot.carry += carry;
      pot.spent += spent;
      pot.due += toCome;
      pot.given += limit;
      // What must not be spent on everyday things.
      if (!has || kind === "everyday") pot.held += toCome;
      else pot.held += Math.max(0, e.left, toCome);
    });
    out.envelopes.sort(function (a, b) {
      return (a.group < b.group ? -1 : a.group > b.group ? 1 : 0) || (b.has - a.has) || b.total - a.total || b.spent - a.spent;
    });

    var everyday = 0;
    ["needs", "wants"].forEach(function (g) {
      var p = pots[g];
      p.total = round2(p.plan + p.carry);
      p.spent = round2(p.spent);
      p.left = round2(p.total - p.spent);
      p.free = round2(p.left - p.held);
      p.spare = round2(p.plan - p.given);
      everyday += p.free;
      out.pots[g] = p;
    });

    // Savings: what was marked as moved, or what the statements show going
    // to savings, whichever is more: they describe the same money.
    var put = plan.put[key] || {}, marked = 0;
    out.goals = (v.goals || []).map(function (g) {
      var now = put[g.id] || 0, sofar = g.have || 0;
      marked += now;
      Object.keys(plan.put).forEach(function (k) { if (+k <= key) sofar += plan.put[k][g.id] || 0; });
      return { id: g.id, name: g.name, icon: g.icon, monthly: g.monthly, target: g.target || 0, put: now, saved: round2(sofar) };
    });
    var kept = round2((got.income > 0 ? got.income : v.income) - got.spent);
    out.pots.savings = {
      id: "savings", plan: v.split.savings || 0, moved: round2(Math.max(marked, got.saved, 0)), seen: round2(got.saved), marked: marked, kept: kept
    };
    out.unplanned = round2(v.income - v.split.needs - v.split.wants - v.split.savings);

    /* Safe to spend: what is left in Needs and Wants once bills to come,
       bill money and saving-up money are set aside, over the days left. */
    var budget = 0;
    out.envelopes.forEach(function (e) { if (e.has && e.kind !== "everyday") budget -= e.limit; });
    budget += (v.split.needs || 0) + (v.split.wants || 0);
    out.everyday = {
      left: round2(everyday),
      perDay: out.daysLeft ? round2(Math.max(0, everyday) / out.daysLeft) : 0,
      usual: round2(Math.max(0, budget) / out.days)
    };
    out.everyday.status = everyday < 0 ? "over" : out.everyday.perDay < out.everyday.usual * 0.6 ? "tight" : "good";
    out.over = out.envelopes.filter(function (e) { return e.over >= 1; }).sort(function (a, b) { return b.over - a.over; });
    return out;
  }

  // Envelopes that could cover someone else's overspending, fullest first.
  function spareIn(report, except) {
    return report.envelopes.filter(function (e) {
      return e.cat !== except && e.has && e.kind !== "bills" && e.free >= 1;
    }).sort(function (a, b) { return b.free - a.free; });
  }

  // Shrink a group's flexible envelopes until they fit its pot. Bills stay.
  function trim(v, group) {
    var fixed = 0, flex = [], sum = 0;
    Object.keys(v.limits).forEach(function (c) {
      if (groupOf(c, v) !== group) return;
      if (kindOf(c, v) === "bills") fixed += v.limits[c];
      else { flex.push(c); sum += v.limits[c]; }
    });
    var room = Math.max(0, v.split[group] - fixed);
    if (sum <= room || !sum) return v;
    var step = stepFor(room / Math.max(1, flex.length));
    flex.forEach(function (c) { v.limits[c] = Math.max(0, Math.floor(v.limits[c] * room / sum / step) * step); });
    return v;
  }

  /* ── No-spend days ───────────────────────────────────────────────────
     A day with nothing bought. Bills don't break one: nobody chose to pay
     the rent on a Tuesday. Days past the last record aren't counted. */
  function noSpend(txns, recurring, key, first, last, version) {
    var regular = {};
    recurring.forEach(function (r) { if (MONTHS_EVERY[r.cadence]) regular[r.key] = true; });
    var from = A.startOf(key, "month"), to = A.endOf(key, "month"), spent = {};
    txns.forEach(function (t) {
      if (t.date < from || t.date > to || t.kind !== "expense" || t.amount >= 0) return;
      if (regular[t.key] || kindOf(t.cat, version) === "bills") return;
      spent[t.date] = true;
    });
    var days = [], count = 0, run = 0, best = 0, bestTo = 0, current = 0;
    for (var d = from; d <= to; d++) {
      var known = d >= first && d <= last, none = known && !spent[d];
      days.push({ day: d, known: known, none: none });
      if (none) {
        count++;
        if (++run > best) { best = run; bestTo = d; }
      } else if (known) run = 0;
      if (d === last) current = run;
    }
    return { days: days, count: count, best: best, bestFrom: bestTo - best + 1, bestTo: bestTo, current: current };
  }

  /* ── Wrapped ─────────────────────────────────────────────────────── */
  function wrapped(opts) {
    var r = opts.report, txns = opts.txns.filter(function (t) { return t.date >= r.from && t.date <= r.to && t.kind === "expense"; });
    var regular = {};
    opts.recurring.forEach(function (x) { if (MONTHS_EVERY[x.cadence]) regular[x.key] = true; });
    var months = byMonth(opts.txns);
    var before = fullMonths(opts.data, r.key, 3).map(function (k) { return months[k] ? months[k].spent : 0; });
    var usual = before.length ? mean(before) : null;
    var ranked = r.envelopes.filter(function (e) { return e.kind !== "bills" && e.spent > 0 && e.cat !== "uncategorized"; })
      .sort(function (a, b) { return b.spent - a.spent; });
    var spots = {}, big = null;
    txns.forEach(function (t) {
      if (regular[t.key] || kindOf(t.cat, r.version) === "bills" || t.amount >= 0) return;
      var s = spots[t.key] || (spots[t.key] = { name: t.merchant, cat: t.cat, count: 0, total: 0 });
      s.count++;
      s.total -= t.amount;
      if (!big || t.amount < big.amount) big = t;
    });
    var fav = null;
    Object.keys(spots).forEach(function (k) {
      if (!fav || spots[k].count > fav.count || spots[k].count === fav.count && spots[k].total > fav.total) fav = spots[k];
    });
    var held = r.envelopes.filter(function (e) { return e.has && e.total > 0; });
    var fine = held.filter(function (e) { return e.over < 1; });
    return {
      key: r.key, spent: r.spent, count: txns.length, usual: usual === null ? null : round2(usual),
      ranked: ranked.map(function (e) { return { cat: e.cat, spent: e.spent }; }),
      spot: fav && fav.count > 1 ? { name: fav.name, cat: fav.cat, count: fav.count, total: round2(fav.total) } : null,
      biggest: big ? { name: big.merchant, amount: round2(-big.amount), date: big.date, cat: big.cat } : null,
      quiet: noSpend(opts.txns, opts.recurring, r.key, opts.data.from, opts.last, r.version),
      envelopes: held.length, fine: fine.length, worst: r.over[0] || null,
      kept: r.pots.savings.kept, goal: r.pots.savings.plan
    };
  }

  /* ── Quick add ───────────────────────────────────────────────────────
     "ramen 18 @mia yesterday #dining" → what, how much, who, when and what
     for. Everything is optional but the amount.                         */
  var WORDS = [
    [/\b(dog|cat|puppy|kitten|vet|pets?|kibble|litter)\b/, "pets"],
    [/\b(gifts?|presents?|donation|charity|flowers|bouquet|wedding|stocking)\b/, "gifts"],
    [/\b(rent|mortgage)\b/, "housing"],
    [/\b(groceries|grocery|supermarket|milk|eggs?|bread|veg|veggies|vegetables|fruit|costco run|big shop|diapers|nappies)\b/, "groceries"],
    [/\b(gas bill|electric|electricity|power bill|water bill|internet|wifi|wi-fi|phone bill|phone plan|broadband)\b/, "utilities"],
    [/\b(ramen|sushi|pizza|burgers?|tacos?|burrito|coffee|latte|espresso|boba|bubble tea|matcha|tea|lunch|dinner|breakfast|brunch|take ?out|takeaway|drinks?|beers?|wine|cocktails?|ice cream|gelato|snacks?|sandwich|noodles?|pho|dim sum|hot ?pot|curry|bagels?|donuts?|doughnuts?|bakery|pastry|cake|dessert|smoothie|juice|restaurant|cafe|bar|pub|kebab|wings|bbq)\b/, "dining"],
    [/\b(gas|petrol|fuel|parking|tolls?|taxi|cab|uber|lyft|bus|train|subway|metro|tram|car wash|oil change|tires?|scooter)\b/, "transport"],
    [/\b(flights?|hotel|hostel|airbnb|plane|luggage|suitcase|trip)\b/, "travel"],
    [/\b(movies?|cinema|concert|tickets?|video ?games?|game|museum|zoo|bowling|arcade|karaoke|streaming|netflix|spotify|theme park|mini ?golf)\b/, "entertainment"],
    [/\b(doctor|dentist|medicine|meds|pharmacy|vitamins|gym|yoga|glasses|contacts|therapy|physio|climbing)\b/, "health"],
    [/\b(haircut|hair|nails|salon|barber|make ?up|skincare|shampoo|laundry|dry cleaning|massage)\b/, "personal"],
    [/\b(school|tuition|daycare|nursery|nanny|babysitter|lessons?|class|camp|textbooks?|tutor|swim)\b/, "education"],
    [/\b(plants?|furniture|sofa|couch|lamp|rug|tools?|paint|garden|bulbs?|ikea|cleaning|detergent|kitchen)\b/, "home"],
    [/\b(lego|clothes|shoes|sneakers|shirt|t-shirt|jeans|jacket|coat|dress|toys?|headphones|phone|laptop|books?|amazon|makers?|yarn|bag)\b/, "shopping"],
    [/\b(atm|cash)\b/, "cash"],
    [/\b(insurance)\b/, "insurance"],
    [/\b(tax|taxes)\b/, "taxes"]
  ];

  function guessCat(desc) {
    var s = desc.toLowerCase();
    for (var i = 0; i < WORDS.length; i++) if (WORDS[i][0].test(s)) return WORDS[i][1];
    return null;
  }

  var MONTH_NAMES = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
  var DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  var LONG_DAYS = "sunday|monday|tuesday|wednesday|thursday|friday|saturday";

  function readNumber(s) {
    s = s.replace(/[\s']/g, "");
    var comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
    if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (comma >= 0) s = /,\d{3}(,|$)/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
    else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "");
    return parseFloat(s);
  }

  function parse(text, ctx) {
    var s = " " + String(text || "").replace(/\s+/g, " ").trim() + " ";
    var today = ctx.today, out = { desc: "", amount: null, sign: -1, date: today, dated: false, who: null, newWho: "", cat: "", picked: false, income: false };
    function cut(re, fn) {
      var m = re.exec(s);
      if (!m) return false;
      if (fn(m) === false) return false;
      s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length);
      return true;
    }
    // Who: @name, matching the start of someone's name.
    cut(/\s@([\p{L}\p{N}'_-]+)(?=\s)/u, function (m) {
      var q = m[1].toLowerCase();
      var hit = ctx.people.filter(function (p) { return p.name.toLowerCase() === q; })[0] ||
        ctx.people.filter(function (p) { return p.name.toLowerCase().indexOf(q) === 0; })[0];
      if (hit) out.who = hit.id;
      else if (/^(us|ours|all|everyone|together|both)$/.test(q)) out.who = "";
      else out.newWho = m[1].charAt(0).toUpperCase() + m[1].slice(1);
    });
    // What for: #category.
    cut(/\s#([\p{L}-]+)(?=\s)/u, function (m) {
      var q = m[1].toLowerCase();
      var hit = C.list.filter(function (c) {
        return c.kind !== "transfer" && (c.id.indexOf(q) === 0 || c.name.toLowerCase().indexOf(q) === 0 || c.short.toLowerCase().indexOf(q) === 0);
      })[0];
      if (!hit) return false;
      out.cat = hit.id;
      out.picked = true;
    });
    // When.
    function on(day) { if (day === null || day > today) return false; out.date = day; out.dated = true; }
    function lastYearIfAhead(y, m, d, hasYear) {
      var day = F.dayOf(y, m, d);
      return day !== null && day > today && !hasYear ? F.dayOf(y - 1, m, d) : day;
    }
    var now = F.ymd(today);
    cut(/\s(?:on )?(today|tonight|yesterday|last night|(?:the )?day before yesterday)(?=\s)/i, function (m) {
      return on(today - (/before/i.test(m[1]) ? 2 : /yester|last/i.test(m[1]) ? 1 : 0));
    }) ||
    cut(/\s(\d{1,2}) days? ago(?=\s)/i, function (m) { return on(today - +m[1]); }) ||
    cut(new RegExp("\\s(?:on |last )?(" + LONG_DAYS + ")(?=\\s)", "i"), weekday) ||
    cut(new RegExp("\\s(?:on |last )(" + DAY_NAMES.join("|") + ")(?=\\s)", "i"), weekday) ||
    cut(new RegExp("\\s(" + DAY_NAMES.join("|") + ")(?=\\s$)", "i"), weekday) ||
    cut(/\s(?:on )?(\d{4})-(\d{1,2})-(\d{1,2})(?=\s)/, function (m) { return on(F.dayOf(+m[1], +m[2], +m[3])); }) ||
    cut(/\s(?:on )?(\d{1,2})[\/](\d{1,2})(?:[\/](\d{2,4}))?(?=\s)/, function (m) {
      var a = +m[1], b = +m[2], y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : now.y;
      var dayFirst = a > 12 || ctx.dayFirst && b <= 12;
      return on(lastYearIfAhead(y, dayFirst ? b : a, dayFirst ? a : b, !!m[3]));
    }) ||
    cut(new RegExp("\\s(?:on )?(" + MONTH_NAMES + ")[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?(?=\\s)", "i"), function (m) {
      return on(lastYearIfAhead(now.y, MONTH_NAMES.split("|").indexOf(m[1].toLowerCase()) + 1, +m[2]));
    }) ||
    cut(new RegExp("\\s(?:on )?(\\d{1,2})(?:st|nd|rd|th)? (" + MONTH_NAMES + ")[a-z]*(?=\\s)", "i"), function (m) {
      return on(lastYearIfAhead(now.y, MONTH_NAMES.split("|").indexOf(m[2].toLowerCase()) + 1, +m[1]));
    });
    function weekday(m) {
      var w = DAY_NAMES.indexOf(m[1].slice(0, 3).toLowerCase());
      var back = (((today + 4) % 7) - w + 7) % 7;
      return on(today - (back || 7));
    }
    // Or a bare name before or after the rest: "leo ramen 18", "ramen 18 leo".
    if (out.who === null && !out.newWho) ctx.people.some(function (p) {
      var name = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      var hit = cut(new RegExp("^\\s" + name + "(?=\\s\\S)", "i"), function () {}) ||
        cut(new RegExp("(?<!\\s(?:for|with|to|and|from|&))\\s" + name + "(?=\\s+(?:[$£€\\d.,]+\\s+)?$)", "i"), function (m) { return m.index > 0 ? undefined : false; });
      if (hit) out.who = p.id;
      return hit;
    });
    // How much: an amount with a currency sign wins, then the last number.
    var NUM = "(\\d{1,3}(?:[,.']\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";
    var SIGN = "[$£€¥₹]|kr|zł|chf";
    var marked = new RegExp("\\s([+\\-−]?)\\s?(?:(?:" + SIGN + ")\\s?" + NUM + "|" + NUM + "\\s?(?:" + SIGN + "))(?=\\s)", "i");
    function take(m, plus, num) {
      var v = readNumber(num);
      if (!(v > 0) || v > 1e9) return false;
      out.amount = round2(v);
      if (plus === "+") out.sign = 1;
    }
    if (!cut(marked, function (m) { return take(m, m[1], m[2] || m[3]); })) {
      var all = new RegExp("\\s([+\\-−]?)" + NUM + "(?=\\s)", "g"), m, last = null;
      while ((m = all.exec(s))) last = m;
      if (last && take(last, last[1], last[2]) !== false) s = s.slice(0, last.index) + " " + s.slice(last.index + last[0].length);
    }
    var desc = s.replace(/\s+/g, " ").trim().replace(/^(?:for|on|at|from|-)\s+/i, "").replace(/\s+(?:for|on|at|-)$/i, "").trim();
    out.desc = desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : "";
    if (/\b(refund(ed)?|returned|got back|money back)\b/i.test(desc)) out.sign = 1;
    else if (/\b(pay ?check|pay ?day|salary|wages|bonus|tips earned|side gig|allowance from)\b/i.test(desc)) { out.sign = 1; out.income = true; }
    if (!out.cat && desc) {
      out.cat = ctx.known && ctx.known(desc) || (out.income ? "income" : guessCat(desc));
      if (!out.cat) {
        var c = C.classify({ desc: desc, amount: -1, memo: "", bankCat: "" });
        out.cat = c.source !== "fallback" && C.kindOf(c.cat) === "expense" ? c.cat : "";
      }
    }
    if (out.sign > 0 && !out.cat) out.cat = "income";
    if (out.cat === "income") out.sign = 1;
    if (!out.cat) out.cat = "uncategorized";
    if (!out.desc) out.desc = out.picked ? C.byId[out.cat].name : "";
    return out;
  }

  /* ── Matching what was typed in with the statements ──────────────────
     A purchase added by hand shows up again when its statement arrives.
     The same amount within a few days, with nothing to say otherwise, is
     the same purchase; a near miss (a tip added, a different category) is
     asked about. `imported` is one-to-one: a line is used at most once.  */
  function tokens(s) {
    return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(function (w) { return w.length >= 4; });
  }

  function reconcile(hand, imported) {
    var used = {}, pairs = {}, by = {}, byId = {}, asks = [], sure = [], maybe = [];
    if (!hand.length) return { pairs: pairs, by: by, asks: asks };
    imported.forEach(function (t) { byId[t.id] = t; });
    function join(h, t) { used[t.id] = true; pairs[h.id] = t.id; by[t.id] = h; }
    hand.forEach(function (h) { if (h.same && byId[h.same] && !used[h.same]) join(h, byId[h.same]); });
    hand.forEach(function (h) {
      if (pairs[h.id]) return;
      var words = tokens(h.desc);
      imported.forEach(function (t) {
        if (used[t.id] || (t.amount < 0) !== (h.amount < 0)) return;
        var gap = t.date - h.date;
        if (gap < -2 || gap > 7 || h.not && h.not.indexOf(t.id) >= 0) return;
        var exact = Math.abs(t.amount - h.amount) < 0.005;
        var ratio = t.amount / h.amount;
        if (!exact && !(ratio > 0.75 && ratio < 1.35)) return;
        var theirs = tokens(t.desc + " " + t.merchant);
        var named = words.some(function (w) { return theirs.indexOf(w) >= 0; });
        var loose = t.auto === "uncategorized" || h.cat === "uncategorized";
        var cat = h.cat === t.auto;
        var score = (exact ? 4 : 0) + (named ? 3 : 0) + (cat ? 2 : loose ? 1 : 0) - Math.abs(gap) * 0.2;
        // Banks date a line on the day or after it, so an earlier one needs
        // its name to match too: yesterday's coffee isn't today's.
        if (exact && (named || gap >= 0 && (cat || loose))) sure.push({ h: h, t: t, score: score });
        else if (exact || named) maybe.push({ h: h, t: t, score: score });
      });
    });
    var best = function (a, b) { return b.score - a.score; };
    sure.sort(best).forEach(function (p) { if (!pairs[p.h.id] && !used[p.t.id]) join(p.h, p.t); });
    var asked = {};
    maybe.sort(best).forEach(function (p) {
      if (pairs[p.h.id] || used[p.t.id] || asked[p.h.id] || asked[p.t.id]) return;
      asked[p.h.id] = asked[p.t.id] = true;
      asks.push({ hand: p.h, id: p.t.id });
    });
    return { pairs: pairs, by: by, asks: asks };
  }

  kit.plan = {
    GROUPS: GROUPS, GROUP: GROUP, SPLITS: SPLITS,
    empty: empty, isEmpty: isEmpty, emptyVersion: emptyVersion, copy: copy,
    groupOf: groupOf, kindOf: kindOf, nice: nice, stepFor: stepFor,
    versionFor: versionFor, firstKey: firstKey, edit: edit, trim: trim,
    suggest: suggest, history: history, fullMonths: fullMonths, month: month, spareIn: spareIn,
    upcoming: upcoming, isSaving: isSaving, noSpend: noSpend, wrapped: wrapped,
    parse: parse, reconcile: reconcile
  };
})(window.SpendscapeKit = window.SpendscapeKit || {});
