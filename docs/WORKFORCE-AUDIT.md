# Upstream feature audit

Baseline is Studio1-OSS/OpenCrewBot at `4784e3a`. The work stays within the upstream Next.js application, SQLite data directory, bot and room model, and chat UI.

| Assignment module | Upstream baseline | OpenCrewBot 2.0 extension |
| --- | --- | --- |
| A Chief of Staff | Jev, lead, mentions, two-hop sequential routing | Validated structured plans with dependencies, parallel workers, verification, and synthesis |
| B Agent factory | Manually configured bots | Natural-language draft and review, persisted skills, output contracts, memory scopes, and provider options |
| C Collaboration | Shared transcript and sequential mention handoffs | Persistent task collaboration, in-run verification handoffs, threaded clarifications, and linked revisions |
| D Execution | In-memory chat turn queue, interrupt marking | SQLite run state, retries, timeouts, cancellation, resume, failures and audit history |
| E Memory | One persistent editable Markdown file per agent | Shared room/project scopes, edit provenance, and per-task reload |
| F Skills and tools | Built-in tools, QuickJS, remote MCP | Eleven reusable instructions, selective skill loading, CSV calculation, and curated tools |
| G Permissions | Two modes and conversational cards | Three policies, per-agent tool allowlists, approval center, audited dispositions, and rejection enforcement |
| H Integrations | Composio and custom remote MCP configuration | Exa MCP, DeepWiki MCP, and GitHub public data in runs and explicit live checks. Optional gated GitHub issue creation |
| I Schedules | Referenced as a future feature | Persistent recurring briefs, manual runs, pause/resume, and failure history |
| J Models | Nebius catalog, model switching, tokens and estimated cost | Keyless local and configurable hosted endpoints in task runs and Mastra chat, Workforce provider routing and fallback, and usage and cost tracking |

The sample dataset is synthetic. It is processed by the same live calculations as an uploaded CSV. Third-party public read results, local model output, and scripted mock behavior are identified in the interface and evidence.
