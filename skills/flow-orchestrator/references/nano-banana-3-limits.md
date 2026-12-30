# Google AI Pro + Google Flow Quotas (Nano Banana 3)

Reference limits for Google AI Pro accounts driving `https://flow.google.com/`:

| Action in Google Flow | Google AI Pro Daily Limit | AI Credits Consumed | Best Use Case |
|---|---|---|---|
| **Nano Banana 3 — Native `1K`** | Up to **150** images/day | **0** credits | Brainstorming, layout variants, `x2`–`x4` exploration across 2–4 parallel Spaces |
| **Nano Banana 3 — Native `2K`** | Up to **75** images/day | **0** credits | Final hero artwork, crisp dense typography, detailed product shots |
| **2K Upscale** (via card download/upscale) | Up to **500** upscales/day | **0** credits | Upgrading winning `1K` drafts to `2K` without using native `2K` allowance |
| **4K Upscale / Video (`Veo` / `Omni`)** | Credit-gated | Consumes credits | **Blocked by default** unless user explicitly approves the exact credit cost |

## Practical Notes

- **Multipliers (`x1`–`x4`)**: Setting output count to `x4` submits 1 prompt that produces 4 images and counts as 4 against your daily image allowance.
- **24-hour rolling reset**: Daily limits reset 24 hours after generation; failed or safety-blocked generations normally do not count.
- **Parallel Spaces do not multiply account quota**: Running 2–4 EgoLite Spaces in parallel speeds up generation throughput and keeps tasks isolated, while sharing the same signed-in Google AI Pro account's daily quota.
- **Rate-limit spacing**: If Google Flow returns a temporary throttle or `"unusual activity"` notice, pause new submissions across workers rather than retrying immediately.
