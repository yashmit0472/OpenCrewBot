import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DATA_DIR } from "./config";
import { InputError } from "./errors";
import { readMemory, redactSecrets, writeMemory } from "./memory-files";

export type MemoryScope = "agent" | "room" | "project";
export const scopeId = /^[a-z0-9][a-z0-9-]{0,63}$/;

function memoryFile(scope: Exclude<MemoryScope, "agent">, id: string) {
  return join(DATA_DIR, "memory", scope, id, "MEMORY.md");
}

export function readScopedMemory(scope: MemoryScope, id: string) {
  if (!scopeId.test(id)) throw new InputError("Invalid memory identifier.");
  if (scope === "agent") return readMemory(id);
  try {
    return readFileSync(memoryFile(scope, id), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return "# " + scope + " memory\n\n";
  }
}

export function saveScopedMemory(scope: MemoryScope, id: string, content: string, why: string) {
  if (!scopeId.test(id)) throw new InputError("Invalid memory identifier.");
  if (content.length > 100_000) throw new InputError("Memory is limited to 100,000 characters.");
  const note = "\n\n<!-- Edited " + new Date().toISOString() + " | " + why.replace(/[^\w .,/-]/g, " ").slice(0, 180) + " -->\n";
  const safe = redactSecrets(content.trimEnd() + note);
  if (scope === "agent") return writeMemory(id, safe);
  const file = memoryFile(scope, id);
  mkdirSync(join(file, ".."), { recursive: true });
  const pending = file + "." + randomUUID() + ".tmp";
  writeFileSync(pending, safe, { encoding: "utf8", flag: "wx" });
  renameSync(pending, file);
  return safe;
}
