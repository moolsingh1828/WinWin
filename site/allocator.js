// Same rules in the browser, in the offline dashboard and in Node tests.
globalThis.WinWinPlanner = (() => {
  const skills = [
    "Architecture",
    "Frontend",
    "Algorithms",
    "Research",
    "Visual planning",
    "Local execution",
    "Debugging",
    "Rendering",
    "Technical planning",
  ];
  const tools = ["Code", "Research", "Local terminal", "Browser tests"];
  const factors = ["Skill", "Track record", "Quota", "Familiarity", "Efficiency", "Free capacity"];
  const weights = [40, 20, 15, 10, 10, 5];
  const defaults = () =>
    [
      [10, 9, 9, 9, 9, 6, 9, 9, 10],
      [9, 9, 10, 8, 7, 5, 9, 10, 9],
      [8, 7, 8, 10, 10, 5, 8, 8, 8],
      [8, 9, 8, 7, 7, 10, 9, 8, 8],
      [7, 7, 7, 7, 6, 8, 8, 7, 7],
    ].map((ratings, i) => ({
      ratings,
      available: true,
      quota: 100,
      capacity: 1,
      familiarity: 5,
      efficiency: 5,
      tools: [true, i !== 4, i === 3, i === 3],
    }));
  function classify(title) {
    // Ordered rules are only hints. A manual choice in the editor always wins.
    for (const [pattern, skill, tool] of [
      [/playwright|browser test|end.to.end|e2e/i, 5, 3],
      [/windows|powershell|local setup|installation|benchmark/i, 5, 2],
      [/storyboard|camera|visual|lighting|expression|character consistency/i, 4, 1],
      [/research|compare|investigate|licen[sc]/i, 3, 1],
      [/ffmpeg|render|video|timeline|lip.?sync|audio mix/i, 7, 0],
      [/bug|fix|debug|regression|test|validat/i, 6, 0],
      [/algorithm|optim[iz]|cache|performance/i, 2, 0],
      [/front.?end|component|react|library|dashboard|interface|editor|layout|\bui\b/i, 1, 0],
      [/architect|schema|integrat|storage/i, 0, 0],
    ])
      if (pattern.test(title)) return { skill, tool };
    return { skill: 8, tool: 0 };
  }
  const norm = (f) =>
    f
      .trim()
      .replaceAll("\\", "/")
      .replace(/^(\.\/)+/, "")
      .replace(/\/+/g, "/")
      .toLowerCase();
  const overlap = (a, b) => a.some((f) => b.some((g) => norm(f) === norm(g)));
  const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const validTeam = (team) =>
    Array.isArray(team) &&
    team.length === 5 &&
    team.every(
      (a) =>
        a &&
        typeof a.available === "boolean" &&
        integer(a.capacity, 1, 20) &&
        integer(a.quota, 0, 100) &&
        integer(a.familiarity, 0, 10) &&
        integer(a.efficiency, 0, 10) &&
        Array.isArray(a.ratings) &&
        a.ratings.length === skills.length &&
        a.ratings.every((r) => integer(r, 0, 10)) &&
        Array.isArray(a.tools) &&
        a.tools.length === tools.length &&
        a.tools.every((t) => typeof t === "boolean"),
    );
  const validTask = (t) =>
    t &&
    integer(t.id, 1, 99999999) &&
    integer(t.owner, -1, 4) &&
    integer(t.status, 0, 3) &&
    !(t.status && t.owner < 0) &&
    [t.title, t.goal, t.base].every((v) => typeof v === "string") &&
    t.title.trim().length > 0 &&
    Array.isArray(t.files) &&
    t.files.every((f) => typeof f === "string") &&
    integer(t.skill, 0, 8) &&
    integer(t.tool, 0, 3) &&
    integer(t.minimum, 1, 10) &&
    integer(t.sprint, 1, 999) &&
    Array.isArray(t.deps) &&
    t.deps.every((id) => integer(id, 1, 99999999)) &&
    integer(t.rating, 0, 5);
  const upgrade = (t) => ({ skill: 8, minimum: 6, tool: 0, sprint: 1, deps: [], rating: 0, ...t });
  function cycle(tasks) {
    const byId = new Map(tasks.map((t) => [t.id, t])),
      seen = new Set(),
      path = new Set();
    function visit(id) {
      if (path.has(id)) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      path.add(id);
      if (byId.get(id)?.deps.some(visit)) return true;
      path.delete(id);
      return false;
    }
    return tasks.some((t) => visit(t.id));
  }
  const validTasks = (ts) =>
    Array.isArray(ts) &&
    ts.length <= 1000 &&
    ts.every(validTask) &&
    new Set(ts.map((t) => t.id)).size === ts.length &&
    ts.every((t) => t.deps.every((id) => ts.some((r) => r.id === id))) &&
    !cycle(ts);
  const number = (id) => "WW-" + String(id).padStart(3, "0");
  function blocked(t, tasks, base, edits = []) {
    if (t.base !== base) return "Review updated base";
    const waiting = t.deps.filter((id) => tasks.find((r) => r.id === id)?.status !== 3);
    if (waiting.length) return "Needs " + waiting.map(number).join(", ");
    const conflict = tasks.find(
      (r) => r.id !== t.id && r.owner >= 0 && r.status !== 3 && overlap(t.files, r.files),
    );
    if (conflict) return "File held by " + number(conflict.id);
    if (overlap(t.files, edits)) return "Review local file changes";
    return "";
  }
  function stats(tasks, i) {
    const rated = tasks.filter((t) => t.status === 3 && t.owner === i && t.rating);
    // Two neutral results keep one rating from dominating a new assistant.
    const record = (1 + rated.reduce((sum, t) => sum + (t.rating - 1) / 4, 0)) / (2 + rated.length);
    return { record, count: rated.length };
  }
  function ineligible(a, t) {
    if (!a.available || !a.quota) return "Unavailable";
    if (!a.tools[t.tool]) return "Missing " + tools[t.tool];
    if (a.ratings[t.skill] < t.minimum) return "Below minimum skill";
    return "";
  }
  function rank(t, tasks, team) {
    return team
      .map((a, i) => {
        const load = tasks.filter((r) => r.id !== t.id && r.owner === i && r.status !== 3).length;
        const reason = ineligible(a, t) || (load >= a.capacity ? "At capacity" : "");
        const values = [
          a.ratings[t.skill] / 10,
          stats(tasks, i).record,
          a.quota / 100,
          a.familiarity / 10,
          a.efficiency / 10,
          1 - load / a.capacity,
        ];
        const points = values.map((v, k) => Math.max(0, v) * weights[k]);
        return {
          i,
          reason,
          points,
          score: reason ? -1 : Math.round(points.reduce((s, v) => s + v, 0) * 10) / 10,
        };
      })
      .sort((a, b) => b.score - a.score || a.i - b.i);
  }
  function plan(tasks, team, base, edits = [], sprint = 0) {
    if (!validTasks(tasks) || !validTeam(team)) throw Error("Invalid configuration or dependency cycle.");
    const pending = tasks.filter(
      (t) => !t.status && (!sprint || t.sprint === sprint) && (t.owner < 0 || ineligible(team[t.owner], t)),
    );
    const rows = tasks.map((t) => (pending.includes(t) ? { ...t, owner: -1 } : t));
    const eligible = (t) => rank(t, rows, team).filter((x) => !x.reason).length;
    // Prioritize tasks with fewer eligible assistants, then stable ID order.
    const scarcity = new Map(pending.map((t) => [t.id, eligible(t)]));
    return pending
      .sort((a, b) => a.sprint - b.sprint || scarcity.get(a.id) - scarcity.get(b.id) || a.id - b.id)
      .map((t) => {
        const options = rank(t, rows, team),
          winner = options.find((x) => !x.reason);
        const reason = blocked(t, rows, base, edits) || (!winner ? "No eligible assistant" : "");
        const owner = reason ? -1 : winner.i;
        if (owner >= 0) rows.find((r) => r.id === t.id).owner = owner;
        return { task: t, owner, reason, options };
      });
  }
  function backlog(base) {
    const specs = [
      [
        1,
        "Build the character library",
        1,
        0,
        9,
        "src/characters/Library.jsx",
        [],
        "Create and edit reusable original characters with stable IDs, preview images and local persistence. Verify after reload.",
      ],
      [
        1,
        "Cache unchanged scene renders",
        7,
        0,
        9,
        "scripts/rendering/cache.js",
        [],
        "Invalidate only scenes whose dependencies or settings change. Test a repeat render and one changed background.",
      ],
      [
        1,
        "Plan vertical camera shots",
        4,
        1,
        9,
        "src/storyboard/camera.js",
        [],
        "Define deterministic 9:16 camera presets for single and two-character shots. Provide two JSON examples.",
      ],
      [
        1,
        "Check Windows file handling",
        5,
        2,
        8,
        "scripts/diagnostics/doctor.js",
        [],
        "Detect Node, Git, FFmpeg and FFprobe. Run from a Windows folder with spaces. Report any unverified checks.",
      ],
      [
        1,
        "Test asset request limits",
        6,
        0,
        7,
        "tests/requests.test.js",
        [],
        "Test the resolver with zero, two and three requested assets. Verify pasted approvals are ignored.",
      ],
      [
        2,
        "Create reusable scene controls",
        1,
        0,
        8,
        "src/scenes/Editor.jsx",
        [1, 3],
        "Restore character placement and camera settings after saving and reopening a scene.",
      ],
      [
        2,
        "Compile a silent timeline",
        7,
        0,
        8,
        "scripts/rendering/timeline.js",
        [2, 4],
        "Calculate frame offsets at 30 fps and reuse render cache entries. Keep all source files unchanged.",
      ],
      [
        2,
        "Specify continuity checks",
        4,
        1,
        8,
        "docs/continuity.md",
        [3],
        "Define visual checks for outfit, camera and prop changes across shots. Include failure examples.",
      ],
      [
        2,
        "Exercise asset imports",
        5,
        3,
        8,
        "tests/imports.js",
        [1, 5],
        "Verify unknown IDs and rejected assets block export in the browser. Test at mobile width.",
      ],
      [
        3,
        "Connect the silent preview",
        0,
        0,
        9,
        "src/scenes/Preview.jsx",
        [6, 7],
        "Preview ordered scenes at 30 fps. Confirm seeking and frame offsets with a synthetic fixture.",
      ],
      [
        3,
        "Verify vertical video output",
        5,
        2,
        8,
        "tests/silent.js",
        [7, 8, 9],
        "Use synthetic media and FFprobe to verify 1080x1920 CFR 30 fps with no audio stream.",
      ],
      [
        3,
        "Review the silent pipeline",
        8,
        0,
        9,
        "docs/silent-release.md",
        [10, 11],
        "Record verified results and blockers before any voice work. Do not generate a production episode.",
      ],
    ];
    return specs.map(([sprint, title, skill, tool, minimum, file, deps, goal], i) =>
      upgrade({
        id: i + 1,
        title,
        sprint,
        skill,
        tool,
        minimum,
        files: [file],
        deps,
        goal,
        owner: -1,
        status: 0,
        base,
      }),
    );
  }
  return {
    classify,
    skills,
    tools,
    factors,
    weights,
    defaults,
    overlap,
    validTeam,
    validTasks,
    upgrade,
    stats,
    ineligible,
    blocked,
    plan,
    backlog,
  };
})();
