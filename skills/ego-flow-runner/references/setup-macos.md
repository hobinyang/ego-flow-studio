# Installing EgoLite & Ego Flow Studio on macOS (Apple Silicon)

Use this checklist on your Mac before running `flow-orchestrator` or `ego-flow-runner`.

## 1. Install EgoLite (`citrolabs/ego-lite`)

1. Download the **Apple Silicon (`.dmg`)** build from [lite.ego.app](https://lite.ego.app/) (or via `https://github.com/citrolabs/ego-lite`).
2. Open the DMG and drag **ego lite** into `/Applications`.
3. Launch **ego lite** and complete first-run onboarding:
   - Choose whether to import your Chrome profile/logins (recommended so your Google AI Pro session carries over, or sign into Google directly inside EgoLite).
   - Confirm onboarding finishes so `ego-browser` is registered in `~/.local/bin/ego-browser`.
4. Verify in Terminal:
   ```bash
   export PATH="$HOME/.local/bin:$PATH"
   command -v ego-browser
   ego-browser nodejs -e "console.log('ego-browser ready')"
   ego-browser skill
   ```

## 2. Verify Google Flow Sign-In

1. Inside EgoLite, open `https://flow.google.com/`.
2. Confirm your **Google AI Pro** account is signed in and can open a project.
3. Keep EgoLite open (or let `ego-browser` launch it when needed).

## 3. Install & Enable the Plugin in Antigravity App

Choose either method on your Mac:

- **Via Antigravity CLI (`agy`)**:
  ```bash
  agy plugin install https://github.com/hobinyang/ego-flow-studio
  agy plugin list
  ```
- **Or clone directly into the global Antigravity Plugins folder** (works across all projects in Antigravity App):
  ```bash
  mkdir -p ~/.gemini/config/plugins
  git clone https://github.com/hobinyang/ego-flow-studio.git ~/.gemini/config/plugins/ego-flow-studio
  ```

After installing, open **Plugins > Installed** in Antigravity App (or restart Antigravity App) and confirm **Ego Flow Studio** is enabled.

## 4. Antigravity App Permissions Note

`ego-browser` connects to the local EgoLite desktop browser outside the terminal sandbox. In Antigravity App:
- Either approve unsandboxed/host runs for `ego-browser` when prompted, or add `ego-browser` / `node` rules under **Settings > Permissions** so parallel workers aren't blocked by sandbox limits.
