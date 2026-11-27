import { z } from "zod";
import type { Bot, BotInput } from "@/lib/shared/types";
import { skills, type AgentProfile, type SkillId, type WorkforceTool } from "@/lib/shared/workforce";
import { complete, modelJson } from "./workforce-models";
import { DEFAULT_MODEL } from "./models";

export const toolIds = ["web", "github", "deepwiki", "spreadsheet", "githubIssue"] as const;
export const skillIds = Object.keys(skills) as [SkillId, ...SkillId[]];
export const profileSchema = z.object({
  skills: z.array(z.enum(skillIds)).max(11),
  allowedTools: z.array(z.enum(toolIds)).max(5),
  preapprovedTools: z.array(z.enum(toolIds)).max(5),
  provider: z.enum(["local", "hosted", "nebius"]).optional(),
  fallback: z.enum(["local", "hosted", "nebius"]).optional(),
  outputFormat: z.string().trim().min(1).max(300),
  memoryScopes: z.array(z.enum(["agent", "room", "project"])).max(3),
}).refine((profile) => profile.preapprovedTools.every((tool) => profile.allowedTools.includes(tool)), {
  message: "Pre-approved tools must also be allowed.",
});

type Seed = { name: string; title: string; skills: SkillId[]; tools: WorkforceTool[] };
export const roster: Seed[] = [
  { name: "Atlas", title: "Chief of Staff", skills: ["writing", "verification"], tools: [] },
  { name: "Scout", title: "Market Researcher", skills: ["research", "leads"], tools: ["web"] },
  { name: "Quill", title: "Report Writer", skills: ["writing", "presentation", "email"], tools: [] },
  { name: "Prism", title: "Competitor Analyst", skills: ["competitors", "research"], tools: ["web"] },
  { name: "Canvas", title: "Campaign Strategist", skills: ["campaign", "presentation", "email"], tools: ["web"] },
  { name: "Ledger", title: "Business Analyst", skills: ["data", "finance"], tools: ["spreadsheet"] },
  { name: "Patch", title: "Repository Reviewer", skills: ["review"], tools: ["github", "deepwiki", "githubIssue"] },
  { name: "Beacon", title: "Evidence Verifier", skills: ["verification", "writing"], tools: [] },
];

export function newProfile(seed?: Seed): AgentProfile {
  return {
    skills: seed?.skills ?? ["writing"],
    allowedTools: seed?.tools ?? [],
    preapprovedTools: seed?.tools.filter((tool) => tool !== "githubIssue") ?? [],
    outputFormat: "Markdown with sources and explicit assumptions",
    memoryScopes: ["agent", "room", "project"],
  };
}

export function profileOf(bot: Bot): AgentProfile {
  return bot.workforce ?? newProfile(roster.find((entry) => entry.name.toLowerCase() === bot.handle));
}

const factorySchema = z.object({
  name: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(80),
  description: z.string().max(300),
  instructions: z.string().min(1).max(8000),
  skills: z.array(z.enum(skillIds)).max(8),
  outputFormat: z.string().min(1).max(300),
});

export async function draftAgent(brief: string, mode: "live" | "mock"): Promise<BotInput> {
  const seed = roster.find((entry) => entry.skills.some((id) => brief.toLowerCase().includes(skills[id].name.toLowerCase())));
  const data = mode === "live" ? factorySchema.parse(modelJson((await complete({
    system: "Design a single agent. Reply with only JSON containing name, title, description, instructions, skills (choose from " + skillIds.join(", ") + "), and outputFormat. Do not assign permissions or credentials.",
    prompt: brief, purpose: "factory", signal: AbortSignal.timeout(90_000),
  })).text)) : {
    name: brief.match(/(?:named|called)\s+["']?([A-Z][\w-]{1,38})/i)?.[1] ?? "Specialist",
    title: seed?.title ?? "Business Specialist",
    description: brief.slice(0, 300),
    instructions: brief,
    skills: seed?.skills ?? ["writing" as const],
    outputFormat: "Markdown deliverable with evidence and limitations",
  };
  const suggested = [...new Set(roster.filter((entry) => entry.skills.some((id) => data.skills.includes(id))).flatMap((entry) => entry.tools))]
    .filter((tool) => tool !== "githubIssue");
  return {
    name: data.name, title: data.title, description: data.description, instructions: data.instructions,
    model: DEFAULT_MODEL, approval: "ask", pinned: false, emoji: "✦", color: "#375ab5",
    connections: [],
    tools: { webSearch: false, memory: true, codeMode: false, browser: false, askUser: true },
    workforce: { ...newProfile(), skills: data.skills, allowedTools: suggested, outputFormat: data.outputFormat },
  };
}
