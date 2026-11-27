import { z, ZodError } from "zod";
import { skills } from "@/lib/shared/workforce";
import { getRoom, listBots, listRooms } from "@/lib/server/db";
import { InputError } from "@/lib/server/errors";
import { body, handle } from "@/lib/server/http";
import { createBot, updateBot } from "@/lib/server/service";
import { addWorkflow, briefSchema, cancelRun, clarify, decide, pauseWorkflow, reviseRun, runWorkflow, startRun, workflowSchema } from "@/lib/server/workforce-engine";
import { readScopedMemory, saveScopedMemory, scopeId } from "@/lib/server/workforce-memory";
import { providerInfo } from "@/lib/server/workforce-models";
import { draftAgent, profileOf, profileSchema } from "@/lib/server/workforce-profiles";
import { listRuns, listWorkflows } from "@/lib/server/workforce-store";
import { executeAction, integrations } from "@/lib/server/workforce-tools";

const id = z.string().regex(/^[a-z0-9-]{1,80}$/);
const scope = z.enum(["agent", "room", "project"]);
const operations = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("start"), input: briefSchema }),
  z.object({ operation: z.literal("decision"), id, taskId: id, approve: z.boolean() }),
  z.object({ operation: z.literal("clarify"), id, taskId: id, answer: z.string().trim().min(1).max(2000) }),
  z.object({ operation: z.literal("cancel"), id }),
  z.object({ operation: z.literal("revise"), id, instruction: z.string().trim().min(1).max(4000) }),
  z.object({ operation: z.literal("schedule"), input: workflowSchema }),
  z.object({ operation: z.literal("runWorkflow"), id }),
  z.object({ operation: z.literal("pauseWorkflow"), id, paused: z.boolean() }),
  z.object({ operation: z.literal("readMemory"), scope, id: z.string().regex(scopeId) }),
  z.object({ operation: z.literal("saveMemory"), scope, id: z.string().regex(scopeId), text: z.string().max(100_000), reason: z.string().trim().min(1).max(180) }),
  z.object({ operation: z.literal("draftAgent"), brief: z.string().trim().min(4).max(3000), mode: z.enum(["mock", "live"]) }),
  z.object({ operation: z.literal("createAgent"), name: z.string().trim().min(1).max(40), title: z.string().trim().min(1).max(80),
    instructions: z.string().trim().min(1).max(8000), model: z.string().trim().min(1).max(180), profile: profileSchema }),
  z.object({ operation: z.literal("updateAgent"), id, profile: profileSchema, approval: z.enum(["ask", "controlled", "full"]), model: z.string().trim().min(1).max(180) }),
  z.object({ operation: z.literal("checkIntegration"), tool: z.enum(["web", "github", "deepwiki"]), input: z.string().trim().min(1).max(500) }),
]);

export function GET() {
  return handle(async () => {
    const [runs, workflows, bots, rooms] = await Promise.all([listRuns(), listWorkflows(), listBots(), listRooms()]);
    return {
      runs: runs.map((run) => ({ ...run, csv: undefined })), workflows, rooms,
      bots: bots.map((bot) => ({ ...bot, workforce: profileOf(bot) })),
      providers: providerInfo(), skills, integrations,
    };
  });
}

export function POST(request: Request) {
  return handle(async () => {
    try {
      const input = operations.parse(await body(request));
      switch (input.operation) {
        case "start": return { id: await startRun(input.input) };
        case "decision": await decide(input.id, input.taskId, input.approve); break;
        case "clarify": await clarify(input.id, input.taskId, input.answer); break;
        case "cancel": await cancelRun(input.id); break;
        case "revise": return { id: await reviseRun(input.id, input.instruction) };
        case "schedule": return addWorkflow(input.input);
        case "runWorkflow": return { id: await runWorkflow(input.id) };
        case "pauseWorkflow": await pauseWorkflow(input.id, input.paused); break;
        case "readMemory":
        case "saveMemory": {
          if (input.scope === "agent" && !(await listBots()).some((bot) => bot.id === input.id)) throw new InputError("Agent was not found.");
          if (input.scope === "room" && !await getRoom(input.id)) throw new InputError("Room was not found.");
          return { text: input.operation === "readMemory"
            ? readScopedMemory(input.scope, input.id)
            : saveScopedMemory(input.scope, input.id, input.text, input.reason) };
        }
        case "draftAgent": return draftAgent(input.brief, input.mode);
        case "createAgent": return createBot({
          name: input.name, title: input.title, description: input.title, instructions: input.instructions,
          model: input.model, emoji: "✦", color: "#375ab5", pinned: false, approval: "ask",
          tools: { webSearch: false, memory: true, codeMode: false, browser: false, askUser: true }, workforce: input.profile,
        });
        case "updateAgent": return updateBot(input.id, { model: input.model, approval: input.approval, workforce: input.profile });
        case "checkIntegration": return executeAction({ tool: input.tool, input: input.input }, "live", AbortSignal.timeout(20_000));
      }
    } catch (error) {
      if (error instanceof ZodError) throw new InputError(error.issues.map((issue) => issue.path.join(".") + " — " + issue.message).join("; "));
      throw error;
    }
  });
}
