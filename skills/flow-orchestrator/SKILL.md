---
name: flow-orchestrator
description: >-
  Orchestrate parallel Nano Banana 3 image generation in Google Flow
  (flow.google.com) using a dedicated prompt architect subagent and 2-4
  parallel EgoLite worker subagents running in separate browser Spaces. Use
  when the user wants to turn an idea into multiple generated images, storyboards,
  character sheets, or concept batches on Google AI Pro without consuming AI
  credits. Don't use for single-file local code tasks or non-Google-Flow
  websites.
---

# Flow Orchestrator (Antigravity + Prompt Agent + 2–4 EgoLite Spaces)

Coordinate the 4-stage pipeline for zero-credit Nano Banana 3 image generation in Google Flow:

1. **Orchestrator (You)**: Clarify brief, resolution strategy, worker count (`2`–`4`), and local output folder.
2. **Image Prompt Agent (`flow-prompt-architect`)**: Transform the idea into crisp, consistent Nano Banana 3 prompts balanced across workers.
3. **Parallel EgoLite Workers (`ego-flow-worker` × 2–4)**: Execute batches simultaneously inside isolated EgoLite Spaces (`flow-worker-1` .. `flow-worker-4`).
4. **Google Flow (`https://flow.google.com/`)**: Generate `1K`/`2K` images and free `2K` upscales at `0` AI credits.

## Workflow

### Step 1: Confirm Scope & Quota Strategy

Check [nano-banana-3-limits.md](references/nano-banana-3-limits.md) if quota guidance is needed. Confirm or infer sensible defaults:

- **Workers**: `2` to `4` parallel Spaces (`min(4, max(2, jobCount))`, or `1` if the user only wants 1 image).
- **Resolution**:
  - Default to **`1K` native** (`150/day`) for rapid exploration and multi-variation runs.
  - Use **`1K` + `upscale2k: true`** (`500/day` free upscales) for large high-res batches.
  - Use **`2K` native** (`75/day`) for final hero graphics or dense typography.
- **Output folder**: Default to `./flow-outputs/<campaign-slug>/` inside the current workspace.
- **Preflight**: Ensure `ego-browser` is installed locally on macOS/Windows (see [setup-macos.md](../ego-flow-runner/references/setup-macos.md)).

### Step 2: Delegate Prompt Engineering (`flow-prompt-architect`)

Call `invoke_subagent` with `TypeName: "flow-prompt-architect"` (and `Role: "Image Prompt Architect"`), passing:
- The user's creative idea and aesthetic direction
- Desired number of images/variations, aspect ratio, resolution (`1K` or `2K`), and `upscale2k` preference
- Any local reference image paths and which traits must remain consistent
- Target `workerCount` (`2`–`4`)

Review the returned JSON plan (`jobs` array) for prompt quality, unique `id`s, and balanced `worker` assignments. See [prompt-engineering.md](references/prompt-engineering.md) if manual adjustments are needed.

### Step 3: Spawn 2–4 Parallel EgoLite Workers (`ego-flow-worker`)

Partition `jobs` by `worker` (`1..N`) and invoke `ego-flow-worker` subagents **concurrently in a single `invoke_subagent` call** (with `Workspace: "inherit"`).

Give each worker an explicit, isolated assignment:
- Distinct `Role`: e.g., `"Flow Worker 1"`, `"Flow Worker 2"`, `"Flow Worker 3"`, `"Flow Worker 4"`
- Distinct `spaceName`: `"flow-worker-1"`, `"flow-worker-2"`, `"flow-worker-3"`, `"flow-worker-4"`
- Distinct `projectUrl` (optional—if omitted, each worker creates its own clean Flow project so cards never collide across parallel workers)
- Absolute `outputDir` and its assigned `jobs` JSON slice
- Mode (`auto` or `dry-run` if user asked for a preview check first)

### Step 4: Handle Sign-In Handoffs & Collect Results

- Wait for all workers to report back (never poll in a loop).
- If any worker reports `HANDOFF_LOGIN_REQUIRED` or `SITE_VERIFICATION_REQUIRED`, pause and tell the user which EgoLite Space needs Google Sign-In or verification (`flow.google.com`). Once the user confirms they signed in, resume that worker with `send_message`.
- Once all workers complete, inspect the saved images (if needed) and present a concise table of file paths, dimensions/resolution, and any skipped/failed items.
