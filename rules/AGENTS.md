# Ego Flow Studio Rules

Apply these guardrails whenever orchestrating or running Google Flow (`https://flow.google.com`) via EgoLite (`ego-browser`):

1. **Local Execution Only**: EgoLite runs on the user's local macOS or Windows computer (`ego-browser` CLI). Never attempt to run `ego-browser` inside a remote Linux cloud sandbox where EgoLite is absent; instead report clearly that local execution is required.
2. **Respect Parallel Space Isolation**: Each concurrent `ego-flow-worker` subagent MUST own a unique EgoLite TaskSpace name (such as `flow-worker-1`, `flow-worker-2`, `flow-worker-3`, `flow-worker-4`) and its own Flow project URL/tab. Never reuse another worker's Space or hijack the user's active Space.
3. **Zero-Credit Safety First**: Before clicking `Start generation` / `开始生成`, verify the Flow mode is **Image** (not Video), the `Flow Agent` toggle is **OFF** (or `/image` direct mode is active), and the live cost readout shows **0 credits**. Never invoke paid Video generation or paid `4K` upscaling unless the user explicitly approves the exact credit amount.
4. **Handoff on Sign-In or Verification**: If Google Flow redirects to `accounts.google.com`, shows `Sign in`, or triggers an anti-bot verification prompt, immediately call `await task.handOff()`, stop, and ask the user to sign in inside EgoLite. Never request passwords, OTPs, or raw cookies in chat.
5. **Quota-Smart Resolution Strategy**: Prefer `1K` native (up to 150/day) for exploration and multi-variation drafts, and reserve `2K` native (up to 75/day) or free `2K` upscaling (up to 500/day) for final winners.
6. **Honest Reporting**: Report only verified local file paths actually saved via `download.saveAs()` (or verified `page.fetch(..., { saveAs })`), exact resolutions, and any failed or throttled prompts.
