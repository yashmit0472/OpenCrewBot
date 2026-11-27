import { InputError } from "./errors";
import { costUsd, DEFAULT_MODEL, findModel } from "./models";
import type { ModelUsage, ProviderInfo } from "@/lib/shared/workforce";
import type { Bot } from "@/lib/shared/types";

interface Provider extends ProviderInfo {
  baseUrl: string;
  token?: string;
  inputPrice?: number;
  outputPrice?: number;
}

function providers(): Provider[] {
  const result: Provider[] = [];
  if (process.env.NEBIUS_API_KEY) {
    result.push({ id: "nebius", endpoint: "hosted", baseUrl: "https://api.tokenfactory.nebius.com/v1", token: process.env.NEBIUS_API_KEY, model: process.env.WORKFORCE_NEBIUS_MODEL || DEFAULT_MODEL });
  }
  for (const id of ["local", "hosted"] as const) {
    const prefix = "WORKFORCE_" + id.toUpperCase();
    const baseUrl = process.env[prefix + "_URL"];
    const model = process.env[prefix + "_MODEL"];
    if (!baseUrl || !model) continue;
    const url = new URL(baseUrl);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || (id === "local" ? !loopback || !["http:", "https:"].includes(url.protocol) : url.protocol !== "https:")) {
      throw new Error("Invalid model endpoint configuration for " + id);
    }
    const price = (key: string) => {
      const value = process.env[prefix + key];
      return value && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
    };
    result.push({ id, endpoint: id, model, baseUrl: url.href.replace(/\/$/, ""), token: process.env[prefix + "_KEY"], inputPrice: price("_INPUT_PER_M"), outputPrice: price("_OUTPUT_PER_M") });
  }
  return result;
}

export function providerInfo(): ProviderInfo[] {
  return providers().map(({ id, model, endpoint }) => ({ id, model, endpoint }));
}

export function chatModel(bot: Bot) {
  const available = providers();
  const selected = available.find((provider) => provider.id === bot.workforce?.provider) ?? available[0];
  if (!selected) return undefined;
  const usesBotModel = selected.id === "nebius"
    || (selected.id === bot.workforce?.provider && bot.model !== DEFAULT_MODEL);
  return { ...selected, model: usesBotModel ? bot.model : selected.model };
}

export async function modelCost(provider: Pick<Provider, "id" | "model" | "inputPrice" | "outputPrice">, input: number, output: number) {
  if (provider.id === "nebius") return costUsd(await findModel(provider.model), input, output);
  return provider.inputPrice !== undefined && provider.outputPrice !== undefined
    ? (input * provider.inputPrice + output * provider.outputPrice) / 1e6 : null;
}

export async function complete(options: {
  system: string;
  prompt: string;
  purpose: "plan" | "work" | "verify" | "final" | "factory";
  provider?: string;
  fallback?: string;
  model?: string;
  signal: AbortSignal;
}): Promise<{ text: string; usage: ModelUsage }> {
  const list = providers();
  if (!list.length) throw new InputError("Configure a local or hosted model to use Live mode.");
  const preferred = options.provider ?? (options.purpose === "work" || options.purpose === "verify"
    ? process.env.WORKFORCE_WORK_PROVIDER ?? "local"
    : process.env.WORKFORCE_PLAN_PROVIDER ?? "nebius");
  const fallback = options.fallback ?? process.env.WORKFORCE_FALLBACK_PROVIDER;
  const ordered = [...new Set([preferred, fallback, ...list.map((item) => item.id)])];
  const errors: string[] = [];
  for (const id of ordered) {
    const provider = list.find((item) => item.id === id);
    if (!provider) continue;
    options.signal.throwIfAborted();
    const model = options.model && options.provider === id ? options.model : provider.model;
    try {
      const response = await fetch(provider.baseUrl + "/chat/completions", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", ...(provider.token ? { Authorization: "Bearer " + provider.token } : {}) },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: options.system }, { role: "user", content: options.prompt }],
          temperature: 0.2,
          max_tokens: options.purpose === "final" ? 3200 : 1800,
          ...(["plan", "factory"].includes(options.purpose) ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.any([options.signal, AbortSignal.timeout(provider.endpoint === "local" ? 165_000 : 60_000)]),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json() as {
        choices?: { message?: { content?: string } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const answer = data.choices?.[0]?.message?.content?.trim();
      if (!answer) throw new Error("Model returned an empty answer.");
      const input = data.usage?.prompt_tokens ?? 0;
      const output = data.usage?.completion_tokens ?? 0;
      const cost = await modelCost({ ...provider, model }, input, output);
      return { text: answer, usage: { provider: provider.id, model, input, output, costUsd: cost } };
    } catch (error) {
      options.signal.throwIfAborted();
      errors.push(provider.id + ": " + (error instanceof Error ? error.message : "request failed"));
    }
  }
  throw new Error("Model calls failed. " + errors.join(" / "));
}

export function modelJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("The model response was not valid JSON.");
  }
}
