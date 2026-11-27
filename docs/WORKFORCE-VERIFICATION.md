# Workforce verification

Verified on 24 November 2026 on Windows with Node.js 24.22.3, Next.js 16.4.6, and Ollama running Qwen2.5-1.5B locally. The acceptance suite used a separate application database. The local build and public integration checks required no provider credentials.

| Check | Result |
| --- | --- |
| Initial workspace | Eight configurable agents and five rooms on first start |
| Natural-language factory | Created Iris from an instruction and confirmed it became available immediately |
| Parallel execution and dependencies | Independent task attempts overlapped. Verification and synthesis consumed their outputs in dependency order |
| Real spreadsheet | Six synthetic input rows were parsed and grouped. Revenue total was 2,130,000 sample currency units. The app produced funnel rates and a chart |
| Failure handling | Invalid funnel data produced a visible task error and an available partial report |
| Restart recovery | Three previously running live briefs returned interrupted tasks to the queue and finished after server restart |
| Interrupted brief | A new instruction cancelled the old run, created a linked revision, and left its pending write behind |
| Approval enforcement | An exact GitHub issue preview was rejected. The task had zero attempts and a later approval of the same request was rejected |
| Markdown persistence | A pending approval and a project preference survived a production-server restart. Editing the preference changed what a subsequent task loaded |
| Scheduled workflows | A manual run and a timed run completed through the same engine. Pause and resume updated the workflow. A timed Live competitor run also produced a report |
| Public integrations | GitHub returned repository data, Exa MCP returned search evidence, and DeepWiki MCP returned indexed documentation headings |
| Direct chat | Scout used Ollama for a time-sensitive question, showed the search approval, and returned a live reply with a source card after approval. Declining the search produced no source results and a clear status message |
| Production and static checks | Next.js production build, TypeScript, ESLint, and Git whitespace checks passed |

The four main Live brief results include market research, the Class 11 Aspirations campaign with 30 calendar entries and sample drafts, CSV business analysis, and public repository review. The timed Live competitor report was generated through the same run engine. The two recovery and permission checks exercised real persistence and server-side policy. Mock task text is labeled in the evidence.

Use [the demo guide](demos/README.md) to reproduce the runs. Raw checks, run captures and the screen recording are generated locally under the ignored `data/workforce-evidence` directory. Live inference verification used the local provider. The optional GitHub write was tested through rejection and issued no external write.
