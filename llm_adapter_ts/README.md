# TypeScript LLM adapter 示意

与 `../llm_adapter/` 共用同一环境变量约定。复制到 TS 仓库后按需改写：

- CaE：替换 `src/lib/llm.ts`（约 39 行），并确保 `temperature` 写入 request body
- llm-git-graph：替换 `server.js` 的 `callAzureOpenAI`
- AgentCompany：让多个端点共用同一 `apiUrl` / client

本目录不进 Python 包构建；仅作移植对照。
