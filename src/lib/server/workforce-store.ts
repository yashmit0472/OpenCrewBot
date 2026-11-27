import { db } from "./db";
import type { WorkforceRun, Workflow } from "@/lib/shared/workforce";

type RecordType = "workforce_runs" | "workforce_workflows";

export async function getRecord<T>(table: RecordType, id: string): Promise<T | undefined> {
  const result = await (await db()).execute({ sql: "SELECT data FROM " + table + " WHERE id = ?", args: [id] });
  return result.rows[0] ? JSON.parse(String(result.rows[0].data)) as T : undefined;
}

export async function records<T>(table: RecordType, limit: number): Promise<T[]> {
  const result = await (await db()).execute({ sql: "SELECT data FROM " + table + " ORDER BY updated_at DESC LIMIT ?", args: [limit] });
  return result.rows.map((row) => JSON.parse(String(row.data)) as T);
}

export async function insertRun(run: WorkforceRun) {
  const result = await (await db()).execute({
    sql: "INSERT OR IGNORE INTO workforce_runs (id, updated_at, data) VALUES (?, ?, ?)",
    args: [run.id, run.updatedAt, JSON.stringify(run)],
  });
  return result.rowsAffected === 1;
}

export async function editRun(id: string, edit: (draft: WorkforceRun) => boolean): Promise<WorkforceRun | undefined> {
  const client = await db();
  for (let tryNumber = 0; tryNumber < 12; tryNumber++) {
    const row = (await client.execute({ sql: "SELECT data FROM workforce_runs WHERE id = ?", args: [id] })).rows[0];
    if (!row) return;
    const previous = String(row.data);
    const draft = JSON.parse(previous) as WorkforceRun;
    if (!edit(draft)) return;
    draft.updatedAt = new Date().toISOString();
    const result = await client.execute({
      sql: "UPDATE workforce_runs SET data = ?, updated_at = ? WHERE id = ? AND data = ?",
      args: [JSON.stringify(draft), draft.updatedAt, id, previous],
    });
    if (result.rowsAffected) return draft;
  }
  throw new Error("Run update conflicted repeatedly. Retry the action.");
}

export const getRun = (id: string) => getRecord<WorkforceRun>("workforce_runs", id);
export const getWorkflow = (id: string) => getRecord<Workflow>("workforce_workflows", id);
export const listRuns = () => records<WorkforceRun>("workforce_runs", 150);
export const listWorkflows = () => records<Workflow>("workforce_workflows", 250);

export async function activeRuns() {
  const result = await (await db()).execute("SELECT data FROM workforce_runs WHERE json_extract(data, '$.status') IN ('planning', 'running', 'waiting')");
  return result.rows.map((row) => JSON.parse(String(row.data)) as WorkforceRun);
}

export async function saveWorkflow(workflow: Workflow, expected?: Workflow) {
  const client = await db();
  const updatedAt = new Date().toISOString();
  const data = JSON.stringify(workflow);
  if (expected) {
    const result = await client.execute({
      sql: "UPDATE workforce_workflows SET data = ?, updated_at = ? WHERE id = ? AND data = ?",
      args: [data, updatedAt, workflow.id, JSON.stringify(expected)],
    });
    return result.rowsAffected === 1;
  }
  await client.execute({
    sql: "INSERT INTO workforce_workflows (id, updated_at, data) VALUES (?, ?, ?)",
    args: [workflow.id, updatedAt, data],
  });
  return true;
}
