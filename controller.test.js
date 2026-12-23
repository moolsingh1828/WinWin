import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync, execFileSync } from "node:child_process";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "WinWin checkout "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const repo = path.join(root, "My project");
  fs.mkdirSync(repo);
  fs.mkdirSync(path.join(root, "site"));
  for (const name of ["controller.js", "site/index.html", "site/allocator.js", "package.json"])
    fs.copyFileSync(new URL(name, import.meta.url), path.join(root, name));
  const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  const cli = (...args) =>
    spawnSync(process.execPath, ["controller.js", repo, ...args], { cwd: root, encoding: "utf8" });
  function ok(...args) {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  }
  const write = (file, value) => fs.writeFileSync(path.join(repo, file), value);
  const output = () => path.join(root, "local", fs.readdirSync(path.join(root, "local"))[0]);
  const read = (name) => fs.readFileSync(path.join(output(), name), "utf8");
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  git("config", "commit.gpgsign", "false");
  git("config", "core.autocrlf", "false");
  write("app.js", "const a = 1;\n");
  write(".env", "SAMPLE_ENV_PRIVATE");
  write("private.js", 'const token = "fakeAVeryLongTest";');
  write("package.json", JSON.stringify({ scripts: { test: 'node -e "process.exit(0)"' } }));
  write("test.md", "</script><script>alert(42)</script>");
  git("add", ".");
  git("commit", "-qm", "initial");
  return { repo, git, cli, ok, write, read, output };
}
test("Snapshot uses committed content, escapes markup and filters credentials", (t) => {
  const { write, ok, read } = fixture(t);
  write("app.js", "unsaved edits");
  write("scratch.js", "local only");
  ok();
  const ui = read("dashboard.html");
  assert.ok(ui.includes("const a = 1;"));
  for (const privateText of [
    "SAMPLE_ENV_PRIVATE",
    "fakeAVeryLongTest",
    "unsaved edits",
    "local only",
    "</script><script>alert(42)",
  ])
    assert.ok(!ui.includes(privateText));
  const o = JSON.parse(read("report.json"));
  assert.equal(o.changes.length, 2);
  assert.equal(o.branch, "main");
  assert.ok(!o.contents);
  ok("--metadata");
  assert.ok(!read("dashboard.html").includes("const a = 1;"));
});
test("Patch preview is read only, apply protects main and dirty checkouts, round trip succeeds on clean branch", (t) => {
  const { write, git, cli, ok, output, repo } = fixture(t);
  write("app.js", "const a = 2;\n");
  ok("--changes");
  const patch = path.join(
    output(),
    fs.readdirSync(output()).find((f) => f.endsWith(".patch")),
  );
  git("restore", "app.js");
  ok("--check", patch);
  assert.equal(git("status", "--porcelain"), "");
  assert.match(cli("--apply", patch).stderr, /clean feature/);
  git("switch", "-q", "-c", "devin/fix");
  write("pending.txt", "preserve");
  assert.match(cli("--apply", patch).stderr, /clean feature/);
  fs.unlinkSync(path.join(repo, "pending.txt"));
  ok("--apply", patch);
  assert.match(git("diff"), /const a = 2/);
  git("commit", "-qam", "change");
  assert.match(cli("--check", patch).stderr, /Stale/);
});
test("Invalid patch and missing base fail safely", (t) => {
  const { git, write, repo, cli } = fixture(t);
  git("switch", "-q", "-c", "review");
  const file = path.join(repo, "..", "result.patch");
  fs.writeFileSync(file, "garbage");
  assert.notEqual(cli("--check", file).status, 0);
  write("app.js", "const a = 3;\n");
  fs.writeFileSync(file, git("diff") + "\n");
  git("restore", "app.js");
  assert.match(cli("--apply", file).stderr, /Missing WinWin-Base/);
  assert.equal(git("status", "--porcelain"), "");
});
test("Project test result is recorded and marked stale on edits", (t) => {
  const { write, read, ok, cli } = fixture(t);
  const result = () => JSON.parse(read("report.json")).test;
  ok("--test");
  assert.ok(result().passed);
  assert.ok(!result().stale);
  write("app.js", "changed");
  ok("--report");
  assert.ok(result().stale);
  write("package.json", JSON.stringify({ scripts: { test: 'node -e "process.exit(1)"' } }));
  assert.notEqual(cli("--test").status, 0);
  assert.equal(result().passed, false);
});
test("Restricted paths do not enter exported patches", (t) => {
  const { write, cli } = fixture(t);
  write(".env", "CHANGED");
  assert.match(cli("--changes").stderr, /supported text sources/);
});
test("Fetch updates tracking counts and leaves the local branch untouched", (t) => {
  const { repo, ok, git, read } = fixture(t);
  const remote = path.join(repo, "..", "remote.git");
  git("clone", "-q", "--bare", repo, remote);
  git("remote", "add", "origin", remote);
  ok("--sync");
  git("branch", "--set-upstream-to=origin/main");
  git("commit", "--allow-empty", "-qm", "second");
  const before = git("rev-parse", "HEAD");
  ok("--sync");
  assert.equal(git("rev-parse", "HEAD"), before);
  assert.equal(JSON.parse(read("report.json")).ahead, 1);
});
