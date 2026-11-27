# MeetUniversity demonstration guide

Run each example through Workforce. The briefs below are inputs. The engine builds the plan and generates its own output at execution time. Select Live when a local or hosted model is available.

| Demonstration | Room and input | Show on screen |
| --- | --- | --- |
| Market intelligence | Market Intelligence. “Research MeetUniversity competitors for Aspirations, Study Abroad / University Applications, and School Partnerships. Compare offers, public pricing, target customers, and positioning in a cited table. Identify opportunities and deliver one report.” | Concurrent search tasks, evidence URLs, verifier output, report |
| Class 11 campaign | Campaigns. “Develop an Aspirations campaign targeting Class 11 students. Research the audience, identify concerns, propose creative concepts, and deliver exactly 30 day-by-day content ideas plus sample assets or drafts.” | Audience research, strategy, day-by-day calendar, sample copy |
| Sales analysis | Business Analysis. Attach [sample sales CSV](meetuniversity-sales.csv). “Calculate the funnel, compare segment performance, identify bottlenecks and revenue opportunities, and recommend priorities.” | Funnel calculations, chart, segment evidence and recommendations |
| Development team | Development. Set the public repository to `vercel/next.js` or another public repository. “Inspect this repository, identify documented reliability and maintainability issues, and propose a prioritized development plan with sources.” | GitHub and DeepWiki evidence, proposed changes, explicit approval before any write |
| Autonomous routine | Workflows. Schedule competitor monitoring for Market Intelligence with a one-minute interval for the recording. | Scheduled trigger, execution history, generated report, pause and resume |
| Memory | Teach an individual or project preference in Memory, run a brief, restart, and load it. Edit the Markdown to correct the preference, then run a follow-up. | Previous and updated memory, reason and date, corrected output |
| Human intervention | Development. Set a repository and enter a proposed issue title under GitHub action. Wait for the approval, then reject it. | Exact title and destination, rejected state, zero execution attempts and audit log |

For the live evaluator, create a new specialist and room and submit an unfamiliar brief. During a run, use **Add a new instruction**. Review the linked execution and check that the adjusted brief and current memory are present.

For repeatable acceptance checks against a local server, run `node scripts/workforce-check.mjs`, then restart with the same data directory and run `node scripts/workforce-check.mjs restart`. Run `node scripts/workforce-check.mjs checks` for public integrations. Set `WORKFORCE_TEST_URL` if needed. The default verification server is `http://127.0.0.1:3036`. Raw evidence goes into the ignored `data/workforce-evidence` directory.
