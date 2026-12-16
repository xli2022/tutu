/* ── Tututodo · dates ────────────────────────────────────────────────────
   Calendar-day maths and repeating schedules.

   A day is a local calendar day kept as an ISO string, "2026-12-16", so it
   sorts and compares as text and never drifts with time zones or daylight
   saving. A time of day is "HH:MM" (24-hour). Dates are only turned into
   Date objects here, always at local noon, so a DST change can never push
   one across midnight.

   A repeat is { unit, every, days, anchor, fromDone }:
     unit      "day" | "week" | "month" | "year"
     every     the interval: every 2 weeks is { unit: "week", every: 2 }
     days      weekly only: weekdays to land on, 0 = Sunday ... 6 = Saturday
     anchor    monthly / yearly: the day of the month to aim for, so a task
               on the 31st comes back on the 31st, or the month's last day
     fromDone  the next date counts from when it was completed rather than
               from its due date                                          */
(function (kit) {
  "use strict";

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function iso(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parts(s) {
    return { y: +s.slice(0, 4), m: +s.slice(5, 7) - 1, d: +s.slice(8, 10) };
  }

  function toDate(s) {
    var p = parts(s);
    return new Date(p.y, p.m, p.d, 12);
  }

  // Overflowing days and months roll over, as Date does: (2026, 0, 32) is Feb 1.
  function make(y, m, d) { return iso(new Date(y, m, d, 12)); }

  function isIso(s) {
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;
  }

  function isTime(t) { return typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t); }

  function minutes(t) { return +t.slice(0, 2) * 60 + +t.slice(3, 5); }

  function hhmm(min) {
    min = ((min % 1440) + 1440) % 1440;
    return pad(Math.floor(min / 60)) + ":" + pad(min % 60);
  }

  function addDays(s, n) {
    var p = parts(s);
    return make(p.y, p.m, p.d + n);
  }

  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

  // Months later, landing on `anchor` (default: the same day) or the
  // month's last day when it is shorter.
  function addMonths(s, n, anchor) {
    var p = parts(s);
    var t = p.m + n;
    var y = p.y + Math.floor(t / 12);
    var m = ((t % 12) + 12) % 12;
    return make(y, m, Math.min(anchor || p.d, daysInMonth(y, m)));
  }

  // Whole days from a to b (positive when b is later).
  function diff(a, b) { return Math.round((toDate(b) - toDate(a)) / 864e5); }

  function weekday(s) { return toDate(s).getDay(); }

  function startOfWeek(s, weekStart) {
    return addDays(s, -((weekday(s) - (weekStart || 0) + 7) % 7));
  }

  function startOfMonth(s) { return s.slice(0, 8) + "01"; }

  // Six full weeks covering the month that holds s.
  function monthGrid(s, weekStart) {
    var first = startOfWeek(startOfMonth(s), weekStart);
    var out = [];
    for (var i = 0; i < 42; i++) out.push(addDays(first, i));
    return out;
  }

  function weekDays(s, weekStart) {
    var first = startOfWeek(s, weekStart);
    var out = [];
    for (var i = 0; i < 7; i++) out.push(addDays(first, i));
    return out;
  }

  /* ── Repeats ──────────────────────────────────────────────────────── */

  function cleanRepeat(r) {
    if (!r || typeof r !== "object") return null;
    var unit = ["day", "week", "month", "year"].indexOf(r.unit) >= 0 ? r.unit : null;
    if (!unit) return null;
    var out = { unit: unit, every: Math.min(999, Math.max(1, Math.floor(+r.every) || 1)) };
    if (unit === "week" && Array.isArray(r.days)) {
      var days = r.days.map(Number).filter(function (d, i, a) {
        return d >= 0 && d <= 6 && d === Math.floor(d) && a.indexOf(d) === i;
      }).sort();
      if (days.length) out.days = days;
    }
    if ((unit === "month" || unit === "year") && r.anchor >= 1 && r.anchor <= 31) out.anchor = Math.floor(r.anchor);
    if (r.fromDone) out.fromDone = true;
    return out;
  }

  // The first date of the schedule strictly after `from`.
  function nextOccurrence(r, from, weekStart) {
    var every = r.every || 1;
    if (r.unit === "day") return addDays(from, every);
    if (r.unit === "month") return addMonths(from, every, r.anchor);
    if (r.unit === "year") return addMonths(from, 12 * every, r.anchor);
    // Weekly: the rest of this week first, then the matching week `every` on.
    if (!r.days || !r.days.length) return addDays(from, 7 * every);
    var start = startOfWeek(from, weekStart);
    var i, c;
    for (i = diff(start, from) + 1; i < 7; i++) {
      c = addDays(start, i);
      if (r.days.indexOf(weekday(c)) >= 0) return c;
    }
    start = addDays(start, 7 * every);
    for (i = 0; i < 7; i++) {
      c = addDays(start, i);
      if (r.days.indexOf(weekday(c)) >= 0) return c;
    }
    return addDays(from, 7 * every);
  }

  // The schedule's first date on or after `from` (used when a repeat is
  // set on a task that has no date yet, or whose date is off-schedule).
  function firstOnOrAfter(r, from, weekStart) {
    if (r.unit === "week" && r.days && r.days.length && r.days.indexOf(weekday(from)) < 0) {
      return nextOccurrence({ unit: "week", every: 1, days: r.days }, from, weekStart);
    }
    if ((r.unit === "month" || r.unit === "year") && r.anchor) {
      var p = parts(from);
      var here = make(p.y, p.m, Math.min(r.anchor, daysInMonth(p.y, p.m)));
      return here >= from ? here : addMonths(here, 1, r.anchor);
    }
    return from;
  }

  // Dates the schedule reaches after `start`, inside [from, to].
  function occurrences(r, start, from, to, weekStart, cap) {
    var out = [];
    var d = start;
    for (var n = 0; n < (cap || 1500); n++) {
      d = nextOccurrence(r, d, weekStart);
      if (d > to) break;
      if (d >= from) out.push(d);
    }
    return out;
  }

  function ordinal(n) {
    var s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
    return n + s;
  }

  function sameDays(a, b) {
    return a.length === b.length && a.every(function (d, i) { return d === b[i]; });
  }

  function describeRepeat(r, weekStart) {
    if (!r) return "";
    var n = r.every || 1;
    var s;
    if (r.unit === "day") s = n === 1 ? "Daily" : "Every " + n + " days";
    else if (r.unit === "week") {
      var days = r.days || [];
      if (n === 1 && sameDays(days, [1, 2, 3, 4, 5])) s = "Weekdays";
      else if (n === 1 && sameDays(days, [0, 6])) s = "Weekends";
      else {
        s = n === 1 ? "Weekly" : n === 2 ? "Every other week" : "Every " + n + " weeks";
        if (days.length) {
          var order = days.slice().sort(function (a, b) {
            return ((a - (weekStart || 0) + 7) % 7) - ((b - (weekStart || 0) + 7) % 7);
          });
          s += " on " + (days.length === 7 ? "every day" : order.map(function (d) { return WEEKDAYS[d]; }).join(", "));
        }
      }
    } else if (r.unit === "month") {
      s = n === 1 ? "Monthly" : "Every " + n + " months";
      if (r.anchor) s += " on the " + ordinal(r.anchor);
    } else s = n === 1 ? "Yearly" : "Every " + n + " years";
    if (r.fromDone) s += ", after done";
    return s;
  }

  /* ── Labels ───────────────────────────────────────────────────────── */

  // "Today", "Tomorrow", "Fri" (within the coming week), "Dec 18", "Dec 18, 2027".
  function label(s, today, opts) {
    opts = opts || {};
    var n = diff(today, s);
    if (n === 0) return "Today";
    if (n === 1) return "Tomorrow";
    if (n === -1) return "Yesterday";
    var p = parts(s);
    if (n > 1 && n < 7 && !opts.noWeekday) return opts.longWeekday ? WEEKDAYS_LONG[weekday(s)] : WEEKDAYS[weekday(s)];
    var md = opts.dayFirst ? p.d + " " + MONTHS[p.m] : MONTHS[p.m] + " " + p.d;
    if (p.y !== parts(today).y) md += (opts.dayFirst ? " " : ", ") + p.y;
    return md;
  }

  // "Wed, Dec 16" whatever the distance.
  function longLabel(s, opts) {
    opts = opts || {};
    var p = parts(s);
    var md = opts.dayFirst ? p.d + " " + MONTHS[p.m] : MONTHS[p.m] + " " + p.d;
    if (opts.year) md += (opts.dayFirst ? " " : ", ") + p.y;
    return WEEKDAYS[weekday(s)] + ", " + md;
  }

  function timeLabel(t, h12) {
    if (!t) return "";
    if (!h12) return t;
    var h = +t.slice(0, 2), m = t.slice(3, 5);
    var ap = h < 12 ? "am" : "pm";
    h = h % 12 || 12;
    return h + (m === "00" ? "" : ":" + m) + ap;
  }

  function monthTitle(s) {
    var p = parts(s);
    return MONTHS_LONG[p.m] + " " + p.y;
  }

  kit.dates = {
    MONTHS: MONTHS,
    MONTHS_LONG: MONTHS_LONG,
    WEEKDAYS: WEEKDAYS,
    WEEKDAYS_LONG: WEEKDAYS_LONG,
    pad: pad,
    iso: iso,
    parts: parts,
    toDate: toDate,
    make: make,
    isIso: isIso,
    isTime: isTime,
    minutes: minutes,
    hhmm: hhmm,
    addDays: addDays,
    addMonths: addMonths,
    daysInMonth: daysInMonth,
    diff: diff,
    weekday: weekday,
    startOfWeek: startOfWeek,
    startOfMonth: startOfMonth,
    monthGrid: monthGrid,
    weekDays: weekDays,
    cleanRepeat: cleanRepeat,
    nextOccurrence: nextOccurrence,
    firstOnOrAfter: firstOnOrAfter,
    occurrences: occurrences,
    ordinal: ordinal,
    describeRepeat: describeRepeat,
    label: label,
    longLabel: longLabel,
    timeLabel: timeLabel,
    monthTitle: monthTitle
  };
})(window.TututodoKit = window.TututodoKit || {});
