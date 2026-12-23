# WinWin Dev Controller

An offline task board and Git snapshot for handing small, focused changes between ChatGPT, Claude, Gemini, Antigravity and Devin. There is no agent login, model call, hosted service or package installation. You decide which files to send and which edits to keep.

![Dashboard with sample data](overview.webp)

## Start on Windows

1. Install Node.js 22.12+ and Git for Windows. Clone the project you want to manage in GitHub Desktop. Use the studio branch or the standalone compiler branch as appropriate.
2. Download this controller branch as a ZIP. Extract it somewhere **outside** the project checkout.
3. Double-click **Start.cmd** and select the project folder containing the Git checkout. Alternatively drag the project folder onto Start.cmd. The generated dashboard opens in your default browser.
4. **New task** lets you assign an assistant, specify the expected result and choose files. **Save & preview** shows the precise text and size. Optionally include committed source. Copy the prompt or download the Markdown file. Supply it to the assistant yourself.
5. Request a unified Git patch containing the supplied WinWin-Base header. Use **Patch review** to inspect it. Copy the PowerShell check command with its full path. Apply only reviewed changes to a clean feature branch. Review, stage, commit and push through GitHub Desktop.

Opening index.html directly shows an editable **demo**. It never reads a real project. Start.cmd or the Node command creates a separate dashboard for each checkout.

## Commands

From this controller's folder in PowerShell, substitute your actual project path.

```powershell
$repo = 'D:\Projects\WinWin'
node controller.js $repo --open
node controller.js $repo --metadata --open
node controller.js $repo --sync --open
node controller.js $repo --test --open
node controller.js $repo --changes
node controller.js $repo --check 'D:\Downloads\result.patch'
node controller.js $repo --apply 'D:\Downloads\result.patch'
node controller.js $repo --report
```

- Each dashboard is a point-in-time snapshot. Regenerate after Git changes and reload the file. Local commands in the browser provide copyable PowerShell commands. A web page cannot launch them directly.
- Only --sync contacts origin. It fetches without merging, pulling, pushing or changing your branch. Ahead and behind are based on the local tracking reference. Use GitHub Desktop to pull or publish.
- --test runs the target project's npm test with CI=true and a five-minute timeout. Use only on a trusted project with a defined test script. The dashboard records its exit status and flags changes to tracked files and untracked file metadata. Ignored files and external environment changes are outside this check. Running npm test in the controller's own folder instead exercises its isolated Git test suite.
- --changes exports tracked edits relative to HEAD, including staged edits. Untracked files require staging first. Only supported source text paths are accepted. Review all files and patches before sharing.
- --check performs a dry run with git apply. --apply also requires a matching full commit header, a clean working tree and a branch other than main, master, integration or registry-first-delta. It changes working files only. Patches must be simple source diffs under 2 MB, without renames, copies, links or binary data. No ZIP importer or automatic conflict resolution. An applicable patch can still contain unwanted code.
- --report writes Git and test metadata. Reports in the dashboard also export a compact Markdown handoff and task backups. No automatic task sync between browsers.

## Privacy and limits

The generated local folder can contain private source, paths, history and patches. Keep it private. The dashboard includes eligible committed HEAD text up to 100 KB per file and 4 MB total by default. Basic secret filtering is imperfect. Use --metadata on each run to omit all source bodies. Source is excluded from outgoing task prompts until you opt in. Uncommitted edits are never the source for prompts. Paths and instructions are still included.

Tasks are stored in browser local storage for that dashboard path. Browser policies for local HTML files vary. Export a backup from Reports before moving files, clearing data or switching browser. Restore into the same checkout. Use one editing tab per checkout. Task assignment and detection of overlapping files are advisory.

The controller is a standalone utility. Keep it in its own folder and do not merge its branch over the studio or compiler.
