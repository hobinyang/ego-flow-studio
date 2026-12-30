---
name: ego-flow-runner
description: >-
  Run and verify Google Flow (flow.google.com) image generation in a single
  isolated EgoLite TaskSpace via ego-browser. Use when executing a worker slice,
  running EgoLite preflight checks, inspecting Flow sign-in status, or
  troubleshooting Google Flow DOM automation. Don't use for multi-worker
  orchestration or prompt brainstorming (use flow-orchestrator instead).
---

# Ego Flow Runner

Drive a single isolated EgoLite TaskSpace against `https://flow.google.com/` using `scripts/flow_worker.mjs` (or direct `ego-browser nodejs` inspection when needed).

## Quick Usage

Locate this skill's directory (typically `~/.gemini/config/plugins/ego-flow-studio/skills/ego-flow-runner`), then run:

1. **Preflight check** (verifies `ego-browser` binary and Node runtime):
   ```bash
   node scripts/flow_worker.mjs preflight
   ```
2. **Inspect Flow login & layout** in a dedicated Space:
   ```bash
   node scripts/flow_worker.mjs inspect --space flow-worker-1
   ```
3. **Dry-run (0-click safety check)** before submitting:
   ```bash
   node scripts/flow_worker.mjs run --space flow-worker-1 --jobs /abs/path/jobs.json --out /abs/path/out --dry-run
   ```
4. **Run full image batch**:
   ```bash
   node scripts/flow_worker.mjs run --space flow-worker-1 --jobs /abs/path/jobs.json --out /abs/path/out
   ```

Run `node scripts/flow_worker.mjs --help` for all flags (`--project`, `--keep`, `--timeout-ms`, `--allow-paid`, `--self-test`).

## Execution Rules

- **Sandbox**: `ego-browser` talks to the local EgoLite app on macOS/Windows outside the terminal sandbox. Run outside the sandbox when approved; never fake results inside a sandboxed environment.
- **One Space per Worker**: Never share `--space` between concurrent workers.
- **Sign-In / Verification Handoff**: When the script outputs `status: "HANDOFF_LOGIN_REQUIRED"`, stop immediately and ask the user to sign in inside that EgoLite Space. Resume using the same `--space` once they confirm.
- **DOM Fallback**: If Flow updates its UI and `flow_worker.mjs` reports `SELECTOR_NOT_FOUND`, inspect the active Space with `ego-browser nodejs` (`page.snapshot()`) using [flow-dom-selectors.md](references/flow-dom-selectors.md).
- **Local Setup**: If `ego-browser` is not installed, follow [setup-macos.md](references/setup-macos.md).
