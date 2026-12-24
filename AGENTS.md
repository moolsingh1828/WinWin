# WinWin handoff

Read [PROJECT_PLAN.md](PROJECT_PLAN.md) first. Check the active branch, recent commits and open work. The user has paused demo videos and scheduled work. Keep this session focused on automation. No video encoding, deployment or merge without a change in instructions.

1. Pick one ready task. Coordinate ownership by task ID in the coordinator’s current task list or authorized issue tracker. Check for an existing claim before editing. If you cannot access GitHub, ask the coordinator for the current files and an unclaimed ID. Never claim to have pushed a patch you only prepared.
2. Read only the relevant files and tests. Reuse existing free, open-source tools. Keep application code in plain JS/JSX, the UI static and the worker local. Avoid cosmetic edits, broad rewrites and unrelated dependencies.
3. Run focused tests, then `npm test` and `npm run build` for code changes. Report skipped checks. Keep the encoding test excluded. Never commit inputs, recordings, models, generated media, caches, credentials or node_modules.
4. Work from the latest agreed base. Avoid editing another agent's files. Return a small diff or branch for review. The coordinator updates the shared queue after verifying the change.

Use this compact handoff in a PR or return it with the patch.

```text
Task / base commit / owner:
Changed files and behavior:
Checks run and results, including skips:
Remaining risk or blocker:
Next task / patch or commit:
```
