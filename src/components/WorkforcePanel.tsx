"use client";

import { useEffect, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Download, Play, ShieldCheck } from "lucide-react";
import type { ApprovalMode, Bot, BotInput, Room } from "@/lib/shared/types";
import { skills, type AgentProfile, type IntegrationInfo, type Mode, type ProviderInfo, type SkillId, type WorkforceRun, type WorkforceTool, type Workflow } from "@/lib/shared/workforce";
import { Button, Drawer, Field, inputClass } from "./ui";

type Snapshot = {
  bots: (Bot & { workforce: AgentProfile })[];
  rooms: Room[];
  runs: WorkforceRun[];
  workflows: Workflow[];
  providers: ProviderInfo[];
  integrations: IntegrationInfo[];
};
const sections = ["Runs", "Approvals", "Workflows", "Agents", "Memory", "Integrations"] as const;
type Section = typeof sections[number];
type Send = <T = unknown>(operation: string, values: Record<string, unknown>) => Promise<T | undefined>;
const toolNames: Record<WorkforceTool, string> = {
  web: "Public web search", github: "GitHub inspection", deepwiki: "DeepWiki documentation", spreadsheet: "Sales CSV", githubIssue: "Create GitHub issue",
};
const labels: Record<string, string> = { mock: "Mock", live: "Live", local: "Local calculation", waiting: "Needs review", done: "Completed" };
const label = (key: string) => labels[key] ?? key.replace(/^./, (first) => first.toUpperCase());
const card = "rounded-2xl border border-line bg-raised p-4";
const small = "text-xs text-mute";
const actionClass = "rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium hover:bg-hover disabled:opacity-50";

async function request<T>(values?: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/workforce", values ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed.");
  return data as T;
}

function Document({ text }: { text: string }) {
  return <div className="max-h-96 overflow-auto rounded-xl border border-line p-3 text-sm leading-relaxed [&_a]:text-accent [&_h1]:my-3 [&_h1]:font-semibold [&_h2]:my-2 [&_h2]:font-semibold [&_p]:my-2 [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-app [&_pre]:p-3 [&_td]:border [&_td]:border-line [&_td]:p-2 [&_th]:border [&_th]:border-line [&_th]:p-2 [&_ul]:ml-5 [&_ul]:list-disc">
    <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]} components={{ a: (props) => <a {...props} target="_blank" rel="noreferrer" /> }}>{text}</Markdown>
  </div>;
}

function download(run: WorkforceRun) {
  const body = "# " + label(run.mode) + " run " + run.id + "\n\n" + run.output;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([body], { type: "text/markdown" }));
  link.download = "workforce-" + run.id + ".md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function RoomSelect({ rooms, value, onChange }: { rooms: Room[]; value: string; onChange: (value: string) => void }) {
  return <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value)} required>
    <option value="">Choose a room</option>
    {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
  </select>;
}

function ModeSelect({ providers, value, onChange }: { providers: ProviderInfo[]; value: Mode; onChange: (value: Mode) => void }) {
  return <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value as Mode)}>
    <option value="mock">Mock model and remote actions</option>
    <option value="live" disabled={!providers.length}>Live model and actions</option>
  </select>;
}

function RunForm({ data, roomId, send, onStart }: { data: Snapshot; roomId?: string; send: Send; onStart: (id: string) => void }) {
  const [room, setRoom] = useState(roomId ?? data.rooms.find((item) => item.name === "Market Intelligence")?.id ?? data.rooms[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>(data.providers.length ? "live" : "mock");
  const [csv, setCsv] = useState("");
  const [csvError, setCsvError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get("issue") ?? "").trim();
    const repository = String(fields.get("repository") ?? "").trim();
    const result = await send<{ id: string }>("start", {
      input: { roomId: room, brief: fields.get("brief"), project: fields.get("project"), mode, repository, csv: csv || undefined,
        action: title ? { tool: "githubIssue", input: title, destination: repository } : undefined },
    });
    if (result) onStart(result.id);
  }
  return <form onSubmit={submit} className={card + " space-y-3"}>
    <div className="flex items-center gap-2 font-semibold"><Play size={15} /> New business brief</div>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Room"><RoomSelect rooms={data.rooms} value={room} onChange={setRoom} /></Field>
      <Field label="Run mode"><ModeSelect providers={data.providers} value={mode} onChange={setMode} /></Field>
    </div>
    <Field label="Describe the outcome"><textarea name="brief" className={inputClass} rows={3} required minLength={4} maxLength={10000} placeholder="Compare our competitors and deliver a cited report with three opportunities." /></Field>
    <details className="space-y-3">
      <summary className="cursor-pointer text-sm text-mute">Project, spreadsheet, or GitHub action</summary>
      <Field label="Project ID"><input name="project" className={inputClass} defaultValue="meetuniversity" pattern="[a-z0-9][a-z0-9\-]{0,63}" required /></Field>
      <Field label="Sales spreadsheet (CSV)" hint="Columns are segment, leads, qualified, converted, and revenue.">
        <input type="file" accept=".csv,text/csv" className="block w-full text-sm" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (file && file.size > 180_000) { setCsv(""); setCsvError("Choose a CSV smaller than 180 KB."); return; }
          try { setCsv(file ? await file.text() : ""); setCsvError(""); }
          catch { setCsv(""); setCsvError("The CSV could not be opened."); }
        }} />
      </Field>
      {csvError && <div className="text-sm text-danger">{csvError}</div>}
      <Field label="Public GitHub repository"><input name="repository" className={inputClass} placeholder="owner/repository" /></Field>
      <Field label="Propose a GitHub issue" hint="Optional. The title and destination require approval before the connector can run.">
        <input name="issue" className={inputClass} placeholder="Issue title" maxLength={180} />
      </Field>
    </details>
    <Button type="submit" disabled={Boolean(csvError)}>Start run</Button>
  </form>;
}

function RunDetails({ run, data, send, onStart }: { run: WorkforceRun; data: Snapshot; send: Send; onStart: (id: string) => void }) {
  const active = ["planning", "running", "waiting"].includes(run.status);
  return <article className={card + " space-y-4"}>
    <header className="flex items-center justify-between gap-3">
      <div><h3 className="font-semibold">Run details</h3><p className={small}>{label(run.mode)} · {label(run.status)} · {new Date(run.createdAt).toLocaleString()}</p></div>
      {active && <button className={actionClass} onClick={() => void send("cancel", { id: run.id })}>Cancel run</button>}
    </header>
    <p className="whitespace-pre-wrap text-sm">{run.brief}</p>
    {run.error && <p className="text-sm text-danger">{run.error}</p>}
    {run.parentRunId && <p className={small}>Continued from {run.parentRunId}</p>}
    {run.planningUsage && <p className={small}>Planning · {run.planningUsage.provider} · {run.planningUsage.input + run.planningUsage.output} tokens</p>}
    {!!run.tasks.length && <ol className="space-y-2">
      {run.tasks.map((task) => <li key={task.id} className="rounded-xl border border-line p-3">
        <div className="flex items-start justify-between gap-2"><strong className="text-sm">{task.title}</strong><span className={small}>{label(task.status)}</span></div>
        <div className={small}>{task.id} · {data.bots.find((bot) => bot.id === task.agentId)?.name ?? "Former agent"} · {skills[task.skill]?.name}</div>
        {task.dependsOn.length > 0 && <div className={small}>Depends on {task.dependsOn.join(", ")}</div>}
        {task.approval && <div className={small}>Approval {task.approval.status}</div>}
        {task.question && task.status === "waiting" && !task.answer && <form className="my-2 space-y-2" onSubmit={async (event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          await send("clarify", { id: run.id, taskId: task.id, answer: values.get("answer") });
        }}>
          <Field label={task.question}><input name="answer" className={inputClass} required maxLength={2000} /></Field>
          <button className={actionClass}>Send answer</button>
        </form>}
        {task.error && <p className="text-xs text-danger">{task.error}</p>}
        {task.usage && <p className={small}>{task.usage.provider}/{task.usage.model} · {task.usage.input + task.usage.output} tokens · {task.usage.costUsd !== null ? "$" + task.usage.costUsd.toFixed(5) : "Cost unavailable"}</p>}
        {task.evidence?.map((item) => <p key={item.label} className={small}>{label(item.mode)} · {item.url ? <a className="text-accent" href={item.url} target="_blank" rel="noreferrer">{item.label}</a> : item.label}</p>)}
        {!!task.attempts.length && <details className={small}><summary>Attempts ({task.attempts.length})</summary>
          {task.attempts.map((attempt, index) => <p key={index}>{attempt.startedAt} → {attempt.finishedAt ?? "running"} {attempt.error}</p>)}
        </details>}
        {task.output && <details className="mt-2 text-sm"><summary>Agent output</summary><Document text={task.output} /></details>}
      </li>)}
    </ol>}
    {run.output && <section className="space-y-2"><div className="flex items-center justify-between"><h4 className="font-semibold">Final deliverable</h4>
      <button className={actionClass + " flex gap-1"} onClick={() => download(run)}><Download size={14} /> Markdown</button></div><Document text={run.output} /></section>}
    <details className={small}>
      <summary>Execution and audit log ({run.events.length})</summary>
      <ol className="mt-2 max-h-48 space-y-1 overflow-auto">{run.events.map((event, index) => <li key={index}>{new Date(event.at).toLocaleTimeString()} · {event.message}</li>)}</ol>
    </details>
    <form className="space-y-2 border-t border-line pt-3" onSubmit={async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const result = await send<{ id: string }>("revise", { id: run.id, instruction: form.get("instruction") });
      if (result) onStart(result.id);
    }}>
      <Field label="Add a new instruction" hint={active ? "Interrupt this run and continue in a new, linked run." : "Use this run as context for a follow-up."}>
        <input name="instruction" className={inputClass} required maxLength={4000} placeholder="Focus the report on school partnerships." />
      </Field>
      <button className={actionClass}>Continue with new instruction</button>
    </form>
  </article>;
}

function Approvals({ data, send }: { data: Snapshot; send: Send }) {
  const items = data.runs.flatMap((run) => run.tasks.flatMap((task) => task.approval ? [{ run, task, approval: task.approval }] : []));
  return <div className="space-y-3">
    {!items.length && <p className={small}>No actions have requested approval.</p>}
    {items.map(({ run, task, approval }) => <article className={card + " space-y-2"} key={approval.id}>
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{toolNames[approval.preview.tool]}</h3><span className={small}>{label(approval.status)}</span></div>
      <p className="break-words text-sm">{approval.preview.input}</p>
      {approval.preview.destination && <p className={small}>Destination · {approval.preview.destination}</p>}
      <p className={small}>{label(run.mode)} · {new Date(approval.requestedAt).toLocaleString()} · Run {run.id.slice(0, 8)}</p>
      {approval.status === "pending" && <div className="flex gap-2">
        <Button onClick={() => void send("decision", { id: run.id, taskId: task.id, approve: true })}>Approve action</Button>
        <button className={actionClass} onClick={() => void send("decision", { id: run.id, taskId: task.id, approve: false })}>Reject action</button>
      </div>}
      {task.error && <p className={small}>{task.error}</p>}
    </article>)}
  </div>;
}

function Workflows({ data, send, onStart }: { data: Snapshot; send: Send; onStart: (id: string) => void }) {
  const [room, setRoom] = useState(data.rooms.find((item) => item.name === "Market Intelligence")?.id ?? data.rooms[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>(data.providers.length ? "live" : "mock");
  return <div className="space-y-3">
    <form className={card + " space-y-3"} onSubmit={async (event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      await send("schedule", { input: { name: values.get("name"), brief: values.get("brief"), everyMinutes: Number(values.get("interval")), roomId: room, mode } });
    }}>
      <h3 className="font-semibold">Schedule a recurring brief</h3>
      <Field label="Workflow name"><input name="name" className={inputClass} required maxLength={80} /></Field>
      <Field label="Brief"><textarea name="brief" className={inputClass} required minLength={4} maxLength={10000} rows={3} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Room"><RoomSelect rooms={data.rooms} value={room} onChange={setRoom} /></Field>
        <Field label="Mode"><ModeSelect providers={data.providers} value={mode} onChange={setMode} /></Field>
      </div>
      <Field label="Repeat every (minutes)"><input name="interval" type="number" className={inputClass} min={1} max={525600} defaultValue={1440} required /></Field>
      <Button type="submit">Save schedule</Button>
    </form>
    {data.workflows.map((workflow) => <article className={card + " space-y-2"} key={workflow.id}>
      <h3 className="font-semibold">{workflow.name}</h3>
      <p className={small}>{label(workflow.mode)} · {workflow.paused ? "Paused" : "Next run " + new Date(workflow.nextAt).toLocaleString()} · Every {workflow.everyMinutes} min</p>
      <div className="flex flex-wrap gap-2">
        <button className={actionClass} onClick={async () => {
          const result = await send<{ id: string }>("runWorkflow", { id: workflow.id });
          if (result) onStart(result.id);
        }}>Run now</button>
        <button className={actionClass} onClick={() => void send("pauseWorkflow", { id: workflow.id, paused: !workflow.paused })}>{workflow.paused ? "Resume" : "Pause"}</button>
      </div>
      <div className="space-y-1">
        {data.runs.filter((run) => run.workflowId === workflow.id).map((run) =>
          <button className="block text-left text-xs text-accent" key={run.id} onClick={() => onStart(run.id)}>
            {new Date(run.createdAt).toLocaleString()} · {label(run.status)}{run.error ? " · " + run.error : ""}
          </button>)}
      </div>
    </article>)}
  </div>;
}

function ProfileFields({ value, set, providers }: { value: AgentProfile; set: (profile: AgentProfile) => void; providers: ProviderInfo[] }) {
  const ids = Object.keys(skills) as SkillId[];
  const tools = Object.keys(toolNames) as WorkforceTool[];
  return <div className="space-y-3">
    <Field label="Expected output"><input className={inputClass} maxLength={300} required value={value.outputFormat} onChange={(event) => set({ ...value, outputFormat: event.target.value })} /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      {(["provider", "fallback"] as const).map((key) => <Field key={key} label={key === "provider" ? "Workforce model provider" : "Fallback provider"}>
        <select className={inputClass} value={value[key] ?? ""} onChange={(event) => set({ ...value, [key]: event.target.value || undefined })}>
          <option value="">Auto</option>
          {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.id} · {provider.endpoint}</option>)}
        </select>
      </Field>)}
    </div>
    <fieldset className="grid grid-cols-2 gap-2 text-xs"><legend className="mb-2 text-sm">Skills</legend>
      {ids.map((id) => <label className="flex gap-2" key={id}><input type="checkbox" checked={value.skills.includes(id)} onChange={(event) => set({
        ...value, skills: event.target.checked ? [...value.skills, id] : value.skills.filter((item) => item !== id),
      })} />{skills[id].name}</label>)}
    </fieldset>
    <fieldset className="space-y-2 text-xs"><legend className="mb-2 text-sm">Tool permissions</legend>
      {tools.map((tool) => <div className="grid grid-cols-2 gap-2" key={tool}>
        <label className="flex gap-2"><input type="checkbox" checked={value.allowedTools.includes(tool)} onChange={(event) => set({
          ...value, allowedTools: event.target.checked ? [...value.allowedTools, tool] : value.allowedTools.filter((item) => item !== tool),
          preapprovedTools: event.target.checked ? value.preapprovedTools : value.preapprovedTools.filter((item) => item !== tool),
        })} />{toolNames[tool]}</label>
        {tool !== "githubIssue" && <label className="flex gap-2"><input type="checkbox" disabled={!value.allowedTools.includes(tool)} checked={value.preapprovedTools.includes(tool)} onChange={(event) => set({
          ...value, preapprovedTools: event.target.checked ? [...value.preapprovedTools, tool] : value.preapprovedTools.filter((item) => item !== tool),
        })} />Pre-approved</label>}
      </div>)}
    </fieldset>
    <fieldset className="flex gap-4 text-xs"><legend className="mb-2 text-sm">Memory scopes</legend>
      {(["agent", "room", "project"] as const).map((scope) => <label className="flex gap-2" key={scope}><input type="checkbox" checked={value.memoryScopes.includes(scope)} onChange={(event) => set({
        ...value, memoryScopes: event.target.checked ? [...value.memoryScopes, scope] : value.memoryScopes.filter((item) => item !== scope),
      })} />{label(scope)}</label>)}
    </fieldset>
  </div>;
}

function Agents({ data, send }: { data: Snapshot; send: Send }) {
  const [draft, setDraft] = useState<BotInput>();
  const [brief, setBrief] = useState("");
  const [mode, setMode] = useState<Mode>(data.providers.length ? "live" : "mock");
  const [selected, setSelected] = useState("");
  const [profile, setProfile] = useState<AgentProfile>();
  const [approval, setApproval] = useState<ApprovalMode>("ask");
  const [model, setModel] = useState("");
  return <div className="space-y-3">
    <form className={card + " space-y-3"} onSubmit={async (event) => {
      event.preventDefault();
      const result = await send<BotInput>("draftAgent", { brief, mode });
      if (result) setDraft(result);
    }}>
      <h3 className="font-semibold">Create an agent from a description</h3>
      <Field label="What should this agent do?"><textarea className={inputClass} required minLength={4} maxLength={3000} rows={3} value={brief} onChange={(event) => setBrief(event.target.value)} placeholder="Create a market research agent named Iris. Cite the source for each claim." /></Field>
      <Field label="Drafting mode"><ModeSelect providers={data.providers} value={mode} onChange={setMode} /></Field>
      <Button type="submit">Draft agent</Button>
    </form>
    {draft?.workforce && <form className={card + " space-y-3"} onSubmit={async (event) => {
      event.preventDefault();
      const result = await send<Bot>("createAgent", { name: draft.name, title: draft.title, instructions: draft.instructions, model: draft.model, profile: draft.workforce });
      if (result) setDraft(undefined);
    }}>
      <h3 className="font-semibold">Review and save agent</h3>
      <Field label="Name"><input className={inputClass} required maxLength={40} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field label="Role"><input className={inputClass} required maxLength={80} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></Field>
      <Field label="Instructions"><textarea className={inputClass} required maxLength={8000} rows={3} value={draft.instructions} onChange={(event) => setDraft({ ...draft, instructions: event.target.value })} /></Field>
      <Field label="Model ID"><input className={inputClass} required maxLength={180} value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} /></Field>
      <ProfileFields value={draft.workforce} set={(value) => setDraft({ ...draft, workforce: value })} providers={data.providers} />
      <Button type="submit">Save agent</Button>
    </form>}
    <form className={card + " space-y-3"} onSubmit={async (event) => {
      event.preventDefault();
      if (profile) await send("updateAgent", { id: selected, profile, approval, model });
    }}>
      <h3 className="font-semibold">Manage agent skills and tools</h3>
      <Field label="Agent"><select className={inputClass} value={selected} onChange={(event) => {
        const bot = data.bots.find((item) => item.id === event.target.value);
        setSelected(event.target.value);
        setProfile(bot?.workforce);
        if (bot) { setApproval(bot.approval); setModel(bot.model); }
      }}>
        <option value="">Choose an agent</option>
        {data.bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name} · {bot.title}</option>)}
      </select></Field>
      {profile && <>
        <Field label="Permission mode"><select className={inputClass} value={approval} onChange={(event) => setApproval(event.target.value as ApprovalMode)}>
          <option value="ask">Ask First</option><option value="controlled">Controlled Access</option><option value="full">Full Access</option>
        </select></Field>
        <Field label="Model ID"><input className={inputClass} required maxLength={180} value={model} onChange={(event) => setModel(event.target.value)} /></Field>
        <ProfileFields value={profile} set={setProfile} providers={data.providers} />
        <Button type="submit">Save configuration</Button>
      </>}
    </form>
  </div>;
}

function Memory({ data, send, roomId }: { data: Snapshot; send: Send; roomId?: string }) {
  const [scope, setScope] = useState<"agent" | "room" | "project">("project");
  const [id, setId] = useState("meetuniversity");
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState("");
  const [reason, setReason] = useState("");
  return <form className={card + " space-y-3"} onSubmit={async (event) => {
    event.preventDefault();
    const result = await send<{ text: string }>("saveMemory", { scope, id, text, reason });
    if (result) { setText(result.text); setReason(""); }
  }}>
    <h3 className="font-semibold">Editable Markdown memory</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Scope"><select className={inputClass} value={scope} onChange={(event) => {
        const next = event.target.value as typeof scope;
        setScope(next);
        setId(next === "project" ? "meetuniversity" : next === "room" ? roomId ?? data.rooms[0]?.id ?? "" : data.bots[0]?.id ?? "");
        setLoaded("");
      }}><option value="project">Project</option><option value="room">Room</option><option value="agent">Individual agent</option></select></Field>
      <Field label="Memory owner">{scope === "room" ? <RoomSelect rooms={data.rooms} value={id} onChange={setId} />
        : scope === "agent" ? <select className={inputClass} value={id} onChange={(event) => setId(event.target.value)}>
          {data.bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}</select>
          : <input className={inputClass} value={id} onChange={(event) => setId(event.target.value)} />}</Field>
    </div>
    <button type="button" className={actionClass} onClick={async () => {
      const result = await send<{ text: string }>("readMemory", { scope, id });
      if (result) { setText(result.text); setLoaded(scope + "/" + id); setReason(""); }
    }}>Load memory</button>
    {loaded === scope + "/" + id && <>
      <Field label="Markdown"><textarea rows={12} className={inputClass + " font-mono"} value={text} onChange={(event) => setText(event.target.value)} maxLength={100000} /></Field>
      <Field label="Why is this being saved?"><input className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={180} /></Field>
      <Button type="submit">Save memory</Button>
    </>}
  </form>;
}

function Integrations({ data, send }: { data: Snapshot; send: Send }) {
  const [results, setResults] = useState<Record<string, string>>({});
  return <div className="space-y-3">
    {data.integrations.map((item) => <form className={card + " space-y-2"} key={item.id} onSubmit={async (event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const result = await send<{ text: string }>("checkIntegration", { tool: item.id, input: fields.get("input") });
      if (result) setResults((previous) => ({ ...previous, [item.id]: result.text }));
    }}>
      <h3 className="font-semibold">{item.name}</h3>
      <p className={small}>{item.description}</p>
      {item.id !== "githubIssue" ? <>
        <Field label="Test query"><input className={inputClass} name="input" defaultValue={item.sample} required maxLength={500} /></Field>
        <button className={actionClass}>Run live check</button>
      </> : <p className={small}>{item.available ? "Configured. Propose an issue from a run." : "Requires an authorized test repository and a token."}</p>}
      {results[item.id] && <><p className="text-xs font-medium text-ok">Live response</p><Document text={results[item.id]} /></>}
    </form>)}
    <div className={card}><h3 className="mb-2 font-semibold">Configured model endpoints</h3>
      {data.providers.length ? data.providers.map((provider) => <p className={small} key={provider.id}>{provider.id} · {provider.model} · {provider.endpoint}</p>)
        : <p className={small}>Mock is available. Configure a local or hosted endpoint in the server environment for Live mode.</p>}
    </div>
  </div>;
}

export function WorkforcePanel({ onClose, roomId }: { onClose: () => void; roomId?: string }) {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [operation, setOperation] = useState("");
  const [section, setSection] = useState<Section>("Runs");
  const [selected, setSelected] = useState("");
  useEffect(() => {
    let alive = true;
    async function refresh() {
      try {
        const response = await request<Snapshot>();
        if (alive) setData(response);
      } catch (failure) {
        if (alive) setError(failure instanceof Error ? failure.message : "Could not load workforce.");
      }
    }
    void refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 2200);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  async function send<T>(name: string, values: Record<string, unknown>) {
    if (operation) return;
    setError("");
    setOperation(name);
    try {
      const result = await request<T>({ operation: name, ...values });
      setData(await request<Snapshot>());
      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Workforce operation failed.");
    } finally {
      setOperation("");
    }
  }

  const pending = data?.runs.reduce((total, run) => total + run.tasks.filter((task) => task.approval?.status === "pending").length, 0) ?? 0;
  const active = data?.runs.find((run) => run.id === selected);
  const showRun = (id: string) => { setSelected(id); setSection("Runs"); };
  return <Drawer title="Workforce" onClose={onClose} wide>
    <nav aria-label="Workforce sections" className="mb-4 flex flex-wrap gap-1 border-b border-line pb-3">
      {sections.map((item) => <button key={item} className={actionClass + (section === item ? " bg-active text-ink" : " text-mute")}
        aria-pressed={section === item} onClick={() => setSection(item)}>
        {item === "Approvals" && <ShieldCheck className="mr-1 inline" size={13} />}{item}{item === "Approvals" && pending ? " (" + pending + ")" : ""}
      </button>)}
    </nav>
    {error && <p role="alert" className="mb-3 rounded-lg border border-danger/30 p-3 text-sm text-danger">{error}</p>}
    {!data && !error && <p role="status" className={small}>Loading workforce…</p>}
    {operation && <p role="status" className="mb-2 text-xs text-mute">Working…</p>}
    {data && <fieldset disabled={Boolean(operation)} className="min-w-0 space-y-4">
      {section === "Runs" && <>
        <RunForm data={data} roomId={roomId} send={send} onStart={showRun} />
        {active && <RunDetails key={active.id} run={active} data={data} send={send} onStart={showRun} />}
        <section className={card + " space-y-2"}><h3 className="font-semibold">Execution history</h3>
          {!data.runs.length && <p className={small}>Your first run will appear here.</p>}
          {data.runs.map((run) => <button className="block w-full rounded-lg px-2 py-2 text-left hover:bg-hover" key={run.id} data-run-id={run.id} onClick={() => showRun(run.id)}>
            <span className="block truncate text-sm">{run.brief}</span>
            <span className={small}>{label(run.mode)} · {label(run.status)} · {new Date(run.createdAt).toLocaleString()}</span>
          </button>)}
        </section>
      </>}
      {section === "Approvals" && <Approvals data={data} send={send} />}
      {section === "Workflows" && <Workflows data={data} send={send} onStart={showRun} />}
      {section === "Agents" && <Agents data={data} send={send} />}
      {section === "Memory" && <Memory data={data} send={send} roomId={roomId} />}
      {section === "Integrations" && <Integrations data={data} send={send} />}
    </fieldset>}
  </Drawer>;
}
