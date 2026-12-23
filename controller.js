import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const base = path.dirname(fileURLToPath(import.meta.url)),
  args = process.argv.slice(2);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const safe = (f) =>
  /^[\p{L}\p{N}_. @()+\/-]+$/u.test(f) &&
  !f.split("/").some((p) => /^(\.|\.\.|\.git|node_modules|dist|out|build|coverage|vendor)$/i.test(p)) &&
  !/(^|\/)(\.env|.*(?:credential|secret|\.pem|\.key)|.*-lock\.json)/i.test(f);
const source = (f) => safe(f) && /\.(js|jsx|mjs|cjs|css|html|json|md|py|txt|svg|yml|yaml)$/i.test(f);
let cwd = process.cwd();
function run(cmd, a, opts = {}) {
  const r = spawnSync(cmd, a, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
    timeout: 90000,
    ...opts,
  });
  if (r.error || r.status !== 0)
    throw Error(r.error?.message || r.stderr?.trim() || r.stdout?.trim() || cmd + " failed");
  return r.stdout;
}
const git = (...a) => run("git", ["--no-pager", "-c", "core.quotepath=false", "-c", "color.ui=false", ...a]);
const split = (s) => s.split("\0").filter(Boolean);
const diff = (...a) => git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", ...a, "HEAD", "--");
const flag = (k) => args.includes("--" + k);
const positional = args.filter((x) => !x.startsWith("--"));
const write = (file, text) => fs.writeFileSync(file, text, { mode: 0o600 });
const secret = (s) =>
  /(?:-----BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[\w]{20,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|sk-[\w-]{20,}|(?:password|api[_-]?key|secret|token)\s*[:=]\s*["'][^"'\n]{7,}["'])/i.test(
    s,
  );
function main() {
  if (args.includes("--choose") && process.platform === "win32") {
    positional[0] = run("powershell.exe", [
      "-NoProfile",
      "-STA",
      "-Command",
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description='Select a local Git project folder'; if($f.ShowDialog() -eq 'OK'){$f.SelectedPath}",
    ])
      .replace(/^\uFEFF/, "")
      .trim();
    if (!positional[0]) return;
  }
  if (!positional[0])
    throw Error(
      'Usage: node controller.js "path/to/git-project" [--open | --sync | --test | --changes | --report | --check file.patch | --apply file.patch]',
    );
  const ops = ["sync", "test", "changes", "report", "check", "apply"].filter(flag);
  if (
    ops.length > 1 ||
    args.some(
      (x) =>
        x.startsWith("--") && !["--open", "--choose", "--metadata", ...ops.map((k) => "--" + k)].includes(x),
    )
  )
    throw Error("Use one supported operation at a time.");
  cwd = fs.realpathSync(positional[0]);
  if (git("rev-parse", "--show-prefix").trim()) throw Error("Select the root of the Git checkout.");
  const head = git("rev-parse", "--verify", "HEAD").trim();
  const branch = git("branch", "--show-current").trim() || "Detached HEAD";
  const id = sha(cwd).slice(0, 16);
  const dir = path.join(base, "local", id);
  if (!path.relative(cwd, dir).startsWith("..") && !path.isAbsolute(path.relative(cwd, dir)))
    throw Error("Keep the controller outside your target repository.");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = (name) => path.join(dir, name);
  const status = () => git("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal");
  if (flag("sync")) git("fetch", "--no-recurse-submodules", "origin");
  if (flag("check") || flag("apply")) {
    if (!positional[1]) throw Error("Provide a patch path after the repository path.");
    const patch = fs.readFileSync(path.resolve(positional[1]));
    if (patch.length > 2e6 || patch.includes(0)) throw Error("Supply a text patch under 2 MB.");
    const body = patch.toString("utf8");
    const marker = body.match(/^WinWin-Base: ([a-f0-9]{40,64})\r?$/m);
    if (marker && marker[1] !== head) throw Error("Stale patch. Base commit differs from HEAD.");
    const check = (...a) => run("git", ["apply", ...a, "-"], { input: patch });
    const files = split(check("--numstat", "-z")).map((l) => l.split("\t").slice(2).join("\t"));
    if (
      !files.length ||
      files.some((f) => !source(f) || f.startsWith(".git/")) ||
      /^(?:rename |copy |GIT binary patch|.*mode (?:120000|160000))/m.test(body)
    )
      throw Error("Only simple source text patches are supported.");
    check("--check", "--whitespace=error");
    console.log("Patch applies cleanly:", files.join(", "));
    if (flag("check")) return;
    if (!marker) throw Error("Missing WinWin-Base header. Verify the commit before applying.");
    if (/^(main|master|integration|registry-first-delta|Detached HEAD)$/i.test(branch) || status())
      throw Error("Apply requires a clean feature branch. Preserve your work first.");
    check("--whitespace=error");
    console.log("Applied to working files only. Review in GitHub Desktop.");
  }
  const snapshot = () => {
    // Include untracked file edits without loading large binary media into memory.
    const untracked = split(git("ls-files", "--others", "--exclude-standard", "-z")).map((name) => {
      const stat = fs.lstatSync(path.join(cwd, name), { bigint: true });
      return [name, String(stat.size), String(stat.mtimeNs)];
    });
    return sha(
      git("rev-parse", "HEAD") + "\0" + status() + "\0" + diff("--binary") + JSON.stringify(untracked),
    );
  };
  if (flag("test")) {
    const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
    if (!pkg.scripts?.test) throw Error("This project has no npm test script.");
    const before = snapshot();
    const r = spawnSync(
      process.platform === "win32" ? "cmd.exe" : "npm",
      process.platform === "win32" ? ["/d", "/c", "npm test"] : ["test"],
      { cwd, stdio: "inherit", timeout: 300000, env: { ...process.env, CI: "true" } },
    );
    const passed = r.status === 0 && !r.error;
    write(file("test.json"), JSON.stringify({ passed, date: new Date(), before }));
    if (!passed) process.exitCode = 1;
  }
  const raw = status();
  const changes = split(raw).map((l) => ({ code: l.slice(0, 2), file: l.slice(3) }));
  const conflicts = changes.filter((c) => /U|AA|DD/.test(c.code));
  if (flag("changes")) {
    if (conflicts.length) throw Error("Resolve conflicts before exporting.");
    const body = diff();
    if (!body) throw Error("No tracked changes relative to HEAD.");
    if (
      split(diff("--name-only", "-z")).some((name) => !source(name)) ||
      secret(body) ||
      /Binary files /.test(body)
    )
      throw Error("Export requires supported text sources only. Review paths and possible secrets.");
    const dest = file("changes-" + sha(body).slice(0, 10) + ".patch");
    write(dest, "WinWin-Base: " + head + "\n\n" + body);
    console.log("Tracked changes only. Review before sharing:", dest);
  }
  const files = [],
    contents = {};
  let bytes = 0;
  for (const line of split(git("ls-tree", "-rlz", "HEAD"))) {
    const tab = line.indexOf("\t"),
      name = line.slice(tab + 1);
    const [mode, , hash, size] = line.slice(0, tab).split(/\s+/);
    if (!mode.startsWith("100") || !source(name)) continue;
    files.push(name);
    if (flag("metadata") || Number(size) > 100000 || bytes + Number(size) > 4000000) continue;
    contents[name] = { hash, size: Number(size) };
    bytes += Number(size);
  }
  const entries = Object.entries(contents);
  if (entries.length) {
    const batch = run("git", ["cat-file", "--batch"], {
      input: entries.map(([, v]) => v.hash + "\n").join(""),
      encoding: null,
    });
    let p = 0;
    for (const [name, v] of entries) {
      p = batch.indexOf(10, p) + 1;
      const text = batch.subarray(p, p + v.size).toString();
      p += v.size + 1;
      if (text.includes("\0") || secret(text)) delete contents[name];
      else contents[name] = text;
    }
  }
  let upstream = null,
    ahead = null,
    behind = null;
  try {
    upstream = git("rev-parse", "--abbrev-ref", "@{upstream}").trim();
    [ahead, behind] = git("rev-list", "--left-right", "--count", "HEAD...@{upstream}")
      .trim()
      .split(/\s+/)
      .map(Number);
  } catch {}
  const history = git("log", "-8", "--format=%h%x09%ar%x09%s")
    .trim()
    .split("\n")
    .map((l) => l.split("\t"));
  let test = null;
  if (fs.existsSync(file("test.json"))) {
    test = JSON.parse(fs.readFileSync(file("test.json"), "utf8"));
    test.stale = test.before !== snapshot();
  }
  const data = {
    id,
    repo: path.basename(cwd),
    cwd,
    script: fileURLToPath(import.meta.url),
    head,
    branch,
    upstream,
    ahead,
    behind,
    history,
    files,
    changes,
    conflicts,
    test,
    date: new Date(),
  };
  const doc = fs
    .readFileSync(path.join(base, "site", "index.html"), "utf8")
    .replace(
      '<script src="allocator.js"></script>',
      () => "<script>" + fs.readFileSync(path.join(base, "site", "allocator.js"), "utf8") + "</script>",
    )
    .replace('{"data":null}', () =>
      JSON.stringify({ data: { ...data, contents } }).replace(
        /[<>"'\\]/g,
        (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
      ),
    );
  const html = file("dashboard.html");
  write(html, doc);
  write(file("report.json"), JSON.stringify(data, null, 2));
  console.log(branch, head.slice(0, 8), changes.length + " changes, " + conflicts.length + " conflicts");
  console.log("Dashboard:", html);
  if (flag("report")) console.log("Report:", file("report.json"));
  if (flag("open")) {
    if (process.platform === "win32")
      run("powershell.exe", ["-NoProfile", "-Command", "Start-Process -FilePath $env:WW_VIEW"], {
        env: { ...process.env, WW_VIEW: html },
      });
    else run(process.platform === "darwin" ? "open" : "xdg-open", [html]);
  }
}
try {
  main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
