# WinWin project plan

**Goal:** Paste Hindi or Hinglish dialogue, review the cast and timing, then export a voiced 9:16 reel. Reuse approved assets, speech and unchanged shots across episodes. Target a Windows PC with 16 GB RAM and no dedicated GPU.

**Start here:** Finish **WW-104** on Windows when available. Otherwise take **WW-107** if unclaimed. See [agent handoff](AGENTS.md). The working branch is `codex/ww-001-characters` in [PR #1](https://github.com/moolsingh1828/WinWin/pull/1) targeting `registry-first-delta`. Check the PR before choosing a base. Machayenge is a separate coordination project and is on hold.

## Evidence as of 24 December 2026

Code baseline [7f63ce0](https://github.com/moolsingh1828/WinWin/commit/7f63ce0c8e8c970e9779d127ede6e554d289ce2c). Update this section when evidence changes.

- **Verified in development:** 67 tests passed and the static build succeeded. A two-line Hindi review produced a 121-frame plan and a matching stereo WAV. The second run reused both clips. The export orchestration tests use stand-ins for video encoding and final assembly.
- **Windows user report:** FFmpeg and ffprobe 9.1, Piper 1.9.2, 16 GB RAM, both Hindi models and review setup passed. Five shots gave 467 frames, 747,200 samples per channel (15.57 seconds), zero initial speech hits. No MP4. Windows CPU model, timing, repeat cache hits and visual text checks remain unverified.
- **Cache upgrade:** Matching legacy WAVs get new mouth timing metadata on first use. Damaged or unverified WAVs stay in place while replacements get unique names. No automatic deletion of old recordings.
- **Implemented, awaiting proof:** Actual MP4 export through the combined command, playback on Windows and one-minute performance. No production-speed or cinematic-quality claim yet.
- **Limits:** Plain text uses the night camp and can assign the fox and bear as temporary actors. Their mouths follow audio energy. Uploaded character images are stills. The combined worker rejects props and imported clips. The static UI exports a local job file. It cannot start the worker on a visitor's PC.

## Repeatable offline test

After the one-time setup below, open CMD in the WinWin folder. The launcher finds the project’s .venv automatically. No activation or new install is required on each run.

| Command | Purpose |
| --- | --- |
| `npm run test:offline` | Test the current checkout with five built-in Hindi lines for Atharv and Aarya. |
| `npm run test:offline -- render.json` | Test your saved job instead. A UTF-8 `script.txt` also works. Quote paths containing spaces. |
| `npm run test:latest` | While connected, fast-forward the clean development branch from GitHub and restart the offline test with the updated files. This does not install dependencies. |
| `npm run test:offline -- --english-test` | Optional two-line check using FFmpeg with Flite. This skips Piper and Hindi model validation. |

The offline command checks setup, runs the non-video tests, builds the UI, reviews speech twice and probes both WAV durations. The first pass may already have cached audio. The second must reuse every spoken clip and preserve per-shot timing. No MP4 is produced. Look for PASS and the printed `out/check-*/report.json` path. This local report includes the Git revision if available, PC details, stage timings, status and output paths. Review the report before sharing. Tests leave their generated masters and shot plans in out/ and reuse the audio cache.

If a pull stops, preserve local edits and check `git status`. You can still run the offline command. Only pull trusted changes. If a future update changes required dependencies, install them while online before disconnecting.

Development verification: 69 tests passed, zero skipped. Both English audio passes and the build succeeded on Linux. The combined launcher still needs a Windows Hindi run. The earlier Windows Hindi review used the separate review command.

## Run the smallest useful check

Use Node.js 22.12+, Python with pip, FFmpeg with libx264 and AAC, and ffprobe. Run from the project root. Use a Python virtual environment for Piper. Setup downloads packages and two Hindi voice models. Keep them local.

```sh
npm install
npm run setup:hi
npm run doctor -- --review
npm test
npm run build
```

The read-only setup check above tests audio review. Use `npm run doctor` for the additional video encoder and Canvas checks. WW-101 passed 63 tests and the static build in development. The Windows audio check passed. Review now prints elapsed speech, mix and total time.

For an audio-only review, save these lines as UTF-8 `script.txt` in the project root.

```text
Atharv: नमस्ते आर्या! तुम कहाँ हो?
Aarya: मैं यहीं हूँ।
```

Run `npm run reel -- script.txt --review` twice. Check the printed paths for each run's plan and WAV, matching duration at 30 fps and two reused clips on the repeat. Verify no new MP4 was written. For custom assignments or pronunciation, use **Script to scenes → Save render.json** and substitute that file for `script.txt`. Use a scratch checkout for generated output.

**Video generation is on hold by user instruction.** Keep `--review` on. Use the package test command, which excludes the optional encoding test. Avoid bare render commands, unrestricted test discovery and video-producing CI until the user lifts the hold.

## Task queue

| ID | State | Scope and files | Acceptance evidence |
| --- | --- | --- | --- |
| WW-101 | Implemented and tested in development | Add a read-only setup check in `scripts/reel.js` and `tests/reel.test.js`. Reuse existing tool checks and model resolution. | A Windows user can identify missing FFmpeg codecs, ffprobe, Canvas, Piper, model or config in one run. Test paths with spaces, missing dependencies and nonzero exit. No downloads, audio or video from this check. |
| WW-102 | Verified in development | Strengthen speech cache recovery in `scripts/speak.js` and `tests/speak.test.js`. | Simulate an interrupted write, a damaged WAV and two concurrent requests. Preserve user recordings. Recover only affected generated entries, keep good hits and avoid pairing stale timing with new audio. |
| WW-103 | Verified in development | Make temporary cast and voice mappings stable in `src/dialogue.js`, `src/components/Dialogue.jsx` and `tests/dialogue.test.js`. | Reorder speakers and remove one line without changing a confirmed identity. Preserve manual assignments, show the effective voice and reject ambiguity. Keep pronunciation edits attached to the correct line. |
| WW-104 | Audio passed, repeat timing pending | Verify setup and review on the target Windows PC. | Record OS, CPU, RAM, versions, first and repeated review times, cache hits and any missing dependencies. Record whether Hindi text displays correctly. No video. |
| WW-105 | Blocked by video hold | Verify the real export in `scripts/render.js`, `scripts/cache.js` and `scripts/finish.js` once authorized. | Run the combined command without the review flag on an approved script. Probe 1080×1920 H.264, 30 fps CFR, AAC stereo 48 kHz and sync within one frame. Watch for Hindi glyphs, mouth timing, cuts and clipping. Repeat unchanged, then edit one line and verify which scenes rebuild. |
| WW-106 | After WW-104 and WW-105 | Simplify the local handoff from browser to worker. | A Windows user can review, approve and launch a saved job without manually pairing files. Test cancellation, retry and output naming. Keep the browser build static and the launch explicit. |
| WW-107 | Ready | Preserve pronunciation edits when transferring a script through the editor. Work in the dialogue, video studio and production handoff code. | Export the same corrected spoken lines via both paths, preserve captions after scene reordering and remove stale overrides after text changes. No video required. |

**First release gate:** WW-101 through WW-106 pass with reproducible evidence. Run a representative one-minute script and report measured cold and warm wall time, peak memory and disk use before estimating throughput.

## Where to reuse open source

| Need | Current implementation or next experiment |
| --- | --- |
| Script, registry, approval | `src/dialogue.js` and `src/resolver.js` build and validate one shot per spoken line. Keep the two-new-asset limit and human approvals. |
| Speech and mixing | Piper local models → `scripts/speak.js` → FFmpeg in `scripts/mix.js`. Preserve separate pronunciation and caption text. Look up voice model terms separately from engine terms. |
| Animation and reuse | `src/rig.js` and `src/jugnu.js` draw via Canvas. `scripts/art-store.js` caches poses and `scripts/cache.js` caches scenes. Test selective invalidation before changing keys. |
| Delivery | `scripts/reel.js` orchestrates the stages. Keep exact returned paths, use ffprobe for verification and stop on a failed stage. |

**After the first release:** Compare Rhubarb Lip Sync against the existing mouth timing on Hindi speech before adopting it. Evaluate Blender offline for reusable character and motion assets, then Three.js for interactive previews only if the current renderer limits the result. Next expand reusable backgrounds, props, camera direction and production tracking. Treat cinematic 3D as a separate quality milestone.

For each candidate, record the specific gap, upstream URL and version, license and redistribution terms, Windows CPU compatibility, setup size, runtime, memory, quality comparison and fallback. Adopt only when the measured gain justifies the dependency. No paid service, mandatory GPU, cloud database or persistent backend.
