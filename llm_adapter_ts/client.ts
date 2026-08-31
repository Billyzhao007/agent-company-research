/**
 * TypeScript 示意：与 Python llm_adapter 同一套环境变量约定。
 * 供 CaE / llm-git-graph / AgentCompany 移植时对照，不作为本模板的可运行依赖。
 *
 * Provider: zhipu | azure | openai_compat（环境变量 LLM_PROVIDER）
 */

export type Provider = "zhipu" | "azure" | "openai_compat";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMEnvConfig {
  provider: Provider;
  model: string;
  apiKey: string;
  url: string;
  headers: Record<string, string>;
  timeoutMs: number;
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`缺少环境变量 ${name}`);
  return v;
}

/** 从 process.env 解析连接信息（不硬编码 key）。 */
export function loadConfig(): LLMEnvConfig {
  const provider = (process.env.LLM_PROVIDER ?? "zhipu") as Provider;
  const timeoutMs = Number(process.env.LLM_TIMEOUT ?? "120") * 1000;

  if (provider === "zhipu") {
    const base = (process.env.ZHIPU_BASE_URL ?? "https://open.bigmodel.cn/api/paas/v4").replace(
      /\/$/,
      "",
    );
    const model = process.env.LLM_MODEL ?? process.env.ZHIPU_MODEL ?? "glm-4-flash";
    return {
      provider,
      model,
      apiKey: requireEnv("ZHIPU_API_KEY"),
      url: `${base}/chat/completions`,
      headers: {
        Authorization: `Bearer ${requireEnv("ZHIPU_API_KEY")}`,
        "Content-Type": "application/json",
      },
      timeoutMs,
    };
  }

  if (provider === "azure") {
    const endpoint = requireEnv("AZURE_OPENAI_ENDPOINT").replace(/\/$/, "");
    const deployment = requireEnv("AZURE_OPENAI_DEPLOYMENT");
    const apiVersion = process.env.AZURE_OPENAI_API_VERSION ?? "2024-08-01-preview";
    const apiKey = requireEnv("AZURE_OPENAI_API_KEY");
    return {
      provider,
      model: process.env.LLM_MODEL ?? deployment,
      apiKey,
      url: `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`,
      headers: { "api-key": apiKey, "Content-Type": "application/json" },
      timeoutMs,
    };
  }

  const base = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const apiKey = requireEnv("OPENAI_API_KEY");
  return {
    provider: "openai_compat",
    model: process.env.LLM_MODEL ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    apiKey,
    url: `${base}/chat/completions`,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    timeoutMs,
  };
}

export async function chat(
  messages: ChatMessage[],
  opts?: { temperature?: number; maxTokens?: number; model?: string },
): Promise<string> {
  const cfg = loadConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    const body: Record<string, unknown> = {
      model: opts?.model ?? cfg.model,
      messages,
      temperature: opts?.temperature ?? 0,
    };
    if (opts?.maxTokens != null) body.max_tokens = opts.maxTokens;

    const resp = await fetch(cfg.url, {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const snippet = (await resp.text()).slice(0, 300);
      throw new Error(`LLM HTTP ${resp.status}: ${snippet}`);
    }
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (content == null) throw new Error("LLM 返回空 content");
    return content;
  } finally {
    clearTimeout(timer);
  }
}
