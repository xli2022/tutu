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
    accent: ["#ff8fb1", "#ff4f8b"],
    icon: "candy",
  },
  {
    slug: "spendscape",
    name: "Spendscape",
    tagline: "See where your money goes",
    blurb:
      "Drop in your bank statements (PDF, CSV, OFX, QFX or QIF) and watch your " +
      "spending sort itself into categories over time. Nothing leaves your browser.",
    tags: ["Finance", "Charts"],
    accent: ["#7dd3fc", "#0ea5e9"],
    icon: "scape",
    cta: "Open",
  },
  {
    slug: "tututodo",
    name: "Tututodo",
    tagline: "Your tasks, sorted",
    blurb:
      "Lists, due dates, priorities, repeats and quick add that reads \"call mum " +
      "fri 5pm !!\". Plus a calendar, an Eisenhower matrix, a focus timer and " +
      "habits. Everything stays in your browser.",
    tags: ["Productivity", "Planner"],
    accent: ["#5eead4", "#14b8a6"],
    icon: "check",
    cta: "Open",
  },
];
