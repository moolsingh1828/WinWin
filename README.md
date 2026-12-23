# WinWin Dev Controller 2.0

A static sprint planner for ChatGPT, Claude, Gemini, Antigravity and Devin. A separate local mode adds Git snapshots and patch checks. All planning runs in plain JavaScript, with no model calls or API keys.

![Sprint planner with suggested owners](overview.webp)

## Deploy the planner

Choose the **dev-controller** branch, a static site with no framework, no build command and **site** as the publish directory relative to repository root. If your host requires a build command, use `node --version`. A manual upload needs only the contents of `site/`. The two public files are `index.html` and `allocator.js`. No environment variables are needed. Never publish the generated `local/` directory or a Git snapshot.

Open the deployment in a desktop or mobile browser. Each browser profile and origin stores an independent board. Hosting serves the same application to multiple visitors. It does not synchronize task changes or quotas between them. Keep one editing tab open. Use Reports to back up your board regularly.

## First sprint

1. Open **Team settings**. Set each assistant’s available tools, quota remaining, concurrent task limit, and skill ratings. Initial values are estimates, including 100% remaining quota and one slot per assistant.
2. **Sprint planner** includes 12 proposed WinWin tasks across three sprints. They are a starting plan, not a scan of the studio repository. Edit paths and acceptance criteria as needed. New task titles suggest a skill and tool using keyword rules. You can change both.
3. Click a score to see all five candidates, exclusions and factor contributions. **Review plan** shows the batch before approval. Leave a task on Auto to request a suggestion. Saving a specific owner manually is an override.
4. Approve the plan. Click the download icon beside an assignment to review, copy or save one prompt. **Export approved** creates a Markdown file with eligible assignments in this sprint. Share each section manually. The website cannot send work to assistants or read your Git checkout.
5. Update statuses and rate completed work from one to five. Switch sprints to check what unlocked. Updating an assistant’s quota to zero proposes moving their Ready work. In-progress and review work stays assigned. The review dialog discloses any owners to release if no replacement fits.
6. **Reports → Back up tasks** creates JSON with your tasks and team settings. Restore it on another device or in the local controller. After moving to local mode, check paths and confirm the Git base in the task editor before exporting. Restoring replaces existing data after confirmation. Backups contain your instructions and paths, so keep them private.

## How scoring works

The planner checks unresolved dependencies, matching Git base in local mode, conflicting file paths, availability, required tool, minimum skill, quota and workload capacity. It schedules the most constrained tasks first and reserves files and slots as it goes. Ties use task and assistant order. This is a deterministic heuristic. It does not guarantee a globally optimal assignment.

The score uses 40 points for skill, 20 for rated work, 15 for quota, 10 for project familiarity, 10 for token efficiency and 5 for unused capacity. Ratings start with two neutral observations and update from completed tasks. Other values are entered manually. Scores are estimates, not measured AI benchmarks. No tokens are used to calculate assignments.

## Local Git mode

## Start on Windows

1. Install Node.js 22.12+ and Git for Windows. Clone the project you want to manage in GitHub Desktop. Use the studio branch or the standalone compiler branch as appropriate.
2. Download this controller branch as a ZIP. Extract it somewhere **outside** the project checkout.
3. Double-click **Start.cmd** and select the project folder containing the Git checkout. Alternatively drag the project folder onto Start.cmd. The generated dashboard opens in your default browser.
4. **New task** lets you assign an assistant, specify the expected result and choose files. **Save & preview** shows the precise text and size. Optionally include committed source. Copy the prompt or download the Markdown file. Supply it to the assistant yourself.
5. Request a unified Git patch containing the supplied WinWin-Base header. Use **Patch review** to inspect it. Copy the PowerShell check command with its full path. Apply only reviewed changes to a clean feature branch. Review, stage, commit and push through GitHub Desktop.

Opening index.html directly opens the browser planner. On an empty Git dashboard, choose **Load WinWin backlog** if you want the starter tasks. Start.cmd or the Node command creates a separate dashboard for each checkout.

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

Run `npm test` in the controller directory with Git and Node.js 22.12+ to verify the allocator and disposable repository tests. No package installation is required.

The controller is a standalone utility. Keep it in its own folder and do not merge its branch over the studio or compiler.
