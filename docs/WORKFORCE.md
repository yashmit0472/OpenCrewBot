# OpenCrewBot 2.0 workforce

OpenCrewBot 2.0 extends the upstream Studio1HQ application at commit `4784e3a`. The original MIT license and attribution are in [LICENSE](../LICENSE). The application runs as a single-owner service bound to loopback.

## Setup

1. With Node.js 22.13 or newer and pnpm installed, run `pnpm install --frozen-lockfile`.
2. Start with `pnpm dev` and open `http://127.0.0.1:3000`. The production smoke test uses `pnpm build` followed by `pnpm start`.
3. Open **Workforce** from the sidebar or **Run a business brief** from a room. The first start adds five specialist agents and four workforce rooms to the original three-agent, one-room setup.
4. Mock mode needs no model, keys, or remote service. The application can still calculate actual values from a local sales CSV. For live business output without an API key, install Ollama, run `ollama pull qwen2.5:1.5b`, and start its local service. Then configure `WORKFORCE_LOCAL_URL=http://127.0.0.1:11434/v1` and `WORKFORCE_LOCAL_MODEL=qwen2.5:1.5b` in `.env.local` and restart the app. The tag is a small smoke-test model. A larger instruction model improves synthesis and coverage.
5. For an OpenAI-compatible hosted provider, configure `WORKFORCE_HOSTED_URL`, `WORKFORCE_HOSTED_MODEL`, and the provider's `WORKFORCE_HOSTED_KEY`. An existing Nebius key also enables Nebius. Set `WORKFORCE_PLAN_PROVIDER`, `WORKFORCE_WORK_PROVIDER`, or `WORKFORCE_FALLBACK_PROVIDER` to `local`, `hosted`, or `nebius` where configured. Agents can select a provider, model ID and fallback in **Agents**. The configured model providers are also available to Mastra chat in direct conversations and rooms. When an agent has web search enabled, live chat uses Exa as the keyless search provider if Tavily is unavailable.

Use **Agents** to draft a specialist from a description, review its profile, and save it. Add the agent to a room using the existing room controls. Skills, output formats, provider preferences, tool access, and memory scopes are editable. **Memory** can load and save individual, room, and project Markdown. The existing individual memory tab remains available.

## Execution and persistence

```mermaid
flowchart LR
  Brief[Room business brief] --> Plan[Chief of Staff]
  Schedule[Recurring workflow] --> Plan
  Plan --> State[Validated task graph in SQLite]
  State --> Workers[Dependency scheduler and bounded workers]
  Workers --> Policy[Agent allowlist and approval decision]
  Policy --> Tools[CSV analysis, GitHub, or public MCP]
  Workers --> Models[Local, hosted, or Nebius model]
  Memory[Editable Markdown memory] --> Models
  Tools --> Verify[Evidence verification]
  Models --> Verify
  Verify --> Final[Final Markdown and audit history]
```

The Next.js interface, API guard, SQLite database, bot and room records, Markdown memory, and original Mastra chat are retained. The workforce extension adds persistent run and schedule records in the same application database. The Chief of Staff validates the model's proposed graph before running it. A validated rules-based plan is recorded when the live model produces an invalid graph. Mock planning uses the same rules. Independent tasks can start together. Dependent tasks receive their inputs and status, including rejections and failures. An eligible working agent can request a bounded verification handoff to another member. The run is limited to 14 tasks and three concurrent tasks. Each local process takes up to three concurrent runs.

Runs record statuses, reasons, timestamps, attempts, selected model and reported usage, outputs, decisions, and linked evidence. Retryable read/model failures get a second attempt. Non-retryable inputs and external writes surface a failure without blind retries. Cancelling invalidates queued work and signals active tasks. On restart, work found in flight is recovered from SQLite. Reads and calculations can resume from their checkpoint, while a possibly committed write is marked failed for manual verification. A pending approval or clarification is still present after restart. A follow-up creates a linked run, cancels an active predecessor, and gives the planner prior completed work as context. Approval decisions and writes do not carry into a follow-up.

The three policy levels are Ask First, Controlled Access (pre-approved tools), and Full Access (tools in the agent's allowed set). A GitHub issue always requires explicit review of its title and destination, and can only be written to the repository set in the server environment. Rejection invalidates the request and starts zero execution attempts. Drafting a report, source links, or an issue proposal has no write effect. Read-only integration checks are explicitly initiated by the local user. The existing Connections panel remains available for Composio and custom remote MCP servers.

Agent memory stays in `data/workspaces/<agent-id>/MEMORY.md`. Room and project files are under `data/memory/room/<room-id>/MEMORY.md` and `data/memory/project/<project-id>/MEMORY.md`. Saving through the workforce memory manager adds an ISO timestamp and a reason. Each task reloads its selected scopes. Keep preferences, decisions and ongoing context in Markdown. The run history in SQLite holds the full execution record.

## Live and simulated features

| Feature | Live behavior | Mock behavior |
| --- | --- | --- |
| Planning and writing | Configured model with validated plans and recorded fallback | Deterministic task routing and clearly labeled scripted text |
| Exa MCP | Public web search with source text and URLs | Labeled action simulation |
| GitHub | Public repository files and metadata | Labeled action simulation |
| DeepWiki MCP | Documentation headings for public indexed repositories | Labeled action simulation |
| GitHub issue | Optional token and fixed test repository, plus approval | Labeled action simulation after approval |
| Task engine, history, approvals, scheduler and memory | Real local persistence | Same local engine and persistence |
| Sales CSV | Real calculations, chart and attached synthetic or user data | Same real calculations with a mock narrative |

## Dependencies, costs and licenses

- Package versions are recorded in [pnpm-lock.yaml](../pnpm-lock.yaml). The Windows build uses Tailwind's MIT-licensed PostCSS adapter. Next.js is on the patched 16.4.6 release under the MIT license. [Tailwind license](https://github.com/tailwindlabs/tailwindcss/blob/v4.3.3/LICENSE), [Next.js license](https://github.com/vercel/next.js/blob/v16.4.6/license.md), and [security release](https://nextjs.org/blog/november-2026-security-release).
- Optional local inference uses Ollama. The example model Qwen2.5-1.5B-Instruct is Apache-2.0 and its Ollama download is approximately 986 MB. Local inference has no provider token fee and uses local compute and storage. [Ollama model listing](https://ollama.com/library/qwen2.5:1.5b) and [Qwen model card](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct).
- Exa offers keyless public MCP subject to rate limits. DeepWiki covers indexed public repositories. GitHub's public API has unauthenticated rate limits. These are external services, and the applicable service terms remain with their operators. [Exa MCP](https://exa.ai/mcp), [DeepWiki MCP](https://cognition.com/blog/deepwiki-mcp-server), and [GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).
- Nebius and optional hosted endpoints charge according to the configured model/provider. Set the optional per-million-token prices for hosted or local endpoints, or leave unknown costs blank. Other upstream integrations such as Tavily, Browserbase, Jev and Composio are optional and are billed according to their providers. Check the license for each separately configured model before use.

Keep credentials in environment files excluded by Git or in the operating system environment. A hosted model receives the brief and task context. Public web and repository tools send the requested query or repository name to their respective services.

## Troubleshooting and limits

- The app is for one local owner and requires an active server process for schedules. An overdue workflow produces one catch-up run after startup.
- If Live is unavailable, check the configured provider and whether its chat-completions endpoint is reachable. If a public integration is rate-limited or a repo is unindexed, inspect the task error and run the integration's explicit live check.
- Sales upload accepts CSV exports with the funnel header described in the interface. The grouped calculations use the supplied currency units. Formula-bearing Excel workbooks and arbitrary column mappings are outside this implementation.
- The optional external action creates a GitHub issue. Code changes are proposals in the report. GitHub write access is limited to the configured target and optional token.
- The local dashboard shows recent execution history; SQLite retains older records. Model outputs require human review, particularly for small local models.
- The review agent focuses on defensive reliability and maintainability. The GitHub evidence adapter reads metadata, root files, README and recent issues. DeepWiki provides additional indexed architecture context where available.

See [Feature audit](WORKFORCE-AUDIT.md), [verification results](WORKFORCE-VERIFICATION.md), and [demo guide](demos/README.md).
