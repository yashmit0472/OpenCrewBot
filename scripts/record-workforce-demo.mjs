import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(import.meta.url);
const root = new URL("../", import.meta.url);
const packages = new URL("node_modules/.pnpm/", root);
const dir = (await readdir(packages)).find((name) => name.startsWith("playwright-core@"));
assert.ok(dir, "Install the application dependencies first.");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= fileURLToPath(new URL("data/playwright/", root));
const { chromium } = require(fileURLToPath(new URL(dir + "/node_modules/playwright-core", packages)));
const output = new URL("data/workforce-evidence/", root);
await mkdir(output, { recursive: true });
const frames = new URL("browser-capture/", output);
await mkdir(frames, { recursive: true });
const base = process.env.WORKFORCE_TEST_URL ?? "http://127.0.0.1:3037";
const liveIds = JSON.parse(await readFile(new URL("live-demo-ids.json", output), "utf8").catch(() => "{}"));
const checks = JSON.parse(await readFile(new URL("workflows.json", output), "utf8").catch(() => "[]"));
const check = (name) => checks.find((item) => item.name.startsWith(name));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
const page = await context.newPage();
const clip = [];
const timeline = [];
let elapsed = 0;
const captions = [
  ["OpenCrewBot 2.0", "One business brief becomes a task plan, delegated work, verified evidence and a consolidated result. This is the running local application."],
];
const uiErrors = [];
page.on("pageerror", (error) => uiErrors.push(error.message));

async function caption(title, message) {
  clip.push({ title, seconds: elapsed });
  await page.evaluate(({ title, message }) => {
    document.getElementById("recording-caption")?.remove();
    const card = document.createElement("aside");
    card.id = "recording-caption";
    card.style.cssText = "position:fixed;z-index:9999;pointer-events:none;left:32px;bottom:40px;width:365px;background:#151d2b;color:#f5f7ff;border:1px solid #3d5374;border-radius:18px;padding:22px;box-shadow:0 20px 50px #0008;font:15px/1.55 system-ui,sans-serif";
    const brand = document.createElement("div");
    brand.textContent = "MEETUNIVERSITY · OPENCREWBOT 2.0";
    brand.style.cssText = "color:#8cc7ff;font-weight:700;font-size:11px;letter-spacing:.10em;margin-bottom:8px";
    const heading = document.createElement("strong");
    heading.textContent = title;
    heading.style.cssText = "display:block;font-size:21px;margin-bottom:8px";
    const body = document.createElement("div");
    body.textContent = message;
    card.append(brand, heading, body);
    document.body.append(card);
  }, { title, message });
}

async function snapshot() {
  const response = await fetch(base + "/api/workforce", { signal: AbortSignal.timeout(15_000) });
  assert.equal(response.status, 200);
  return response.json();
}
const menu = (name) => page.getByRole("navigation", { name: "Workforce sections" }).getByRole("button", { name, exact: false });
async function pause(seconds) {
  // Keep the actual UI transitions, then hold the last frame long enough to
  // read. This produces an edited browser capture without a live encoder.
  for (const length of [0.5, 0.5, Math.max(0, seconds - 1)]) {
    if (!length) continue;
    const path = String(timeline.length).padStart(3, "0") + ".jpg";
    await page.screenshot({ path: fileURLToPath(new URL(path, frames)), type: "jpeg", quality: 84, animations: "disabled" });
    timeline.push({ path, seconds: length });
    elapsed += length;
    if (length === 0.5) await delay(500);
  }
}

async function runById(id) {
  if (!id) return;
  const data = await snapshot();
  const run = data.runs.find((entry) => entry.id === id);
  if (!run) return;
  await menu("Runs").click();
  await page.locator("button[data-run-id='" + run.id + "']").click();
  await page.getByRole("heading", { name: "Run details" }).scrollIntoViewIfNeeded();
  return run;
}

async function showRun(title, detail, id) {
  const run = await runById(id);
  const status = run ? " Recorded state: " + run.mode + " / " + run.status + "." : " No run has been captured for this scene.";
  await caption(title, detail + status);
  await pause(13);
  const output = page.getByRole("heading", { name: "Final deliverable" });
  if (run?.output && await output.count()) {
    await output.scrollIntoViewIfNeeded();
    await pause(19);
  } else {
    await pause(19);
  }
  if (run?.output && await output.count()) {
    const log = page.getByText("Execution and audit log", { exact: false }).first();
    await log.scrollIntoViewIfNeeded();
    await log.click();
  }
  await pause(8);
}

try {
  const boot = page.waitForResponse((response) => response.url().endsWith("/api/bootstrap") && response.ok());
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await boot;
  await page.getByRole("button", { name: "Workforce", exact: true }).click();
  await page.getByRole("heading", { name: "Execution history" }).waitFor();
  await caption(...captions[0]);
  await pause(14);
  await menu("Agents").click();
  await caption("Agent factory and skills", "The workspace starts with eight configurable agents and at least four rooms. You can draft a new agent and review its skills, tools, memory and model settings.");
  await pause(10);
  await menu("Integrations").click();
  await caption("Three live integrations", "The read-only integrations use public GitHub, Exa MCP and DeepWiki MCP. Live checks call the services directly.");
  await page.getByRole("button", { name: "Run live check" }).first().click();
  await page.getByText("Live response", { exact: true }).first().waitFor({ timeout: 32000 });
  await pause(13);

  const refreshedMarket = (await snapshot()).runs.find((run) => run.mode === "live" && run.status === "done" && run.output?.includes("Comparison sources and public pricing evidence") && run.brief.startsWith("Research competing career discovery"));
  await showRun("1 · Market intelligence", "Parallel research and comparison feed verification and the MeetUniversity report.", refreshedMarket?.id ?? liveIds.market);
  await showRun("2 · Class 11 campaign", "The Aspirations campaign brief asks for audience research, creative direction, sample assets and a 30-day calendar.", liveIds.campaign);
  await showRun("3 · Sales analysis", "The local CSV tool calculates conversion and revenue from the supplied rows. The sample dataset is synthetic.", liveIds.sales ?? check("Parallel roots")?.run);
  const development = (await snapshot()).runs.find((run) => run.mode === "live" && run.repository && run.output);
  await showRun("4 · Development team", "Repository files, documented issues and architecture evidence inform a prioritized plan. The write proposal requires human approval.", liveIds.development ?? development?.id ?? check("Rejected external write")?.run);

  await menu("Workflows").click();
  await caption("5 · Scheduled workforce", "A recurring brief and a manual trigger use the same engine. The workflow list links each invocation to its outcome.");
  const workflow = page.getByRole("heading", { name: /Competitor|Recurring/i }).first();
  if (await workflow.count()) {
    await workflow.scrollIntoViewIfNeeded();
    await pause(17);
    const row = workflow.locator("..").getByRole("button", { name: /Completed|Failed/ }).first();
    if (await row.count()) await row.click();
  } else {
    await pause(17);
  }
  await pause(18);

  await menu("Memory").click();
  await page.getByRole("button", { name: "Load memory" }).click();
  await caption("6 · Persistent editable memory", "The demonstration project memory is Markdown on disk. Agents read the current content on each task. The dated edit records why the preference changed.");
  await pause(35);

  await menu("Approvals").click();
  const reject = page.getByRole("button", { name: "Reject action" }).first();
  await caption("7 · Human intervention", "A preview shows the exact proposed issue and destination. A rejected proposal has zero execution attempts and the audit log records the decision.");
  if (await reject.count()) {
    await reject.scrollIntoViewIfNeeded();
    await pause(7);
    await reject.click();
  }
  await pause(26);

  await caption("Execution evidence", "The test evidence covers the scheduler, the permission decision, real spreadsheet totals and a revision to a running brief. Runs and memory persist locally.");
  await pause(17);
  const remaining = 310 - elapsed;
  if (remaining > 0) await pause(remaining);
  assert.deepEqual(uiErrors, [], "Unexpected browser runtime errors");
} finally {
  await context.close();
  if (elapsed >= 300 && !uiErrors.length) {
    await writeFile(new URL("video-chapters.json", output), JSON.stringify({ seconds: elapsed, clip, uiErrors }, null, 2));
    await writeFile(new URL("timeline.json", frames), JSON.stringify(timeline, null, 2));
  }
  console.log("Captured", timeline.length, "browser frames for", elapsed, "seconds.");
  await browser.close();
}
