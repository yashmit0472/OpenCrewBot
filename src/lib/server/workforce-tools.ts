import { InputError } from "./errors";
import { redactSecrets } from "./memory-files";
import type { ActionPreview, IntegrationInfo, Mode, Task, WorkforceTool } from "@/lib/shared/workforce";

export const integrations: IntegrationInfo[] = [
  { id: "web", name: "Exa Web Search (MCP)", sample: "MeetUniversity study abroad India official competitor services", available: true, description: "Search public web sources. The search query is sent to Exa." },
  { id: "github", name: "GitHub public repositories", sample: "Studio1-OSS/OpenCrewBot", available: true, description: "Read public repository metadata, README, root files, and recent issues." },
  { id: "deepwiki", name: "DeepWiki (MCP)", sample: "vercel/next.js", available: true, description: "Read documentation headings for a public indexed repository." },
  { id: "githubIssue", name: "GitHub issue creation", sample: "Document local installation", available: Boolean(process.env.WORKFORCE_GITHUB_TOKEN && process.env.WORKFORCE_GITHUB_WRITE_REPO), description: "Create an issue in the explicitly configured repository after reviewing the exact issue and approving it." },
];

const repoPattern = /^([\w.-]{1,100})\/([\w.-]{1,100})$/;

export function repositoryName(input: string) {
  const name = input.trim().replace(/^https:\/\/github\.com\//i, "").replace(/\/$|\.git$/g, "");
  if (!repoPattern.test(name) || name.split("/").some((part) => part === "." || part === "..")) {
    throw new InputError("Enter a GitHub repository as owner/name.");
  }
  return name;
}

export function validateAction(action: ActionPreview) {
  if (action.tool === "github" || action.tool === "deepwiki") repositoryName(action.input);
  if (action.tool === "githubIssue") {
    const target = repositoryName(action.destination ?? "");
    if (!action.input.trim() || action.input.length > 180) throw new InputError("Give the issue a title of up to 180 characters.");
    return { ...action, destination: target };
  }
  return action;
}

export const isExternal = (tool: WorkforceTool) => tool !== "spreadsheet";

type McpResponse = { id?: number; error?: { message?: string }; result?: { isError?: boolean; content?: { type: string; text?: string }[] } };

async function callMcp(url: string, name: string, args: Record<string, unknown>, signal: AbortSignal) {
  let session: string | null = null;
  let protocol = "2025-03-26";
  async function send(method: string, params: unknown, id?: number): Promise<McpResponse | undefined> {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal,
      headers: {
        "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": protocol,
        ...(session ? { "Mcp-Session-Id": session } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!response.ok) throw new Error("MCP returned HTTP " + response.status);
    session = response.headers.get("mcp-session-id") ?? session;
    if (id === undefined) {
      await response.body?.cancel();
      return;
    }
    let result: McpResponse | undefined;
    if (response.headers.get("content-type")?.includes("text/event-stream")) {
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      try {
        let pending = "";
        while (!result) {
          const next = await reader.read();
          if (next.done) break;
          pending += next.value.replace(/\r/g, "");
          if (pending.length > 1_000_000) throw new Error("MCP response exceeded the size limit.");
          let boundary = pending.indexOf("\n\n");
          while (boundary >= 0) {
            const frame = pending.slice(0, boundary);
            pending = pending.slice(boundary + 2);
            boundary = pending.indexOf("\n\n");
            const json = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
            if (!json) continue;
            const item = JSON.parse(json) as McpResponse;
            if (item.id === id) { result = item; break; }
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    } else {
      result = await response.json() as McpResponse;
    }
    if (!result || result.error) throw new Error(result?.error?.message ?? "No MCP response.");
    return result;
  }
  try {
    const hello = await send("initialize", { protocolVersion: protocol, capabilities: {}, clientInfo: { name: "OpenCrewBot", version: "2.0.0" } }, 1);
    protocol = (hello?.result as { protocolVersion?: string } | undefined)?.protocolVersion ?? protocol;
    await send("notifications/initialized", {});
    const response = await send("tools/call", { name, arguments: args }, 2);
    const content = response?.result?.content?.filter((part) => part.type === "text").map((part) => part.text).join("\n");
    if (response?.result?.isError || !content?.trim()) throw new Error(content?.slice(0, 400) ?? "MCP returned no text evidence.");
    return content;
  } finally {
    if (session) {
      await fetch(url, { method: "DELETE", redirect: "error", headers: { "Mcp-Session-Id": session, "MCP-Protocol-Version": protocol }, signal: AbortSignal.timeout(1500) })
        .then((response) => response.body?.cancel()).catch(() => {});
    }
  }
}

async function github(path: string, signal: AbortSignal, issue?: string) {
  const response = await fetch("https://api.github.com/repos/" + path, {
    redirect: "error",
    method: issue ? "POST" : "GET",
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "OpenCrewBot-Workforce",
      ...(issue ? { Authorization: "Bearer " + process.env.WORKFORCE_GITHUB_TOKEN, "Content-Type": "application/json" } : {}),
    },
    body: issue ? JSON.stringify({ title: issue }) : undefined,
    signal,
  });
  if (!response.ok) throw new Error("GitHub returned HTTP " + response.status);
  return response.json();
}

function parseCsv(text: string): string[][] {
  const lines: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const value = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '"') {
      if (quoted && value[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || cell.length === 0) quoted = !quoted;
      else throw new InputError("Invalid quote in CSV cell.");
    } else if (!quoted && char === ",") {
      row.push(cell); cell = "";
    } else if (!quoted && (char === "\r" || char === "\n")) {
      if (char === "\r" && value[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((item) => item.trim())) lines.push(row);
      row = []; cell = "";
    } else {
      cell += char;
    }
  }
  if (quoted) throw new InputError("CSV has an unclosed quote.");
  if (row.length || cell.trim()) lines.push([...row, cell]);
  return lines;
}

export function analyzeSales(csv: string) {
  const [header, ...rows] = parseCsv(csv);
  if (!header || rows.length === 0) throw new InputError("Upload a CSV with headers and at least one data row.");
  const required = ["segment", "leads", "qualified", "converted", "revenue"];
  const names = header.map((value) => value.trim().toLowerCase());
  const indexes = required.map((key) => names.indexOf(key));
  if (indexes.includes(-1)) throw new InputError("CSV needs segment, leads, qualified, converted, and revenue columns.");
  type Figures = { leads: number; qualified: number; converted: number; revenue: number };
  const zero = (): Figures => ({ leads: 0, qualified: 0, converted: 0, revenue: 0 });
  const totals = zero();
  const segments = new Map<string, Figures>();
  rows.forEach((row, i) => {
    if (row.length !== header.length) throw new InputError("CSV row " + (i + 2) + " has the wrong number of columns.");
    const [segment, ...cells] = indexes.map((index) => row[index].trim());
    const [leads, qualified, converted, revenue] = cells.map((cell) => cell === "" ? NaN : Number(cell));
    if (!segment || ![leads, qualified, converted].every((value) => Number.isSafeInteger(value) && value >= 0)
      || !Number.isFinite(revenue) || revenue < 0 || qualified > leads || converted > qualified) {
      throw new InputError("Invalid funnel counts or revenue on CSV row " + (i + 2) + ".");
    }
    const figures = segments.get(segment) ?? zero();
    for (const target of [totals, figures]) {
      target.leads += leads; target.qualified += qualified; target.converted += converted; target.revenue += revenue;
    }
    segments.set(segment, figures);
  });
  const rate = (part: number, whole: number) => whole ? (100 * part / whole).toFixed(1) + "%" : "n/a";
  const row = (name: string, item: Figures) => "| " + [
    name.replace(/[|\r\n]/g, " "), item.leads, item.qualified, item.converted, item.revenue.toFixed(2),
    rate(item.qualified, item.leads), rate(item.converted, item.qualified), rate(item.converted, item.leads),
  ].join(" | ") + " |";
  const chart = (name: string, count: number) => name.padEnd(12) + " " + "█".repeat(totals.leads ? Math.round(24 * count / totals.leads) : 0) + " " + count;
  const conversion = totals.qualified ? totals.converted / totals.qualified : 0;
  const qualification = totals.leads ? totals.qualified / totals.leads : 0;
  const bottleneck = !totals.leads ? "No leads recorded" : !totals.qualified || qualification < conversion ? "Lead qualification" : "Qualified-to-converted";
  return [
    "### Sales funnel (" + rows.length + " rows)", "",
    "| Segment | Leads | Qualified | Converted | Revenue | Qualification | Close | Overall |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...[...segments].map(([name, figures]) => row(name, figures)), row("Total", totals), "",
    "```text", chart("Leads", totals.leads), chart("Qualified", totals.qualified), chart("Converted", totals.converted), "```", "",
    "Lowest stage conversion: **" + bottleneck + "**.",
    "A 5 percentage point increase in qualified-to-converted rate would yield an estimated " +
      (totals.qualified * Math.min(0.05, 1 - conversion) * (totals.converted ? totals.revenue / totals.converted : 0)).toFixed(2) +
      " additional revenue, holding volume and observed revenue per conversion constant. Estimates with zero conversions have no observed unit revenue.",
  ].join("\n");
}

export function comparisonEvidence(outputs: string[]) {
  const rows = new Map<string, { title: string; pricing: string }>();
  for (const output of outputs) {
    for (const block of output.split(/(?=^Title: )/gm)) {
      const title = block.match(/^Title: (.+)$/m)?.[1]?.trim();
      const url = block.match(/^URL: (https?:\/\/\S+)$/m)?.[1];
      if (!title || !url || rows.has(url) || /[<>|]/.test(url)) continue;
      const lines = block.split("\n").filter((line) => /price|pric(?:ing|ed)|plan|subscription|\bper\b/i.test(line));
      const pricing = lines.flatMap((line) => line.match(/(?:₹|£|\$|€|INR\s+|USD\s+)\d[\d,.]*(?:\s*\/\s*(?:month|year|student))?/gi) ?? []);
      rows.set(url, { title, pricing: [...new Set(pricing)].slice(0, 3).join(", ") || "No amount confirmed in the retrieved text" });
    }
  }
  const cell = (value: string) => value.replace(/[|<>]/g, " ").slice(0, 160);
  if (!rows.size) return "";
  return ["## Comparison sources and public pricing evidence", "",
    "| Offering or source | Price amounts found in the source | Evidence |", "| --- | --- | --- |",
    ...[...rows].slice(0, 12).map(([url, row]) => "| " + cell(row.title) + " | " + cell(row.pricing) + " | <" + url + "> |"),
    "", "Amounts are excerpts from public pages. Confirm the relevant plan, eligibility, and currency with the publisher.",
  ].join("\n");
}

export async function executeAction(raw: ActionPreview, mode: Mode, signal: AbortSignal, csv?: string): Promise<{ text: string; evidence: NonNullable<Task["evidence"]> }> {
  const action = validateAction(raw);
  if (action.tool === "spreadsheet") {
    if (!csv) throw new InputError("Attach a sales CSV or paste the data first.");
    return { text: analyzeSales(csv), evidence: [{ label: "Uploaded CSV calculations", mode: "local" }] };
  }
  if (mode === "mock") {
    return { text: "Simulated " + action.tool + " request for " + action.input + ". No remote service was called.", evidence: [{ label: action.tool, mode: "mock" }] };
  }
  let text: string;
  let url: string;
  if (action.tool === "web") {
    url = "https://exa.ai/mcp";
    text = await callMcp("https://mcp.exa.ai/mcp", "web_search_exa", { query: action.input, numResults: 5 }, signal);
  } else if (action.tool === "deepwiki") {
    const repo = repositoryName(action.input);
    url = "https://deepwiki.com/" + repo;
    text = await callMcp("https://mcp.deepwiki.com/mcp", "read_wiki_structure", { repoName: repo }, signal);
  } else if (action.tool === "githubIssue") {
    const repo = action.destination!;
    if (!process.env.WORKFORCE_GITHUB_TOKEN || process.env.WORKFORCE_GITHUB_WRITE_REPO?.toLowerCase() !== repo.toLowerCase()) {
      throw new InputError("Issue creation is unavailable for that repository. Configure an authorized test repository on the server.");
    }
    const result = await github(repo + "/issues", signal, action.input);
    url = String(result.html_url);
    text = "Created " + url;
  } else {
    const repo = repositoryName(action.input);
    url = "https://github.com/" + repo;
    const [metadata, files, readme, issues] = await Promise.all([
      github(repo, signal),
      github(repo + "/contents", signal).catch(() => []),
      github(repo + "/readme", signal).catch(() => null),
      github(repo + "/issues?state=open&per_page=5", signal).catch(() => []),
    ]);
    const root = Array.isArray(files) ? files.map((entry) => entry.name).join(", ") : "Unavailable";
    const docs = readme?.encoding === "base64" ? Buffer.from(readme.content, "base64").toString("utf8").slice(0, 5000) : "Unavailable";
    const openIssues = Array.isArray(issues) ? issues.filter((entry) => !entry.pull_request).map((entry) => ({ title: entry.title, url: entry.html_url })) : [];
    text = ["Repository: " + url, "Description: " + metadata.description, "Root files: " + root, "Recent issues: " + JSON.stringify(openIssues), "README:", docs].join("\n");
  }
  return { text: redactSecrets(text).slice(0, 16_000), evidence: [{ label: action.tool, mode: "live", url }] };
}
