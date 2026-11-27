export const skills = {
  research: { name: "Market research", instruction: "Find primary public sources. Provide URLs and distinguish facts from assumptions." },
  competitors: { name: "Competitor analysis", instruction: "Compare offerings, audiences, positioning and public pricing. Mark unavailable prices and identify opportunities." },
  finance: { name: "Financial modelling", instruction: "State assumptions, calculate and compare scenarios, and explain sensitivity." },
  presentation: { name: "Presentation creation", instruction: "Produce a slide-by-slide Markdown presentation with a decision, evidence and speaker notes." },
  email: { name: "Email drafting", instruction: "Draft a subject, body, call to action and audience. Keep delivery separate from drafting." },
  review: { name: "Repository review", instruction: "Use read-only inspection. Report concrete maintainability, testing and reliability issues with file evidence and prioritized improvements." },
  data: { name: "Data analysis", instruction: "Use calculated metrics, explain denominators, find bottlenecks, and identify segment and revenue opportunities." },
  leads: { name: "Lead generation", instruction: "Identify relevant organizations from public evidence, qualify fit, and draft opt-in outreach. Avoid collecting private contact data." },
  campaign: { name: "Campaign strategy", instruction: "Describe audience concerns, campaign concepts, a day-by-day 30-day calendar, and sample copy." },
  verification: { name: "Evidence verification", instruction: "Challenge unsupported conclusions, verify calculations and citations, and report remaining gaps." },
  writing: { name: "Report writing", instruction: "Deliver a decision-ready Markdown report with citations, recommendations, and explicit evidence gaps." },
} as const;
export type SkillId = keyof typeof skills;
export type WorkforceTool = "web" | "github" | "deepwiki" | "spreadsheet" | "githubIssue";
export type Mode = "mock" | "live";

export interface AgentProfile {
  skills: SkillId[];
  allowedTools: WorkforceTool[];
  preapprovedTools: WorkforceTool[];
  provider?: string;
  fallback?: string;
  outputFormat: string;
  memoryScopes: ("agent" | "room" | "project")[];
}

export interface ActionPreview {
  tool: WorkforceTool;
  input: string;
  destination?: string;
}

export interface PlannedTask {
  id: string;
  title: string;
  instruction: string;
  agentId: string;
  skill: SkillId;
  kind: "work" | "verify" | "final";
  dependsOn: string[];
  action?: ActionPreview;
  question?: string;
}

export interface ModelUsage {
  provider: string;
  model: string;
  input: number;
  output: number;
  costUsd: number | null;
}

export interface Approval {
  id: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  requestedAt: string;
  decidedAt?: string;
  policy: string;
  preview: ActionPreview;
}

export interface Task extends PlannedTask {
  status: "queued" | "running" | "waiting" | "done" | "failed" | "cancelled" | "blocked";
  attempts: { startedAt: string; finishedAt?: string; error?: string }[];
  output?: string;
  error?: string;
  approval?: Approval;
  answer?: string;
  usage?: ModelUsage;
  evidence?: { label: string; mode: Mode | "local"; url?: string }[];
}

export interface WorkforceRun {
  id: string;
  roomId: string;
  project: string;
  brief: string;
  csv?: string;
  repository?: string;
  requestedAction?: ActionPreview;
  mode: Mode;
  workflowId?: string;
  parentRunId?: string;
  status: "planning" | "running" | "waiting" | "done" | "failed" | "cancelled";
  tasks: Task[];
  createdAt: string;
  updatedAt: string;
  output?: string;
  error?: string;
  planningUsage?: ModelUsage;
  events: { at: string; message: string; taskId?: string }[];
}

export interface Workflow {
  id: string;
  name: string;
  roomId: string;
  project: string;
  brief: string;
  mode: Mode;
  everyMinutes: number;
  nextAt: string;
  paused: boolean;
}

export interface ProviderInfo {
  id: string;
  model: string;
  endpoint: "local" | "hosted";
}

export interface IntegrationInfo {
  id: WorkforceTool;
  name: string;
  sample: string;
  available: boolean;
  description: string;
}
