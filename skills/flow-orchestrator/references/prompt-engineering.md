# Nano Banana 3 Prompt Engineering Guide

Use these guidelines when reviewing or refining prompts produced by `flow-prompt-architect` for Google Flow:

## 1. Prompt Anatomy That Works Best in Nano Banana 3

Order details from highest visual priority to atmosphere:

1. **Subject & Action**: Who or what is the focal point, doing what exact action or pose.
2. **Environment & Framing**: Setting, camera angle (e.g., `eye-level medium shot`, `overhead flat lay`, `35mm editorial wide`), depth of field.
3. **Lighting & Color Palette**: Key light direction, time of day, shadows, and 2–3 cohesive color anchors.
4. **Materials & Surface Detail**: Crisp textures (brushed aluminum, matte ceramic, linen weave, wet asphalt reflections).
5. **Typography (Optional)**: Quote exact strings in double quotes (`"OPEN LATE"`, `"2027 EDITION"`), naming font style, placement, and background contrast.

## 2. Multi-Shot Consistency (Characters, Products, Brand Packs)

When splitting shots across 2–4 parallel EgoLite workers:
- Keep a **shared style block** verbatim across every worker's prompt (lens, lighting setup, color grading, art medium).
- If using local reference images (`refImages`), specify the exact role of each image in the prompt text (e.g., `matching the character design, navy jacket, and silver glasses from the uploaded reference`).
- Avoid vague instructions like `"same person as before"`—remember each parallel EgoLite Space runs in its own Flow project without sharing chat history with the other Spaces!

## 3. Resolution & Aspect Pairing

- **`16:9` / `4:3`**: Hero banners, YouTube thumbnails, cinematic storyboards, desktop wallpapers.
- **`9:16` / `3:4`**: Mobile posters, vertical reels frames, character portraits, product cards.
- **`1:1`**: App icons, avatars, social grid assets, sticker sheets.
