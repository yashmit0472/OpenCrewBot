import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.WORKFORCE_TEST_URL ?? "http://127.0.0.1:3036";
const evidenceDir = new URL("../data/workforce-evidence/", import.meta.url);
const csv = await readFile(new URL("../docs/demos/meetuniversity-sales.csv", import.meta.url), "utf8");
const evidence = [];
const phase = process.argv[2] ?? "workflows";
const tag = "check-" + Date.now();

async function request(values) {
  const response = await fetch(base + "/api/workforce", values ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
    signal: AbortSignal.timeout(40_000),
  } : { signal: AbortSignal.timeout(15_000) });
  const output = await response.json();
  if (!response.ok) throw new Error(response.status + ": " + JSON.stringify(output));
  return output;
}
const send = (operation, values) => request({ operation, ...values });
async function waitFor(predicate, seconds = 40) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    const snapshot = await request();
    const match = predicate(snapshot);
    if (match) return match;
    await delay(400);
  }
  throw new Error("The requested state was not reached in " + seconds + " seconds.");
}

function passed(name, details = {}) {
  evidence.push({ name, ...details });
  console.log("PASS", name, JSON.stringify(details));
}

const snapshot = await waitFor((item) => item.bots.length ? item : undefined);
const room = (name) => {
  const selected = snapshot.rooms.find((entry) => entry.name === name);
  assert.ok(selected, "Missing room " + name);
  return selected.id;
};
const runFor = async (input, roomName) => (await send("start", { input: {
  mode: "mock", project: tag, roomId: room(roomName), ...input,
} })).id;
const waitForRun = (id, predicate, seconds) => waitFor((s) => s.runs.find((run) => run.id === id && predicate(run)), seconds);
const finished = (run) => ["done", "failed", "cancelled"].includes(run.status);

if (phase === "checks") {
  for (const [tool, input, pattern] of [
    ["github", "Studio1-OSS/OpenCrewBot", /Repository: https:\/\/github.com\/Studio1-OSS\/OpenCrewBot/],
    ["web", "MeetUniversity study abroad India official website", /https?:\/\//],
    ["deepwiki", "vercel/next.js", /Next.js/i],
  ]) {
    const result = await send("checkIntegration", { tool, input });
    assert.match(result.text, pattern);
    assert.equal(result.evidence[0].mode, "live");
    passed("Live integration " + tool, { url: result.evidence[0].url, chars: result.text.length });
  }
} else if (phase === "restart") {
  const state = JSON.parse(await readFile(new URL("restart-input.json", evidenceDir), "utf8"));
  const memory = await send("readMemory", { scope: "project", id: state.project });
  assert.match(memory.text, /prefer very short summaries/);
  const revised = await send("saveMemory", { scope: "project", id: state.project, reason: "Correct the preference after restart",
    text: "# User preferences\n\nPrefer detailed summaries with context." });
  assert.match(revised.text, /Correct the preference after restart/);
  const pending = await waitForRun(state.id, (run) => run.status === "waiting");
  assert.equal(pending.tasks.find((task) => task.id === "user-action").approval.status, "pending");
  await send("decision", { id: state.id, taskId: "user-action", approve: false });
  const recovered = await waitForRun(state.id, finished);
  assert.equal(recovered.status, "done");
  assert.match(recovered.output, /Prefer detailed summaries with context/);
  assert.equal(recovered.tasks.find((task) => task.id === "user-action").attempts.length, 0);
  passed("Pending approval and editable memory persist after restart", { run: state.id, approvedWrites: 0 });
} else {
  assert.ok(snapshot.bots.length >= 8);
  assert.ok(snapshot.rooms.length >= 4);
  assert.ok(snapshot.bots.some((bot) => bot.approval === "controlled"));
  passed("Assignment seed minimums", { agents: snapshot.bots.length, rooms: snapshot.rooms.length });
  const draft = await send("draftAgent", { brief: "Create an agent named Iris for market research.", mode: "mock" });
  assert.equal(draft.name, "Iris");
  const created = await send("createAgent", { name: draft.name, title: draft.title, instructions: draft.instructions, model: draft.model, profile: draft.workforce });
  assert.ok((await request()).bots.some((bot) => bot.id === created.id));
  passed("Natural-language agent becomes available", { agent: created.id });

  const id = await runFor({ brief: "Analyze the sales spreadsheet and report revenue opportunities.", csv }, "Business Analysis");
  const result = await waitForRun(id, finished);
  assert.equal(result.status, "done", result.error);
  const analysis = result.tasks.find((task) => task.action?.tool === "spreadsheet");
  assert.match(analysis.output, /Aspirations \| 510 \| 270 \| 60 \| 240000.00/);
  assert.match(analysis.output, /qualif/i);
  assert.equal(analysis.evidence[0].mode, "local");
  const started = result.tasks.filter((task) => task.dependsOn.length === 0);
  assert.ok(started.length >= 2);
  assert.ok(started[1].attempts[0].startedAt < started[0].attempts[0].finishedAt || started[0].attempts[0].startedAt < started[1].attempts[0].finishedAt);
  assert.ok(Math.max(...started.map((task) => Date.parse(task.attempts[0].startedAt))) < Math.min(...started.map((task) => Date.parse(task.attempts[0].finishedAt))));
  passed("Parallel roots, dependency order, real sales totals and consolidated report", { run: id, totalRevenue: 2130000 });

  const incorrect = await runFor({ brief: "Analyze the corrected sales spreadsheet.", csv: "segment,leads,qualified,converted,revenue\nTest,1,5,2,100" }, "Business Analysis");
  const failed = await waitForRun(incorrect, finished);
  assert.equal(failed.status, "failed");
  assert.match(failed.error, /Invalid funnel counts/);
  assert.ok(failed.output);
  passed("Failure is visible with an available partial deliverable", { run: incorrect });

  const scheduled = await send("schedule", { input: { name: "Recurring competitor watch " + tag, brief: "Monitor public competitor positioning for MeetUniversity.",
    mode: "mock", project: tag, roomId: room("Market Intelligence"), everyMinutes: 1 } });
  const manual = await send("runWorkflow", { id: scheduled.id });
  assert.equal((await waitForRun(manual.id, finished)).status, "done");
  const pending = await runFor({ brief: "Review public documentation and propose an issue for my approval.", repository: "vercel/next.js",
    action: { tool: "githubIssue", input: "Proposed documentation improvement", destination: "vercel/next.js" } }, "Development");
  const waiting = await waitForRun(pending, (run) => run.status === "waiting");
  assert.equal(waiting.tasks.find((task) => task.id === "user-action").attempts.length, 0);
  await send("decision", { id: pending, taskId: "user-action", approve: false });
  const done = await waitForRun(pending, finished);
  const denied = done.tasks.find((task) => task.id === "user-action");
  assert.equal(denied.approval.status, "rejected");
  assert.equal(denied.attempts.length, 0);
  assert.ok(!denied.evidence);
  await assert.rejects(() => send("decision", { id: pending, taskId: "user-action", approve: true }), /no longer waiting/);
  passed("Rejected external write has zero execution attempts and cannot be reapproved", { run: pending });

  const another = await runFor({ brief: "Review a repository and propose a tracked follow-up.", repository: "vercel/next.js",
    action: { tool: "githubIssue", input: "Review README examples", destination: "vercel/next.js" } }, "Development");
  await waitForRun(another, (run) => run.status === "waiting");
  const revision = await send("revise", { id: another, instruction: "Focus on documentation and testing." });
  const revised = await waitForRun(revision.id, finished);
  assert.equal(revised.parentRunId, another);
  assert.match(revised.output, /Focus on documentation and testing/);
  assert.equal((await waitForRun(another, finished)).status, "cancelled");
  assert.ok(!revised.tasks.some((task) => task.action?.tool === "githubIssue"));
  passed("In-flight instruction creates a linked plan without replaying a write", { run: revised.id });

  const persisted = await runFor({ brief: "Review this repository for design and documentation.", repository: "vercel/next.js",
    action: { tool: "githubIssue", input: "Pending restart demonstration", destination: "vercel/next.js" } }, "Development");
  await waitForRun(persisted, (run) => run.status === "waiting");
  await send("saveMemory", { scope: "project", id: tag, reason: "Teach a reporting preference",
    text: "# User preferences\n\nWe prefer very short summaries." });
  await mkdir(evidenceDir, { recursive: true });
  await writeFile(new URL("restart-input.json", evidenceDir), JSON.stringify({ id: persisted, project: tag }));
  const automatic = await waitFor((current) => current.runs.find((run) => run.workflowId === scheduled.id && run.id !== manual.id && finished(run)), 85);
  assert.equal(automatic.status, "done", automatic.error);
  await send("pauseWorkflow", { id: scheduled.id, paused: true });
  assert.equal((await request()).workflows.find((item) => item.id === scheduled.id).paused, true);
  await send("pauseWorkflow", { id: scheduled.id, paused: false });
  assert.equal((await request()).workflows.find((item) => item.id === scheduled.id).paused, false);
  await send("pauseWorkflow", { id: scheduled.id, paused: true });
  passed("Manual run, timed run, history, pause, and resume", { schedule: scheduled.id, timedRun: automatic.id });
}
await mkdir(evidenceDir, { recursive: true });
await writeFile(new URL(phase + ".json", evidenceDir), JSON.stringify(evidence, null, 2) + "\n");
