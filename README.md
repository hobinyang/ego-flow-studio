# Ego Flow Studio

Parallel Google Flow (`https://flow.google.com/`) Nano Banana 3 image generation plugin for Antigravity + **EgoLite** (`citrolabs/ego-lite`) on macOS and Windows.

## Architecture

1. **Orchestrator (`flow-orchestrator` skill)**: Takes a high-level creative idea, plans the image budget (`1K` exploration vs `2K` native / `2K` free upscale), delegates prompt design, and spawns 2–4 concurrent browser workers.
2. **Image Prompt Agent (`flow-prompt-architect` subagent)**: Dedicated prompt engineer (`model: pro`) that turns rough concepts into structured Nano Banana 3 prompts, aspect ratios, resolution choices, and parallel worker batches.
3. **2–4 Parallel EgoLite Workers (`ego-flow-worker` subagent + `ego-flow-runner` skill)**: Fast executor subagents (`model: flash`) that each run inside an isolated EgoLite **Space** (`flow-worker-1` .. `flow-worker-4`) driving `flow.google.com` with `ego-browser nodejs`.

## Google AI Pro Nano Banana 3 Daily Quotas (in Google Flow)

- **1K native**: up to 150 images/day (`0` AI credits)
- **2K native**: up to 75 images/day (`0` AI credits)
- **2K upscale**: up to 500 free upscales/day (`0` AI credits)

> **Tip**: Explore ideas and layouts with `1K` native across 2–4 parallel Spaces, then upscale winning images to `2K` for free—or generate final hero shots directly in `2K` native.

## Prerequisites (macOS Apple Silicon)

1. Install **EgoLite** (`https://lite.ego.app/`) and complete first-run onboarding (so `ego-browser` is registered in `~/.local/bin` and your Chrome session can be imported).
2. Open `https://flow.google.com/` inside EgoLite and confirm you are signed into your Google AI Pro account.
3. Install this plugin on your Mac (either via Antigravity CLI or directly into Antigravity App's global plugins folder):
   ```bash
   # Via Antigravity CLI:
   agy plugin install https://github.com/hobinyang/ego-flow-studio

   # Or clone directly for Antigravity App:
   git clone https://github.com/hobinyang/ego-flow-studio.git ~/.gemini/config/plugins/ego-flow-studio
   ```
   Then restart Antigravity App (or open **Plugins > Installed**) and confirm **Ego Flow Studio** is enabled.
4. Set command/sandbox permissions in Antigravity App so local `ego-browser` commands can reach the EgoLite desktop runtime outside the terminal sandbox.

## Quick Prompts

- `/flow-orchestrator Verify my local EgoLite + Google Flow setup`
- `/flow-orchestrator Generate 4 cozy cyberpunk bookshop concepts in 16:9 at 1K across 4 parallel Spaces`
- `/flow-orchestrator Create a 4-angle product render batch at 2K native and save into ./renders`
