import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.WORKFORCE_TEST_URL ?? "http://127.0.0.1:3037";
const project = "meetuniversity";
const dir = new URL("../data/workforce-evidence/", import.meta.url);
await mkdir(dir, { recursive: true });

async function request(operation, values) {
  const response = await fetch(base + "/api/workforce", operation ? { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation, ...values }) } : {});
  const text = await response.text();
  if (!response.ok) throw new Error("HTTP " + response.status + " " + text.slice(0, 220));
  return JSON.parse(text);
}
const snapshot = await request();
assert.ok(snapshot.providers.some((provider) => provider.id === "local"), "Configure a local model before running the live demo.");
const rooms = Object.fromEntries(snapshot.rooms.map((room) => [room.name, room.id]));
const examples = {
  market: { room: "Market Intelligence", brief: "Research MeetUniversity competitor offerings for Aspirations career discovery, Study Abroad / University Applications, and School Partnerships. Compare public pricing where published, target customers, and positioning in a table. Cite sources, highlight opportunity areas, and deliver one report." },
  campaign: { room: "Campaigns", brief: "Develop a MeetUniversity Aspirations campaign for Class 11 students. Research the audience and its concerns. Deliver strategy, creative themes, a 30-day day-by-day calendar, and sample opt-in assets or draft messages." },
  sales: { room: "Business Analysis", brief: "Analyze the attached synthetic MeetUniversity sales spreadsheet. Calculate conversion bottlenecks, segment performance, and revenue opportunities. Provide recommendations, calculations and the funnel chart.",
    csv: await readFile(new URL("../docs/demos/meetuniversity-sales.csv", import.meta.url), "utf8") },
  development: { room: "Development", brief: "Inspect the public Next.js repository for developer onboarding, testing and maintainability. Identify concrete issues, prioritize improvements, and prepare a development plan with proposed changes and file evidence.",
    repository: "vercel/next.js", action: { tool: "githubIssue", input: "Review and clarify the local testing documentation", destination: "vercel/next.js" } },
};
const resume = process.argv.includes("--resume");
const runs = resume ? JSON.parse(await readFile(new URL("live-demo-ids.json", dir), "utf8")) : {};
if (resume && !runs.development) {
  const existing = snapshot.runs.find((run) => run.mode === "live" && run.brief === examples.development.brief);
  if (existing) runs.development = existing.id;
}
for (const [name, value] of Object.entries(resume ? {} : examples)) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue;
  const { room, ...input } = value;
  runs[name] = (await request("start", { input: { ...input, project, mode: "live", roomId: rooms[room] } })).id;
  console.log("Queued", name, runs[name]);
}
await writeFile(new URL("live-demo-ids.json", dir), JSON.stringify(runs, null, 2));

const results = {};
for (let checks = 0; checks < 140; checks++) {
  const current = await request();
  for (const [name, id] of Object.entries(runs)) {
    if (results[name]) continue;
    const run = current.runs.find((item) => item.id === id);
    if (!run) continue;
    for (const task of run.tasks) {
      if (task.approval?.status === "pending") {
        const approve = task.approval.preview.tool !== "githubIssue";
        await request("decision", { id, taskId: task.id, approve });
        console.log(approve ? "Approved public lookup" : "Rejected external write", name, task.id);
      } else if (task.question && task.status === "waiting" && !task.answer) {
        await request("clarify", { id, taskId: task.id, answer: "Use India as the primary market and document assumptions based on publicly available evidence." });
      }
    }
    if (["done", "failed", "cancelled"].includes(run.status)) {
      results[name] = run;
      console.log("Finished", name, run.status, run.error ?? "", run.output?.length ?? 0);
      const text = "# " + name + " (" + run.mode + ", " + run.status + ")\n\n" + (run.output ?? run.error ?? "No deliverable");
      await writeFile(new URL("live-" + name + ".md", dir), text);
      await writeFile(new URL("live-demo-results.json", dir), JSON.stringify(results, null, 2));
    }
  }
  if (Object.keys(runs).every((name) => results[name])) break;
  await delay(4000);
}
for (const name of Object.keys(runs)) {
  assert.ok(results[name]?.status === "done", name + " did not complete. Inspect the recorded run.");
  assert.ok(results[name].tasks.some((task) => task.usage?.provider === "local"), name + " did not use the configured local model.");
}
