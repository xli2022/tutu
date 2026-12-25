/* The app registry. Adding an app to tutu = drop a folder under
   apps/<slug>/ and add one entry here. Nothing else to wire up. */
window.TUTU_APPS = [
  {
    slug: "sugarsnap",
    name: "Sugarsnap",
    tagline: "Match three, pop, repeat",
    blurb:
      "Tap candies off the pile into your tray. Collect three of a kind and " +
      "they pop. Fill all seven slots and it's over — clear the board to win.",
    tags: ["Puzzle", "Single player"],
    color: "#ff7a59",
    icon: "candy",
  },
  {
    slug: "spendscape",
    name: "Spendscape",
    tagline: "Plan your money, see where it goes",
    blurb:
      "A budget planner for the whole household. Drop in bank statements or type " +
      "purchases in, and see what's safe to spend. Nothing leaves your browser.",
    tags: ["Finance", "Budget"],
    color: "#8fd3ff",
    icon: "scape",
    cta: "Open",
  },
  {
    slug: "tututodo",
    name: "Tututodo",
    tagline: "Your tasks, sorted",
    blurb:
      "Lists, due dates, priorities, repeats and quick add that reads \"call mum " +
      "fri 5pm !!\". Plus a calendar, an Eisenhower matrix, a focus timer, " +
      "habits and an ADHD-friendly board. Everything stays in your browser.",
    tags: ["Productivity", "Planner"],
    color: "#7fe0b6",
    icon: "check",
    cta: "Open",
  },
];
