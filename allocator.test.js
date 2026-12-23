import { test } from "node:test";
import assert from "node:assert/strict";
import "./site/allocator.js";
import fs from "node:fs";
import vm from "node:vm";
const P = globalThis.WinWinPlanner;
const setup = () => [P.backlog("base"), P.defaults()];
const run = (tasks, team) => P.plan(tasks, team, "base", [], 1);
test("suggestions are deterministic, advisory and cover all five assistants", () => {
  const [ts, team] = setup();
  const first = run(ts, team);
  assert.deepEqual(first, run(ts, team));
  assert.deepEqual(
    first.sort((a, b) => a.task.id - b.task.id).map((r) => r.owner),
    [0, 1, 2, 3, 4],
  );
  assert.ok(ts.every((t) => t.owner === -1));
  assert.equal(
    P.weights.reduce((a, b) => a + b),
    100,
  );
});
test("skill, terminal, quota and availability each exclude assistants", () => {
  const [ts, team] = setup();
  for (const update of [
    (a) => (a.tools[2] = false),
    (a) => (a.quota = 0),
    (a) => (a.available = false),
    (a) => (a.ratings[5] = 7),
  ]) {
    const copy = structuredClone(team);
    update(copy[3]);
    assert.equal(run([ts[3]], copy)[0].owner, -1);
  }
});
test("in-progress work stays assigned; ready work can move when quota runs out", () => {
  const [ts, team] = setup();
  team[1].quota = 0;
  ts[1].owner = 1;
  assert.equal(run([ts[1]], team)[0].owner, 0);
  ts[1].status = 1;
  assert.equal(run([ts[1]], team).length, 0);
});
test("no double booking or bypass of dependency gates", () => {
  const [ts, team] = setup();
  ts[0].owner = 0;
  ts[0].status = 1;
  team[1].quota = 0;
  assert.equal(run(ts, team).find((r) => r.task.id === 2).owner, -1);
  assert.ok(P.plan(ts, team, "base", [], 2).every((r) => r.reason.includes("Needs")));
  ts[0].status = 3;
  ts[2].status = 3;
  ts[2].owner = 2;
  assert.ok(P.plan(ts, team, "base", [], 2).find((r) => r.task.id === 6).owner >= 0);
});
test("files, local edits and stale commits block assignment", () => {
  const [ts, team] = setup();
  ts[0].files = ["SRC\\render.js"];
  ts[1].files = ["./src/render.js"];
  assert.equal(run(ts, team).filter((r) => r.reason.includes("File held")).length, 1);
  assert.equal(P.plan([ts[0]], team, "base", ["src/render.js"])[0].owner, -1);
  assert.equal(P.plan([ts[0]], team, "other")[0].owner, -1);
});
test("invalid backups, missing IDs and cycles are refused", () => {
  const [ts, team] = setup();
  ts[0].deps = [6];
  assert.equal(P.validTasks(ts), false);
  ts[0].deps = [999];
  assert.equal(P.validTasks(ts), false);
  team[2].quota = 110;
  assert.equal(P.validTeam(team), false);
  assert.throws(() => run(ts, team));
});
test("rating changes affect recommendations with neutral history smoothing", () => {
  const [ts, team] = setup();
  const t = ts[0];
  assert.equal(run([t], team)[0].owner, 0);
  const bad = { ...t, id: 91, owner: 0, status: 3, rating: 1 };
  assert.equal(run([t, bad], team)[0].owner, 1);
  assert.equal(P.stats([bad], 0).count, 1);
});
test("title hints and tool selection run offline", () => {
  assert.deepEqual(P.classify("Build UI"), { skill: 1, tool: 0 });
  assert.deepEqual(P.classify("Playwright tests"), { skill: 5, tool: 3 });
  assert.equal(P.classify("Cache FFmpeg output").skill, 7);
});
test("deployment contains only the static planner and matches local injection markers", () => {
  assert.deepEqual(fs.readdirSync("site").sort(), ["allocator.js", "index.html"]);
  const html = fs.readFileSync("site/index.html", "utf8");
  assert.ok(html.includes('<script src="allocator.js"></script>'));
  assert.ok(html.includes('{"data":null}'));
  new vm.Script(html.split("<script>")[1].split("</script>")[0]);
});
