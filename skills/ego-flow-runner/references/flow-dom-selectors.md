# Google Flow (`flow.google.com`) DOM & Selector Reference

Use this reference when inspecting or recovering from UI changes inside an EgoLite Space via `ego-browser nodejs`.

## 1. Canonical URLs & Layouts

- **Home**: `https://flow.google.com/` (look for `New project` / `新建项目` / `Projects` tab, or `Get started` welcome screen).
- **Project Library**: `https://flow.google.com/project/<uuid>` (`classic` or `chats/media` view).
- **Project Chat View**: `https://flow.google.com/project/<uuid>/chat/...` — click `All media` (`所有媒体`) link or type `/` in the chat input and select `/image` (`Generate an image directly` / `直接生成图片`).

## 2. Core Accessible Control Labels (EN / ZH-CN / ZH-TW)

| Control | Accessible Name / Pattern |
|---|---|
| Prompt box (classic) | `What do you want to create?` / `您希望创作什么？` |
| Prompt box (direct image) | `Describe the image` / `请描述图片内容` |
| Flow Agent toggle | `Flow Agent` / `Flow 智能体` (keep `aria-pressed="false"` / unchecked) |
| Settings trigger | `Settings trigger` / `生成设置` / `生成設定` |
| Model family selector | `Select model family` / `选择模型系列` (choose `Nano Banana 3`) |
| Mode radio | `Image` / `图片` / `图像` |
| Aspect ratio | `Aspect ratio:` / `宽高比` (`16:9`, `9:16`, `1:1`, `4:3`, `3:4`) |
| Resolution radio/button | `1K`, `2K` |
| Output count | `x1` .. `x4` (or `×1` .. `×4`) |
| Credit quote | `0 credits` / `Generating will use 0 credits` / `0 点数` |
| Submit button | `Start generation` / `开始生成` / `開始生成` |
| Upload button | `Add media` / `在提示框中添加素材` -> `Upload media` / `上传媒体` |
| Card context menu | Right-click image tile (`Tile displaying a user's image`) or hover `More options` (`⋮`) -> `Download` / `下载` |
| Download submenu | `1K Original size` / `1K 原始尺寸` (`0` credits), `2K` / `2K Upscaled` / `2K 已高清重塑` (`0` credits on AI Pro up to 500/day), `4K` (paid — block unless approved) |

## 3. Manual Space Recovery Snippet

```js
const spaces = await listTaskSpaces();
const s = spaces.find((x) => x.name === "flow-worker-1");
const task = s.ownership === "agentDelegatedToUser"
  ? await takeOverTaskSpace("flow-worker-1")
  : s.ownership === "user"
    ? await claimTaskSpace("flow-worker-1")
    : await useTaskSpace("flow-worker-1");
const page = task.page("p1");
console.log(await page.url());
console.log(await page.snapshot());
```
