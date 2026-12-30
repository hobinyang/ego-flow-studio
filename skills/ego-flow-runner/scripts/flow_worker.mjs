#!/usr/bin/env node
/**
 * EgoLite Google Flow Worker (macOS / Windows local execution via ego-browser).
 * Drives https://flow.google.com/ inside one isolated EgoLite TaskSpace.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const RESULT_MARKER = "__EGO_FLOW_RESULT__:";
const FLOW_HOME_URL = "https://flow.google.com/";

export function printHelp() {
  console.log(`Ego Flow Worker - Drive Google Flow in an isolated EgoLite TaskSpace

Usage:
  node flow_worker.mjs preflight
  node flow_worker.mjs inspect --space <name> [--project <url>] [--keep]
  node flow_worker.mjs run --space <name> --jobs <path> --out <dir> [options]
  node flow_worker.mjs --self-test

Options:
  --space <name>       Unique EgoLite TaskSpace name (required for inspect/run)
  --jobs <path>        Path to JSON job file ({ defaults?, jobs: [...] } or [...])
  --out <dir>          Output directory for downloaded images (required for run)
  --project <url>      Existing Google Flow /project/<uuid> URL (optional)
  --dry-run            Configure Flow, verify 0 credits, fill prompt, do NOT submit
  --keep               Keep the TaskSpace tab open after finishing
  --allow-paid         Allow >0 credit operations (4K upscale / paid models)
  --timeout-ms <ms>    Per-job generation timeout in ms (default: 240000)
  --help               Show this help message
`);
}

export function parseArgs(argv) {
  const args = argv.slice(2);
  if (!args.length || args.includes("--help") || args.includes("-h")) {
    return { cmd: "help", flags: {} };
  }
  if (args.includes("--self-test")) {
    return { cmd: "self-test", flags: {} };
  }
  const cmd = args[0];
  const flags = {
    space: null,
    jobs: null,
    out: null,
    project: null,
    dryRun: false,
    keep: false,
    allowPaid: false,
    timeoutMs: 240_000,
  };
  for (let i = 1; i < args.length; i++) {
    const k = args[i];
    if (k === "--dry-run") flags.dryRun = true;
    else if (k === "--keep") flags.keep = true;
    else if (k === "--allow-paid") flags.allowPaid = true;
    else if (k === "--space") flags.space = args[++i] ?? null;
    else if (k === "--jobs") flags.jobs = args[++i] ?? null;
    else if (k === "--out") flags.out = args[++i] ?? null;
    else if (k === "--project") flags.project = args[++i] ?? null;
    else if (k === "--timeout-ms") flags.timeoutMs = Number(args[++i]);
    else throw new Error(`Unknown flag: ${k}`);
  }
  if (!["preflight", "inspect", "run"].includes(cmd)) {
    throw new Error(`Unknown command: ${cmd}`);
  }
  if ((cmd === "inspect" || cmd === "run") && !flags.space) {
    throw new Error(`--space <name> is required for '${cmd}'`);
  }
  if (cmd === "run") {
    if (!flags.jobs) throw new Error("--jobs <path> is required for 'run'");
    if (!flags.out) throw new Error("--out <dir> is required for 'run'");
    if (!Number.isFinite(flags.timeoutMs) || flags.timeoutMs < 10_000) {
      throw new Error("--timeout-ms must be >= 10000");
    }
  }
  return { cmd, flags };
}

export function normalizeJobs(raw) {
  const defaults = Array.isArray(raw) ? {} : (raw?.defaults ?? {});
  const list = Array.isArray(raw) ? raw : raw?.jobs;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("Jobs file must contain a non-empty 'jobs' array");
  }
  const seenIds = new Set();
  return list.map((item, idx) => {
    const id = String(item?.id || `shot-${String(idx + 1).padStart(2, "0")}`)
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "-");
    if (!id || seenIds.has(id)) {
      throw new Error(`Duplicate or empty job id: ${id}`);
    }
    seenIds.add(id);
    const prompt = String(item?.prompt || "").trim();
    if (!prompt) throw new Error(`Job '${id}' is missing a non-empty prompt`);
    const count = Number(item?.count ?? defaults.count ?? 1);
    if (!Number.isInteger(count) || count < 1 || count > 4) {
      throw new Error(`Job '${id}' count must be an integer 1..4 (got ${count})`);
    }
    const resolution = String(item?.resolution ?? defaults.resolution ?? "1K").toUpperCase();
    if (!["1K", "2K"].includes(resolution)) {
      throw new Error(`Job '${id}' resolution must be 1K or 2K (got ${resolution})`);
    }
    const aspect = String(item?.aspect ?? defaults.aspect ?? "16:9").trim();
    if (!["16:9", "9:16", "1:1", "4:3", "3:4"].includes(aspect)) {
      throw new Error(`Job '${id}' unsupported aspect ratio '${aspect}'`);
    }
    const model = String(item?.model ?? defaults.model ?? "Nano Banana 3").trim();
    const upscale2k = Boolean(item?.upscale2k ?? defaults.upscale2k ?? false);
    const refImages = Array.isArray(item?.refImages)
      ? item.refImages.map((p) => path.resolve(String(p)))
      : [];
    return { id, prompt, model, aspect, resolution, count, upscale2k, refImages };
  });
}

export function parseCreditAmount(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  const m = s.match(/(?:^|[^\d,])(\d{1,3}(?:,\d{3})+|\d+)\s*(?:(?:AI\s*)?credits?|(?:[个個]\s*)?(?:AI\s*)?(?:点数|點數|积分|積分|點))/i);
  if (!m) return null;
  return Number(m[1].replace(/,/g, ""));
}

export function pickDownloadOption(options, { resolution = "1K", upscale2k = false, allowPaid = false } = {}) {
  const normalized = options.map((opt, idx) => ({
    idx,
    text: String(opt?.text || "").replace(/\s+/g, " ").trim(),
    credits: parseCreditAmount(opt?.text),
  }));
  const safe = normalized.filter((o) => {
    if (/4K/i.test(o.text) && !allowPaid) return false;
    if (o.credits !== null && o.credits > 0 && !allowPaid) return false;
    return true;
  });
  if (!safe.length) return null;
  if (upscale2k || resolution === "2K") {
    const match2k = safe.find((o) => /\b2K\b/i.test(o.text));
    if (match2k) return match2k;
  }
  const orig1k = safe.find((o) => /\b1K\b/i.test(o.text) && /(Original size|原始尺寸|原始大小)/i.test(o.text));
  if (orig1k) return orig1k;
  const origAny = safe.find((o) => /(Original size|原始尺寸|原始大小)/i.test(o.text));
  if (origAny) return origAny;
  return safe[0];
}

export function findEgoBrowser() {
  const candidates = [
    process.env.EGO_BROWSER_BIN,
    path.join(os.homedir(), ".local", "bin", "ego-browser"),
    "/opt/homebrew/bin/ego-browser",
    "/usr/local/bin/ego-browser",
  ].filter(Boolean);
  for (const cand of candidates) {
    try {
      fs.accessSync(cand, fs.constants.X_OK);
      if (fs.statSync(cand).isFile()) return cand;
    } catch {}
  }
  const pathDirs = String(process.env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const cand = path.join(dir, process.platform === "win32" ? "ego-browser.exe" : "ego-browser");
    try {
      fs.accessSync(cand, fs.constants.X_OK);
      if (fs.statSync(cand).isFile()) return cand;
    } catch {}
  }
  return null;
}

async function runEgoNodeScript(egoBin, scriptText, timeoutMs = 300_000) {
  return await new Promise((resolve, reject) => {
    const child = execFile(
      egoBin,
      ["nodejs"],
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const combined = `${stdout || ""}\n${stderr || ""}`;
        const lines = combined.split(/\r?\n/);
        for (let i = lines.length - 1; i >= 0; i--) {
          const line = lines[i].trim();
          if (line.startsWith(RESULT_MARKER)) {
            try {
              return resolve({ parsed: JSON.parse(line.slice(RESULT_MARKER.length)), raw: combined });
            } catch (parseErr) {
              return reject(new Error(`Malformed JSON marker from ego-browser: ${parseErr.message}`));
            }
          }
        }
        if (err) {
          return reject(new Error(`ego-browser failed: ${err.message}\n${lines.slice(-20).join("\n")}`));
        }
        return reject(new Error(`ego-browser returned no result marker.\n${lines.slice(-20).join("\n")}`));
      },
    );
    child.stdin.end(scriptText, "utf8");
  });
}

export function buildInspectScript({ spaceName, projectUrl, keep }) {
  return `
const fs = await import("node:fs/promises");
const RESULT_MARKER = ${JSON.stringify(RESULT_MARKER)};
const SPACE_NAME = ${JSON.stringify(spaceName)};
const TARGET_URL = ${JSON.stringify(projectUrl || FLOW_HOME_URL)};
const KEEP = ${JSON.stringify(Boolean(keep))};

const spaces = await listTaskSpaces();
const existing = spaces.find((s) => s.name === SPACE_NAME);
const task = !existing
  ? await createTaskSpace(SPACE_NAME)
  : existing.ownership === "user"
    ? await claimTaskSpace(SPACE_NAME)
    : existing.ownership === "agentDelegatedToUser"
      ? await takeOverTaskSpace(SPACE_NAME)
      : await useTaskSpace(SPACE_NAME);

const page = existing?.ownership === "agentDelegatedToUser" ? (task.userPage() || task.page("p1")) : task.page("p1");
const curUrl = await page.url();
if (!curUrl || !curUrl.startsWith("https://flow.google.com/")) {
  await page.goto(TARGET_URL);
}

const info = await page.evaluate(() => {
  const url = location.href;
  const text = (document.body?.innerText || "").replace(/\\s+/g, " ").trim();
  const isAuth = location.hostname === "accounts.google.com"
    || [...document.querySelectorAll("button, a")].some((el) => /^(Sign in|登录|登入)$/i.test((el.innerText || "").trim()));
  const buttons = [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().width > 0);
  const hasSettings = buttons.some((b) => /^(Settings trigger|生成设置|生成設定)$/i.test(b.getAttribute("aria-label") || b.innerText.trim()));
  const hasNewProject = buttons.some((b) => /^(New project|新建项目|创建项目|新建專案)$/i.test(b.getAttribute("aria-label") || b.innerText.trim()));
  const hasGetStarted = buttons.some((b) => /^(Get started|开始使用|開始使用)$/i.test(b.getAttribute("aria-label") || b.innerText.trim()));
  return {
    url,
    title: document.title,
    isAuth,
    hasSettings,
    hasNewProject,
    hasGetStarted,
    snippet: text.slice(0, 400),
  };
});

if (info.isAuth) {
  await task.handOff();
  console.log(RESULT_MARKER + JSON.stringify({
    status: "HANDOFF_LOGIN_REQUIRED",
    spaceName: SPACE_NAME,
    url: info.url,
    message: "Google Sign-In required inside EgoLite Space " + SPACE_NAME,
  }));
} else {
  await task.finish({ keep: KEEP ? [page.label] : [] });
  console.log(RESULT_MARKER + JSON.stringify({
    status: "OK",
    spaceName: SPACE_NAME,
    ...info,
  }));
}
`;
}

export function buildRunScript(cfg) {
  return `
const fs = await import("node:fs/promises");
const path = await import("node:path");
const CFG = ${JSON.stringify(cfg)};
const RESULT_MARKER = ${JSON.stringify(RESULT_MARKER)};
const FLOW_HOME = ${JSON.stringify(FLOW_HOME_URL)};

const emit = (obj) => console.log(RESULT_MARKER + JSON.stringify(obj));

const spaces = await listTaskSpaces();
const existing = spaces.find((s) => s.name === CFG.spaceName);
const task = !existing
  ? await createTaskSpace(CFG.spaceName)
  : existing.ownership === "user"
    ? await claimTaskSpace(CFG.spaceName)
    : existing.ownership === "agentDelegatedToUser"
      ? await takeOverTaskSpace(CFG.spaceName)
      : await useTaskSpace(CFG.spaceName);

const page = existing?.ownership === "agentDelegatedToUser" ? (task.userPage() || task.page("p1")) : task.page("p1");

async function checkAuthOrBlockers() {
  return await page.evaluate(() => {
    const url = location.href;
    const text = (document.body?.innerText || "").replace(/\\s+/g, " ").trim();
    const needsSignIn = location.hostname === "accounts.google.com"
      || [...document.querySelectorAll("button, a")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && /^(Sign in|登录|登入)$/i.test((el.innerText || "").trim());
      });
    const hasCaptcha = Boolean(document.querySelector('iframe[src*="recaptcha"], iframe[title*="recaptcha" i]'))
      || /unusual activity|异常活动|異常活動|verify you are human/i.test(text);
    return { url, needsSignIn, hasCaptcha };
  });
}

async function ensureProjectReady() {
  const curUrl = await page.url();
  const targetUrl = CFG.projectUrl || FLOW_HOME;
  if (!curUrl || !curUrl.startsWith("https://flow.google.com/")) {
    await page.goto(targetUrl);
  } else if (CFG.projectUrl && !curUrl.startsWith(CFG.projectUrl.replace(/\\/$/, ""))) {
    await page.goto(CFG.projectUrl);
  }

  let gate = await checkAuthOrBlockers();
  if (gate.needsSignIn || gate.hasCaptcha) {
    await task.handOff();
    emit({
      status: gate.hasCaptcha ? "SITE_VERIFICATION_REQUIRED" : "HANDOFF_LOGIN_REQUIRED",
      spaceName: CFG.spaceName,
      url: gate.url,
    });
    return false;
  }

  // Click Get started / New project if on landing page
  for (let step = 0; step < 6; step++) {
    const state = await page.evaluate(() => {
      const url = location.href;
      const isProject = /^https:\\/\\/flow\\.google\\.com\\/(?:u\\/\\d+\\/)?project\\/[0-9a-f-]{36}/i.test(url);
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const btns = [...document.querySelectorAll("button")].filter(vis);
      const label = (b) => (b.getAttribute("aria-label") || b.innerText || "").replace(/\\s+/g, " ").trim();
      const getStarted = btns.find((b) => /^(Get started|开始使用|開始使用)$/i.test(label(b)));
      const newProject = btns.find((b) => /^(New project|新建项目|创建项目|新建專案)$/i.test(label(b)));
      const allMedia = [...document.querySelectorAll("a[href]")].filter(vis).find((a) => /^(All media|所有媒体|全部媒体|所有媒體)$/i.test(label(a)));
      return { url, isProject, hasGetStarted: Boolean(getStarted), hasNewProject: Boolean(newProject), hasAllMedia: Boolean(allMedia) };
    });
    if (state.isProject && !state.url.includes("/chat/")) break;
    if (state.isProject && state.url.includes("/chat/") && state.hasAllMedia) {
      await page.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const a = [...document.querySelectorAll("a[href]")].filter(vis).find((x) => /^(All media|所有媒体|全部媒体|所有媒體)$/i.test((x.getAttribute("aria-label") || x.innerText || "").trim()));
        a?.click();
      });
      await page.waitForFunction(() => !location.href.includes("/chat/"), undefined, { timeout: 10_000 }).catch(() => {});
      break;
    }
    if (state.hasGetStarted) {
      await page.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find((x) => /^(Get started|开始使用|開始使用)$/i.test((x.getAttribute("aria-label") || x.innerText || "").trim()));
        b?.click();
      });
      await page.waitForFunction(() => document.querySelectorAll("button").length > 0, undefined, { timeout: 5_000 });
      continue;
    }
    if (state.hasNewProject) {
      await page.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find((x) => /^(New project|新建项目|创建项目|新建專案)$/i.test((x.getAttribute("aria-label") || x.innerText || "").trim()));
        b?.click();
      });
      await page.waitForFunction(() => /\\/project\\//i.test(location.href), undefined, { timeout: 15_000 });
      continue;
    }
    if (state.isProject) break;
    await new Promise((r) => setTimeout(r, 800));
  }

  gate = await checkAuthOrBlockers();
  if (gate.needsSignIn || gate.hasCaptcha) {
    await task.handOff();
    emit({
      status: gate.hasCaptcha ? "SITE_VERIFICATION_REQUIRED" : "HANDOFF_LOGIN_REQUIRED",
      spaceName: CFG.spaceName,
      url: gate.url,
    });
    return false;
  }
  return true;
}

async function ensureDirectImageEditor() {
  const state = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const label = (el) => (el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("data-placeholder") || el.innerText || "").replace(/\\s+/g, " ").trim();
    const agentToggle = [...document.querySelectorAll('[role="checkbox"], [role="switch"], button[aria-pressed]')].filter(vis)
      .find((el) => /^Flow (?:Agent|智能体|智能體)$/i.test(label(el)));
    if (agentToggle && (agentToggle.getAttribute("aria-checked") === "true" || agentToggle.getAttribute("aria-pressed") === "true")) {
      agentToggle.click();
    }
    const settingsBtn = [...document.querySelectorAll("button")].filter(vis)
      .find((b) => /^(Settings trigger|生成设置|生成設定)$/i.test(label(b)));
    const chatInput = [...document.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]')].filter(vis)
      .find((el) => /Describe your goal|for direct prompting|直接输入提示词|直接輸入提示詞/i.test(label(el)));
    return { hasSettingsBtn: Boolean(settingsBtn), hasChatInput: Boolean(chatInput) };
  });

  if (!state.hasSettingsBtn && state.hasChatInput) {
    // Modern Flow chat layout: trigger /image direct prompt mode
    await fillPrompt("/");
    await page.waitForFunction(() => [...document.querySelectorAll('[role="option"], [role="menuitem"], [role="listitem"], button')]
      .some((el) => /^\\/image\\b/i.test((el.innerText || "").trim())), undefined, { timeout: 5000 }).catch(() => {});
    const switched = await page.evaluate(() => {
      const opt = [...document.querySelectorAll('[role="option"], [role="menuitem"], [role="listitem"], button')]
        .find((el) => /^\\/image\\b/i.test((el.innerText || "").trim()));
      if (!opt) return false;
      opt.click();
      return true;
    });
    if (switched) {
      await page.waitForFunction(() => [...document.querySelectorAll("button")]
        .some((b) => /^(Settings trigger|生成设置|生成設定)$/i.test((b.getAttribute("aria-label") || b.innerText || "").replace(/\\s+/g, " ").trim())), undefined, { timeout: 5000 }).catch(() => {});
    }
  }
  return state;
}

async function configureSettings(job) {
  // Open Settings popover if closed
  const opened = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const label = (el) => (el.getAttribute("aria-label") || el.innerText || "").replace(/\\s+/g, " ").trim();
    const modelBtn = [...document.querySelectorAll("button")].filter(vis).find((b) => /^(Select model family|选择模型系列|選擇模型系列)$/i.test(label(b)));
    if (modelBtn) return true;
    const trig = [...document.querySelectorAll("button")].filter(vis).find((b) => /^(Settings trigger|生成设置|生成設定)$/i.test(label(b)));
    if (!trig) return false;
    trig.click();
    return true;
  });
  if (!opened) throw new Error("SELECTOR_NOT_FOUND: Settings trigger button not found");
  await page.waitForFunction(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return [...document.querySelectorAll('[role="radio"], button')].some((el) => vis(el) && /^(Image|图片|图像|圖片|Select model family|选择模型系列)$/i.test((el.getAttribute("aria-label") || el.innerText || "").replace(/\\s+/g, " ").trim()));
  }, undefined, { timeout: 6000 });

  // Select Mode=Image, Aspect, Resolution (if present), Count
  await page.evaluate((jobCfg) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
    const clickRadio = (re) => {
      const radios = [...document.querySelectorAll('[role="radio"]')].filter(vis);
      const target = radios.find((r) => {
        const lines = String(r.innerText || "").split("\\n").map((l) => l.trim()).filter(Boolean);
        return lines.some((l) => re.test(l)) || re.test(clean(r.innerText)) || re.test(clean(r.getAttribute("aria-label")));
      });
      if (target && target.getAttribute("aria-checked") !== "true") target.click();
      return Boolean(target);
    };
    clickRadio(/^(Image|图片|图像|圖片|圖像)$/i);
    clickRadio(new RegExp("^(?:.*\\\\b)?" + jobCfg.aspect + "(?:\\\\b.*)?$", "i"));
    clickRadio(new RegExp("^[x×]\\\\s*" + jobCfg.count + "$", "i"));
    clickRadio(new RegExp("^" + jobCfg.resolution + "(?:\\\\b|$)", "i"));
  }, job);

  // Select Aspect dropdown if not a radio group
  const needAspectMenu = await page.evaluate((aspect) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const radioSelected = [...document.querySelectorAll('[role="radio"]')].filter(vis)
      .some((r) => r.getAttribute("aria-checked") === "true" && (r.innerText || "").includes(aspect));
    if (radioSelected) return false;
    const btn = [...document.querySelectorAll("button")].filter(vis).find((b) => /^(Aspect ratio|宽高比|画幅|長寬比)[：:]/i.test(b.getAttribute("aria-label") || ""));
    if (btn && !(btn.getAttribute("aria-label") || "").includes(aspect)) { btn.click(); return true; }
    return false;
  }, job.aspect);
  if (needAspectMenu) {
    await page.waitForFunction(() => document.querySelectorAll('[role="menuitemradio"]').length > 0, undefined, { timeout: 4000 }).catch(() => {});
    await page.evaluate((aspect) => {
      const item = [...document.querySelectorAll('[role="menuitemradio"]')].find((m) => (m.innerText || "").includes(aspect));
      item?.click();
    }, job.aspect);
  }

  // Select Model family
  const modelStatus = await page.evaluate((wantedModel) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const norm = (s) => String(s || "").replace(/[^a-z0-9.\\s]/gi, "").replace(/\\s+/g, " ").trim().toLowerCase();
    const btn = [...document.querySelectorAll("button")].filter(vis).find((b) => /^(Select model family|选择模型系列|選擇模型系列)$/i.test((b.getAttribute("aria-label") || "").trim()));
    if (!btn) return { foundBtn: false };
    if (norm(btn.innerText).includes(norm(wantedModel))) return { foundBtn: true, alreadySelected: true };
    btn.click();
    return { foundBtn: true, alreadySelected: false };
  }, job.model);
  if (!modelStatus.foundBtn) throw new Error("SELECTOR_NOT_FOUND: Select model family button not found");
  if (!modelStatus.alreadySelected) {
    await page.waitForFunction(() => document.querySelectorAll('[role="menuitem"], [role="option"]').length > 0, undefined, { timeout: 5000 });
    const picked = await page.evaluate((wantedModel) => {
      const norm = (s) => String(s || "").replace(/[^a-z0-9.\\s]/gi, "").replace(/\\s+/g, " ").trim().toLowerCase();
      const items = [...document.querySelectorAll('[role="menuitem"], [role="option"]')];
      const match = items.find((m) => norm(m.innerText).includes(norm(wantedModel)));
      if (!match) return { ok: false, available: items.map((m) => m.innerText.trim()) };
      match.click();
      return { ok: true, chosen: match.innerText.trim() };
    }, job.model);
    if (!picked.ok) throw new Error("MODEL_NOT_FOUND: Could not find '" + job.model + "'. Available: " + JSON.stringify(picked.available));
  }

  // Read live credit indicator before closing settings
  const creditInfo = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const text = [...document.querySelectorAll("a, span, div, p")].filter(vis)
      .map((e) => (e.getAttribute("aria-label") || e.innerText || "").replace(/\\s+/g, " ").trim())
      .find((t) => /will use \\d+ credits?|\\b\\d+\\s*(?:AI\\s*)?credits?|\\d+\\s*(?:个)?(?:点数|點數|积分)/i.test(t));
    return text || "";
  });

  // Close settings popover if open so canvas & prompt box are unobstructed
  await page.keyboard.press("Escape");
  return creditInfo;
}

async function uploadRefs(refImages) {
  if (!refImages || !refImages.length) return [];
  const uploaded = [];
  for (const filePath of refImages) {
    await fs.access(filePath);
    const addClicked = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const btn = [...document.querySelectorAll("button")].filter(vis).find((b) => /Add media|添加素材|新增媒體/i.test(b.getAttribute("aria-label") || b.innerText || ""));
      if (!btn) return false;
      btn.click();
      return true;
    });
    if (!addClicked) throw new Error("SELECTOR_NOT_FOUND: Add media button not found");
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.getBoundingClientRect().width > 0 && /Upload media|上传媒体|上傳媒體/i.test(b.innerText || "")), undefined, { timeout: 6000 });
    const uploadRect = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.getBoundingClientRect().width > 0 && /Upload media|上传媒体|上傳媒體/i.test(x.innerText || ""));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (!uploadRect) throw new Error("SELECTOR_NOT_FOUND: Upload media button not found");
    const chooserPromise = page.waitForFileChooser({ timeout: 10_000 });
    await page.mouse.click(uploadRect.x, uploadRect.y, { label: "upload reference image" });
    const chooser = await chooserPromise;
    await chooser.setFiles([filePath]);
    await page.waitForFunction((fname) => {
      return [...document.querySelectorAll('[role="option"], img')].some((el) => (el.innerText || el.getAttribute("alt") || "").includes(fname));
    }, path.basename(filePath), { timeout: 60_000 }).catch(() => {});
    uploaded.push(filePath);
    await page.keyboard.press("Escape");
  }
  return uploaded;
}

async function fillPrompt(promptText) {
  const ok = await page.evaluate((text) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const boxes = [...document.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]')].filter(vis);
    const target = boxes.find((el) => /create|image|goal|创作|描述|提示/i.test((el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("data-placeholder") || ""))) || boxes[0];
    if (!target) return false;
    target.focus();
    if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") {
      const proto = target.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(target, text);
      else target.value = text;
      target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(target);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("insertText", false, text);
    }
    return true;
  }, promptText);
  if (!ok) throw new Error("SELECTOR_NOT_FOUND: Prompt input box not found");
}

async function readTiles() {
  return await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const imgs = [...document.querySelectorAll('img[data-media-id], img[src*="/asb/"]')].filter(vis);
    return imgs.map((img) => {
      const r = img.getBoundingClientRect();
      const mediaId = img.getAttribute("data-media-id") || "";
      const srcBase = String(img.src || "").replace(/=[^=\\/]*$/, "");
      return {
        key: mediaId || srcBase,
        mediaId,
        src: img.src,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
      };
    });
  });
}

function parseCreditsLocal(s) {
  const txt = String(s || "").replace(/\\s+/g, " ").trim();
  const m = txt.match(/(?:^|[^\\d,])(\\d{1,3}(?:,\\d{3})+|\\d+)\\s*(?:(?:AI\\s*)?credits?|(?:[个個]\\s*)?(?:AI\\s*)?(?:点数|點數|积分|積分|點))/i);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

await fs.mkdir(CFG.outDir, { recursive: true });
const ready = await ensureProjectReady();
if (!ready) {
  // Handed off cleanly above
} else {
  await ensureDirectImageEditor();
  const projectUrl = await page.url();
  const results = [];

  for (const job of CFG.jobs) {
    await uploadRefs(job.refImages);
    const creditText = await configureSettings(job);
    const creditCost = parseCreditsLocal(creditText);
    if (creditCost !== null && creditCost > 0 && !CFG.allowPaid) {
      results.push({ id: job.id, status: "PAID_CREDITS_BLOCKED", creditText, creditCost });
      continue;
    }
    if (creditCost === null && !CFG.allowPaid) {
      results.push({ id: job.id, status: "COST_UNVERIFIED", creditText });
      continue;
    }
    await fillPrompt(job.prompt);

    if (CFG.dryRun) {
      results.push({ id: job.id, status: "DRY_RUN_READY", creditCost, creditText, model: job.model, aspect: job.aspect, resolution: job.resolution, count: job.count });
      continue;
    }

    const beforeTiles = await readTiles();
    const beforeKeys = new Set(beforeTiles.map((t) => t.key));

    const startRect = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const b = [...document.querySelectorAll("button")].filter(vis).find((x) => /^(Start generation|开始生成|開始生成|Generate|Create)$/i.test((x.getAttribute("aria-label") || x.innerText || "").trim()));
      if (!b || b.disabled || b.getAttribute("aria-disabled") === "true") return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (!startRect) throw new Error("SELECTOR_NOT_FOUND: Start generation button not enabled or missing");
    await page.mouse.click(startRect.x, startRect.y, { label: "start Flow generation" });

    // Wait for new tiles to render and pending badges to clear
    const deadline = Date.now() + CFG.timeoutMs;
    let newTiles = [];
    let blocker = null;
    while (Date.now() < deadline) {
      const state = await page.evaluate((known) => {
        const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const txt = (document.body?.innerText || "").replace(/\\s+/g, " ");
        const rateHit = /daily limit|quota reached|unusual activity|异常活动|超出每日|每日上限/i.test(txt);
        const policyHit = /violates|safety policy|content policy|违反.*政策/i.test(txt);
        const pending = [...document.querySelectorAll('[aria-label], span, div')].filter(vis)
          .some((e) => /^(?:Queued|In queue|排队中|正在排队|\\d{1,2}%)$/i.test((e.innerText || "").trim()));
        const imgs = [...document.querySelectorAll('img[data-media-id], img[src*="/asb/"]')].filter(vis);
        const fresh = imgs.map((img) => {
          const r = img.getBoundingClientRect();
          const key = img.getAttribute("data-media-id") || String(img.src || "").replace(/=[^=\\/]*$/, "");
          return { key, mediaId: img.getAttribute("data-media-id") || "", src: img.src, x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }).filter((t) => !known.includes(t.key));
        return { rateHit, policyHit, pending, fresh };
      }, [...beforeKeys]);

      if (state.rateHit) { blocker = "RATE_LIMITED"; break; }
      if (state.policyHit) { blocker = "CONTENT_POLICY"; break; }
      if (state.fresh.length >= job.count && !state.pending) {
        newTiles = state.fresh.slice(0, job.count);
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }

    if (blocker) {
      results.push({ id: job.id, status: blocker });
      if (blocker === "RATE_LIMITED") break;
      continue;
    }
    if (!newTiles.length) {
      results.push({ id: job.id, status: "TIMEOUT" });
      continue;
    }

    const files = [];
    for (let idx = 0; idx < newTiles.length; idx++) {
      const tile = newTiles[idx];
      // Right-click tile to open context menu; fall back to hover + More options button
      await page.mouse.click(tile.x, tile.y, { button: "right", label: "open image tile menu" });
      let menuOpen = await page.waitForFunction(() => [...document.querySelectorAll('[role="menuitem"]')].some((m) => /^(Download|下载|下載)$/i.test((m.innerText || "").trim())), undefined, { timeout: 2000 }).then(() => true, () => false);
      if (!menuOpen) {
        await page.mouse.move(tile.x, tile.y, { label: "hover image tile" });
        const moreRect = await page.evaluate(({ tx, ty }) => {
          const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
          const btns = [...document.querySelectorAll("button")].filter(vis)
            .filter((b) => /more options|更多选项|更多選項|more_vert/i.test((b.getAttribute("aria-label") || b.innerText || "").trim()));
          btns.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return Math.hypot(ra.left - tx, ra.top - ty) - Math.hypot(rb.left - tx, rb.top - ty);
          });
          if (!btns.length) return null;
          const r = btns[0].getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }, { tx: tile.x, ty: tile.y });
        if (moreRect) {
          await page.mouse.click(moreRect.x, moreRect.y, { label: "open tile more options" });
          await page.waitForFunction(() => [...document.querySelectorAll('[role="menuitem"]')].some((m) => /^(Download|下载|下載)$/i.test((m.innerText || "").trim())), undefined, { timeout: 4000 });
        }
      }

      // Arm downloadPromise BEFORE clicking Download (in case click downloads directly without submenu)
      const downloadPromise = page.waitForEvent("download", { timeout: 90_000 });
      await page.evaluate(() => {
        const dl = [...document.querySelectorAll('[role="menuitem"]')].find((m) => /^(Download|下载|下載)$/i.test((m.innerText || "").trim()));
        dl?.click();
      });

      // Check if resolution submenu appears (1K Original size / 2K Upscaled / 4K)
      const hasSubmenu = await page.waitForFunction(() => [...document.querySelectorAll('[role="menuitem"]')].some((m) => /Original size|原始尺寸|原始大小|1K|2K/i.test(m.innerText || "")), undefined, { timeout: 2500 }).then(() => true, () => false);
      if (hasSubmenu) {
        const subItems = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((m, i) => ({ i, text: (m.innerText || "").replace(/\\s+/g, " ").trim() })));
        const safeItems = subItems.filter((o) => CFG.allowPaid || !/4K|\\b[1-9]\\d*\\s*(?:credits?|点数|點數)/i.test(o.text));
        let chosen = null;
        if (job.upscale2k || job.resolution === "2K") {
          chosen = safeItems.find((o) => /\\b2K\\b/i.test(o.text));
        }
        if (!chosen) chosen = safeItems.find((o) => /1K.*(?:Original|原始)|(?:Original|原始)/i.test(o.text)) || safeItems[0];
        if (!chosen) throw new Error("PAID_DOWNLOAD_BLOCKED: Only paid download options available: " + JSON.stringify(subItems));
        await page.evaluate((idxToClick) => {
          const items = [...document.querySelectorAll('[role="menuitem"]')];
          items[idxToClick]?.click();
        }, chosen.i);
      }

      const dl = await downloadPromise;
      const ext = path.extname(dl.suggestedFilename() || "") || ".png";
      const suffix = newTiles.length > 1 ? "_" + String(idx + 1) : "";
      const outPath = path.join(CFG.outDir, job.id + suffix + ext);
      await dl.saveAs(outPath);
      const stat = await fs.stat(outPath);
      files.push({ path: outPath, bytes: stat.size, mediaId: tile.mediaId });
    }
    results.push({ id: job.id, status: "OK", files });
  }

  await task.finish({ keep: CFG.keep ? [page.label] : [] });
  emit({
    status: "OK",
    spaceName: CFG.spaceName,
    projectUrl,
    results,
  });
}
`;
}

export async function runSelfTest() {
  // 1. CLI arg parsing
  const parsed = parseArgs([
    "node",
    "flow_worker.mjs",
    "run",
    "--space",
    "flow-worker-1",
    "--jobs",
    "/tmp/jobs.json",
    "--out",
    "/tmp/out",
    "--dry-run",
  ]);
  assert.equal(parsed.cmd, "run");
  assert.equal(parsed.flags.space, "flow-worker-1");
  assert.equal(parsed.flags.dryRun, true);

  // 2. Job normalization
  const jobs = normalizeJobs({
    defaults: { aspect: "16:9", resolution: "1K" },
    jobs: [
      { id: "hero", prompt: "Cinematic espresso bar", resolution: "2K", count: 2 },
      { id: "detail", prompt: "Macro coffee crema", upscale2k: true },
    ],
  });
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].model, "Nano Banana 3");
  assert.equal(jobs[0].resolution, "2K");
  assert.equal(jobs[1].upscale2k, true);

  // 3. Credit parser & download safety
  assert.equal(parseCreditAmount("Generating will use 0 credits"), 0);
  assert.equal(parseCreditAmount("生成将消耗 0 个点数"), 0);
  assert.equal(parseCreditAmount("50 credits"), 50);
  assert.equal(parseCreditAmount("Generating will use 50 credits"), 50);
  assert.equal(parseCreditAmount("1,200 credits"), 1200);
  assert.equal(parseCreditAmount("1K Original size"), null);

  const menu = [
    { text: "1K Original size" },
    { text: "2K Upscaled (0 credits)" },
    { text: "4K Upscaled (50 credits)" },
  ];
  assert.equal(pickDownloadOption(menu, { resolution: "1K", upscale2k: false }).text, "1K Original size");
  assert.equal(pickDownloadOption(menu, { resolution: "1K", upscale2k: true }).text, "2K Upscaled (0 credits)");
  assert.equal(pickDownloadOption([{ text: "4K Upscaled (50 credits)" }], { allowPaid: false }), null);

  // 4. Generated script syntax validation (wrap top-level await in async function to syntax check)
  const inspectSrc = buildInspectScript({ spaceName: "flow-worker-1", projectUrl: null, keep: false });
  const runSrc = buildRunScript({
    spaceName: "flow-worker-1",
    projectUrl: null,
    outDir: "/tmp/out",
    dryRun: true,
    keep: false,
    allowPaid: false,
    timeoutMs: 240_000,
    jobs,
  });
  new Function(`return (async () => {\n${inspectSrc}\n});`);
  new Function(`return (async () => {\n${runSrc}\n});`);

  console.log(JSON.stringify({ status: "SELF_TEST_OK", checks: 4 }));
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv);
  if (cmd === "help") {
    printHelp();
    return;
  }
  if (cmd === "self-test") {
    await runSelfTest();
    return;
  }

  const egoBin = findEgoBrowser();
  if (!egoBin) {
    console.error(
      JSON.stringify({
        status: "EGO_BROWSER_MISSING",
        platform: process.platform,
        message: "ego-browser CLI not found. Install EgoLite from https://lite.ego.app/ (macOS/Windows) and finish onboarding.",
      }),
    );
    process.exit(2);
  }

  if (cmd === "preflight") {
    const { stdout: verOut } = await execFileAsync(egoBin, ["--version"], { timeout: 10_000 }).catch(() => ({ stdout: "unknown" }));
    const ping = await runEgoNodeScript(
      egoBin,
      `const spaces = await listTaskSpaces(); console.log(${JSON.stringify(RESULT_MARKER)} + JSON.stringify({ ready: true, spacesCount: spaces.length }));`,
      20_000,
    );
    console.log(
      JSON.stringify({
        status: "OK",
        egoBrowser: egoBin,
        version: verOut.trim(),
        ...ping.parsed,
      }),
    );
    return;
  }

  if (cmd === "inspect") {
    const script = buildInspectScript({
      spaceName: flags.space,
      projectUrl: flags.project,
      keep: flags.keep,
    });
    const { parsed } = await runEgoNodeScript(egoBin, script, 60_000);
    console.log(JSON.stringify(parsed));
    return;
  }

  if (cmd === "run") {
    const raw = JSON.parse(await fsp.readFile(path.resolve(flags.jobs), "utf8"));
    const jobs = normalizeJobs(raw);
    const outDir = path.resolve(flags.out);
    const script = buildRunScript({
      spaceName: flags.space,
      projectUrl: flags.project,
      outDir,
      dryRun: flags.dryRun,
      keep: flags.keep,
      allowPaid: flags.allowPaid,
      timeoutMs: flags.timeoutMs,
      jobs,
    });
    const totalTimeout = Math.max(120_000, jobs.length * flags.timeoutMs + 60_000);
    const { parsed } = await runEgoNodeScript(egoBin, script, totalTimeout);
    console.log(JSON.stringify(parsed));
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error(JSON.stringify({ status: "ERROR", message: err.message }));
    process.exit(1);
  });
}
