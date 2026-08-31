/**
 * 多代理协作系统 - 后端 API
 * - 开发：仅提供 API，监听 3001，由 Vite 代理 /api
 * - 生产：提供 API + 静态资源，监听 5173（或 PORT）
 */
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import axios from 'axios';
import readline from 'readline';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const PORT = isProd ? Number(process.env.PORT) || 5173 : Number(process.env.PORT) || 3001;
const DATA_DIR = join(__dirname, 'data');
const BENCHMARK_DATA_PATH = join(DATA_DIR, 'benchmark-tasks.custom.json');
const SESSIONS_DIR = join(DATA_DIR, 'sessions');
const EVALUATION_META_PATH = join(DATA_DIR, 'evaluation-meta.json');
const INTERVENTION_CONFIDENCE_THRESHOLD = Number(process.env.INTERVENTION_CONFIDENCE_THRESHOLD) || 0.45;

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function getAzureConfig() {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT;
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION || '2024-10-01-preview';

  if (apiKey && deployment) {
    const base = (endpoint || 'https://YOUR-RESOURCE.openai.azure.com/').replace(/\/?$/, '/');
    return {
      endpoint: base,
      apiKey,
      deployment: deployment.trim(),
      apiVersion: apiVersion.trim(),
    };
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\n=== Azure OpenAI 配置（可直接回车使用默认值）===\n');

  const ep =
    (await ask(rl, `Endpoint (默认: https://YOUR-RESOURCE.openai.azure.com/): `)).trim() ||
    'https://YOUR-RESOURCE.openai.azure.com/';
  const key = (await ask(rl, 'API Key: ')).trim();
  const dep = (await ask(rl, 'Deployment 名称 (默认: gpt-5.2-chat): ')).trim() || 'gpt-5.2-chat';
  const ver =
    (await ask(rl, 'API Version (默认: 2024-10-01-preview): ')).trim() ||
    '2024-10-01-preview';

  rl.close();

  if (!key) {
    console.error('未填写 API Key，请设置环境变量 AZURE_OPENAI_API_KEY 或重新运行并输入。');
    process.exit(1);
  }

  return {
    endpoint: ep.replace(/\/?$/, '/'),
    apiKey: key,
    deployment: dep,
    apiVersion: ver,
  };
}

function getErrorMessage(error) {
  const data = error.response?.data;
  if (!data) return error.message || 'Unknown error';
  if (typeof data === 'string') return data;
  const err = data.error;
  if (err && typeof err === 'object' && typeof err.message === 'string') return err.message;
  const msg = data.message || data.error;
  return typeof msg === 'string' ? msg : JSON.stringify(data);
}

function parseAgentsJson(content) {
  let raw = (content || '').trim();
  if (!raw) throw new Error('模型未返回内容');
  raw = raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  try {
    return JSON.parse(raw);
  } catch (_) {
    const match = raw.match(/\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    throw new Error('无法从返回内容中解析代理列表');
  }
}

function normalizeModelContent(content) {
  if (Array.isArray(content)) {
    return content
      .map((item) => (typeof item === 'string' ? item : item?.text || ''))
      .join('');
  }
  return typeof content === 'string' ? content : '';
}

function parseJsonPayload(content) {
  const raw = normalizeModelContent(content)
    .replace(/^```(?:json)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();
  if (!raw) throw new Error('模型未返回 JSON 内容');
  try {
    return JSON.parse(raw);
  } catch (_) {
    const objectMatch = raw.match(/\{[\s\S]*\}/);
    if (objectMatch) {
      return JSON.parse(objectMatch[0]);
    }
    const arrayMatch = raw.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      return JSON.parse(arrayMatch[0]);
    }
    throw new Error('无法解析模型 JSON 输出');
  }
}

function normalizeDecisionOption(raw) {
  return String(raw || '')
    .replace(/^[\-\d\.\)\s]+/, '')
    .replace(/^方案\s*[AaBb]\s*[:：-]?\s*/i, '')
    .trim();
}

function extractLocalDecisionOptions(text) {
  const source = String(text || '');
  const optionA = source.match(/方案A\s*[:：]\s*([^\n。；;]+)/i)?.[1];
  const optionB = source.match(/方案B\s*[:：]\s*([^\n。；;]+)/i)?.[1];
  if (optionA && optionB) {
    return [
      `优先：${normalizeDecisionOption(optionA)}`,
      `优先：${normalizeDecisionOption(optionB)}`,
      '先补充对比证据后再决策',
    ];
  }

  const candidateLines = source
    .split('\n')
    .map((line) => normalizeDecisionOption(line))
    .filter((line) => /(方案|选项|路径|方向)/.test(line))
    .slice(0, 2);
  if (candidateLines.length >= 2) {
    return [
      `优先：${candidateLines[0]}`,
      `优先：${candidateLines[1]}`,
      '先补充对比证据后再决策',
    ];
  }
  return [];
}

function isBenchmarkCategory(value) {
  return value === 'software-design' || value === 'creative-planning' || value === 'problem-solving';
}

function isRubricItem(value) {
  return (
    value &&
    typeof value === 'object' &&
    typeof value.dimension === 'string' &&
    typeof value.weight === 'number' &&
    value.scoringGuide &&
    typeof value.scoringGuide === 'object'
  );
}

function normalizeBenchmarkTask(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('task 必须是对象');
  const task = raw;
  const id = String(task.id || '').trim();
  const title = String(task.title || '').trim();
  const description = String(task.description || '').trim();
  if (!id) throw new Error('task.id 不能为空');
  if (!title) throw new Error('task.title 不能为空');
  if (!description) throw new Error('task.description 不能为空');
  if (!isBenchmarkCategory(task.category)) {
    throw new Error('task.category 非法');
  }

  const difficulty =
    task.difficulty === 'easy' || task.difficulty === 'hard' || task.difficulty === 'medium'
      ? task.difficulty
      : 'medium';

  const expectedDeliverables = Array.isArray(task.expectedDeliverables)
    ? task.expectedDeliverables.map((item) => String(item || '').trim()).filter(Boolean)
    : [];

  const recommendedAgents = Array.isArray(task.recommendedAgents)
    ? task.recommendedAgents
        .map((item) => ({
          name: String(item?.name || '').trim(),
          role: String(item?.role || '').trim(),
          preferences: String(item?.preferences || '').trim(),
        }))
        .filter((item) => item.name.length > 0)
    : [];

  const evaluationRubric = Array.isArray(task.evaluationRubric)
    ? task.evaluationRubric
        .filter((item) => isRubricItem(item))
        .map((item) => ({
          dimension: String(item.dimension || '').trim(),
          weight: Number(item.weight) || 0,
          description: String(item.description || '').trim(),
          scoringGuide: {
            1: String(item.scoringGuide?.[1] || ''),
            3: String(item.scoringGuide?.[3] || ''),
            5: String(item.scoringGuide?.[5] || ''),
          },
        }))
    : [];

  return {
    id,
    version: Math.max(1, Number(task.version) || 1),
    category: task.category,
    title,
    description,
    expectedDeliverables,
    evaluationRubric,
    difficulty,
    recommendedAgents,
    maxRounds: Math.max(1, Number(task.maxRounds) || 20),
  };
}

async function readCustomBenchmarkTasks() {
  try {
    const raw = await readFile(BENCHMARK_DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.tasks)) return [];
    return parsed.tasks.map((item) => normalizeBenchmarkTask(item));
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

async function writeCustomBenchmarkTasks(tasks) {
  await mkdir(DATA_DIR, { recursive: true });
  const payload = {
    schemaVersion: 1,
    updatedAt: Date.now(),
    tasks,
  };
  await writeFile(BENCHMARK_DATA_PATH, JSON.stringify(payload, null, 2), 'utf8');
}

async function main() {
  const config = await getAzureConfig();
  const apiUrl = `${config.endpoint}openai/deployments/${config.deployment}/chat/completions?api-version=${config.apiVersion}`;

  const app = express();
  app.use(cors());
  app.use(express.json());

  const apiRouter = express.Router();

  apiRouter.get('/health', (req, res) =>
    res.json({ ok: true, interventionConfidenceThreshold: INTERVENTION_CONFIDENCE_THRESHOLD })
  );

  async function ensureSessionsDir() {
    await mkdir(SESSIONS_DIR, { recursive: true });
  }

  async function readAllSessionLogs() {
    await ensureSessionsDir();
    const { readdir } = await import('fs/promises');
    const files = (await readdir(SESSIONS_DIR)).filter((f) => f.endsWith('.json'));
    const sessions = [];
    for (const file of files) {
      try {
        const raw = await readFile(join(SESSIONS_DIR, file), 'utf8');
        sessions.push(JSON.parse(raw));
      } catch (err) {
        console.warn(`跳过损坏的 session 文件 ${file}:`, err.message);
      }
    }
    return sessions;
  }

  apiRouter.get('/sessions', async (req, res) => {
    try {
      const sessions = await readAllSessionLogs();
      res.json({ sessions });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: '读取 sessions 失败', detail: message });
    }
  });

  apiRouter.get('/sessions/:sessionId', async (req, res) => {
    try {
      const sessionId = String(req.params.sessionId || '').trim();
      const path = join(SESSIONS_DIR, `${sessionId}.json`);
      const raw = await readFile(path, 'utf8');
      res.json(JSON.parse(raw));
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        res.status(404).json({ error: 'session 不存在' });
        return;
      }
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: '读取 session 失败', detail: message });
    }
  });

  apiRouter.post('/sessions', async (req, res) => {
    try {
      const log = req.body;
      const sessionId = String(log?.sessionId || '').trim();
      if (!sessionId) {
        res.status(400).json({ error: 'sessionId 不能为空' });
        return;
      }
      await ensureSessionsDir();
      const path = join(SESSIONS_DIR, `${sessionId}.json`);
      await writeFile(path, JSON.stringify(log, null, 2), 'utf8');
      res.json({ ok: true, sessionId, path: `data/sessions/${sessionId}.json` });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: '保存 session 失败', detail: message });
    }
  });

  apiRouter.get('/evaluation', async (req, res) => {
    try {
      const raw = await readFile(EVALUATION_META_PATH, 'utf8').catch((err) => {
        if (err && err.code === 'ENOENT') return '{}';
        throw err;
      });
      const meta = JSON.parse(raw || '{}');
      res.json({
        experimentConfig: meta.experimentConfig ?? null,
        sessionLogs: [],
        userScores: Array.isArray(meta.userScores) ? meta.userScores : [],
        autoMetrics: meta.autoMetrics ?? null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: '读取 evaluation 元数据失败', detail: message });
    }
  });

  apiRouter.put('/evaluation', async (req, res) => {
    try {
      await mkdir(DATA_DIR, { recursive: true });
      const body = req.body || {};
      const payload = {
        experimentConfig: body.experimentConfig ?? null,
        userScores: Array.isArray(body.userScores) ? body.userScores : [],
        autoMetrics: body.autoMetrics ?? null,
        updatedAt: Date.now(),
      };
      await writeFile(EVALUATION_META_PATH, JSON.stringify(payload, null, 2), 'utf8');
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: '保存 evaluation 元数据失败', detail: message });
    }
  });

  apiRouter.get('/benchmarks', async (req, res) => {
    try {
      const tasks = await readCustomBenchmarkTasks();
      res.json({
        tasks,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('benchmarks 读取失败:', error);
      res.status(500).json({ error: '读取 benchmark 任务失败', detail: message });
    }
  });

  apiRouter.put('/benchmarks/:id', async (req, res) => {
    try {
      const routeId = String(req.params.id || '').trim();
      const inputTask = req.body?.task || {};
      const normalized = normalizeBenchmarkTask({ ...inputTask, id: routeId || inputTask.id });

      const tasks = await readCustomBenchmarkTasks();
      const idx = tasks.findIndex((item) => item.id === normalized.id);
      if (idx >= 0) {
        tasks[idx] = {
          ...normalized,
          version: Math.max(1, Number(tasks[idx].version) || 1) + 1,
        };
      } else {
        tasks.push(normalized);
      }
      await writeCustomBenchmarkTasks(tasks);
      const savedTask = idx >= 0 ? tasks[idx] : normalized;
      res.json({ ok: true, task: savedTask });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('benchmarks 写入失败:', error);
      res.status(400).json({ error: '保存 benchmark 任务失败', detail: message });
    }
  });

  apiRouter.delete('/benchmarks/:id', async (req, res) => {
    try {
      const taskId = String(req.params.id || '').trim();
      if (!taskId) {
        return res.status(400).json({ error: 'taskId 不能为空' });
      }
      const tasks = await readCustomBenchmarkTasks();
      const next = tasks.filter((item) => item.id !== taskId);
      await writeCustomBenchmarkTasks(next);
      res.json({ ok: true, removedTaskId: taskId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('benchmarks 删除失败:', error);
      res.status(500).json({ error: '删除 benchmark 任务失败', detail: message });
    }
  });

  apiRouter.post('/recommend-agents', async (req, res) => {
    const { task } = req.body || {};
    if (!task || typeof task !== 'string') {
      return res.status(400).json({ error: '请提供任务描述', detail: 'body.task is required' });
    }
    try {
      const response = await axios.post(
        apiUrl,
        {
          messages: [
            {
              role: 'system',
              content: `你是一个专业的AI助手，负责为一个任务推荐合适的代理（Agent）角色。
请输出一个JSON数组，数组中的每个对象代表一个推荐的代理。
每个对象必须包含以下字段：
- name: 代理的名称（例如：Alice, Bob, 架构师等）
- role: 代理的角色/职位（例如：前端开发，数据分析师，项目经理等）
- preferences: 代理的工作偏好或专长描述（例如：擅长UI设计，专注于后端逻辑等）

只输出合法的JSON数组，不要包含任何其他文字或Markdown标记（如 \`\`\`json ）。`,
            },
            { role: 'user', content: `任务描述: ${task}` },
          ],
          temperature: 1,
        },
        {
          headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
          timeout: 60000,
        }
      );

      const content = response.data?.choices?.[0]?.message?.content;
      if (content == null) {
        return res
          .status(500)
          .json({ error: '推荐代理失败', detail: '模型返回格式异常，无 content' });
      }
      const agents = parseAgentsJson(content);
      if (!Array.isArray(agents) || agents.length === 0) {
        return res.status(500).json({ error: '推荐代理失败', detail: '返回的不是非空数组' });
      }
      res.json(agents);
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('recommend-agents 错误:', error.response?.data || error.message);
      res.status(500).json({ error: '推荐代理失败', detail: message });
    }
  });

  apiRouter.post('/summarize-progress', async (req, res) => {
    const { messages = [], mainTask = '', taskTitle = '' } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const compactHistory = safeMessages
      .slice(-20)
      .map((msg) => {
        const role = msg?.role || 'assistant';
        const content = typeof msg?.content === 'string' ? msg.content : '';
        return `${role}: ${content}`;
      })
      .join('\n');

    try {
      const response = await axios.post(
        apiUrl,
        {
          messages: [
            {
              role: 'system',
              content: `你是一个项目协作总结助手。请基于对话历史，输出严格 JSON：
{
  "summary": "100字内阶段总结",
  "currentProgress": "当前进展",
  "openQuestions": ["待确认问题1", "待确认问题2"],
  "recommendedAction": "建议下一步"
}
不要输出任何 JSON 之外的内容。`,
            },
            {
              role: 'user',
              content: `主任务：${mainTask || '未提供'}\n任务标题：${taskTitle || '未提供'}\n对话历史：\n${compactHistory}`,
            },
          ],
          temperature: 1,
        },
        {
          headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
          timeout: 60000,
        }
      );

      const payload = parseJsonPayload(response.data?.choices?.[0]?.message?.content);
      res.json({
        summary: payload.summary || '阶段协作进行中。',
        currentProgress: payload.currentProgress || '代理正在持续推进任务。',
        openQuestions: Array.isArray(payload.openQuestions) ? payload.openQuestions.slice(0, 4) : [],
        recommendedAction: payload.recommendedAction || '继续当前节奏推进。',
      });
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('summarize-progress 错误:', error.response?.data || error.message);
      res.status(500).json({
        error: '生成阶段总结失败',
        detail: message,
      });
    }
  });

  apiRouter.post('/detect-decision-point', async (req, res) => {
    const { messages = [], latestReply = '', mainTask = '' } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const history = safeMessages
      .slice(-14)
      .map((msg) => {
        const role = msg?.role || 'assistant';
        const content = typeof msg?.content === 'string' ? msg.content : '';
        return `${role}: ${content}`;
      })
      .join('\n');

    const localKeywordPattern =
      /(权衡|trade-?off|二选一|方案A|方案B|架构选择|关键决策|确认需求|方向冲突|高风险)/i;
    const localHit = localKeywordPattern.test(`${latestReply}\n${history}`);

    try {
      const response = await axios.post(
        apiUrl,
        {
          messages: [
            {
              role: 'system',
              content: `你是“用户介入时机判断器”。请判断当前是否应该邀请用户介入。
只输出严格 JSON：
{
  "shouldIntervene": true/false,
  "reason": "触发原因",
  "prompt": "给用户的问题",
  "options": ["选项1", "选项2", "选项3"],
  "confidence": 0-1
}
要求：如果 shouldIntervene=true，options 前两个必须是“具体可比较”的方案描述，不能只写“方案A/方案B”。
判定标准：出现关键方向选择、信息缺口、风险承受偏好、需求不明确等情况。`,
            },
            {
              role: 'user',
              content: `主任务：${mainTask || '未提供'}\n最新回复：${latestReply || '无'}\n最近上下文：\n${history}`,
            },
          ],
          temperature: 1,
        },
        {
          headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
          timeout: 60000,
        }
      );
      const payload = parseJsonPayload(response.data?.choices?.[0]?.message?.content);
      const modelDecision = Boolean(payload.shouldIntervene);
      const confidence = Number(payload.confidence);
      const mergedDecision =
        localHit ||
        (modelDecision && !Number.isNaN(confidence)
          ? confidence >= INTERVENTION_CONFIDENCE_THRESHOLD
          : modelDecision);
      const rawModelOptions = Array.isArray(payload.options) ? payload.options : [];
      const normalizedModelOptions = rawModelOptions
        .map((item) => normalizeDecisionOption(item))
        .filter(Boolean);
      const localOptions = extractLocalDecisionOptions(`${latestReply}\n${history}`);
      const fallbackOptions =
        localOptions.length >= 2
          ? localOptions
          : ['优先更快交付的稳妥方案', '优先长期扩展的进取方案', '先补充对比证据后再决策'];
      const options =
        normalizedModelOptions.length >= 2
          ? [...normalizedModelOptions.slice(0, 2), normalizedModelOptions[2] || '先补充对比证据后再决策']
          : fallbackOptions;

      res.json({
        shouldIntervene: mergedDecision,
        reason:
          payload.reason ||
          (localHit ? '检测到方案取舍或关键决策信号。' : '当前对话未发现明显关键决策点。'),
        prompt:
          payload.prompt ||
          (mergedDecision
            ? '请确认你的偏好或决策标准，以便团队继续推进。'
            : '当前无需额外用户介入。'),
        options,
        confidence: Number.isNaN(confidence) ? (localHit ? 0.6 : 0.3) : confidence,
      });
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('detect-decision-point 错误:', error.response?.data || error.message);
      res.status(500).json({
        error: '决策点检测失败',
        detail: message,
        shouldIntervene: localHit,
        reason: localHit ? '本地关键词检测命中关键决策信号。' : '未检测到明显决策点。',
        prompt: localHit ? '请确认优先方案后继续。' : '继续自动协作。',
        options: extractLocalDecisionOptions(`${latestReply}\n${history}`),
        confidence: localHit ? 0.55 : 0.2,
      });
    }
  });

  apiRouter.post('/generate-user-prompt', async (req, res) => {
    const { messages = [], latestReply = '', mainTask = '' } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const history = safeMessages
      .slice(-10)
      .map((msg) => {
        const role = msg?.role || 'assistant';
        const content = typeof msg?.content === 'string' ? msg.content : '';
        return `${role}: ${content}`;
      })
      .join('\n');

    try {
      const response = await axios.post(
        apiUrl,
        {
          messages: [
            {
              role: 'system',
              content: `你是协作副驾提示器。请输出严格 JSON：
{
  "title": "提示标题",
  "prompt": "简短引导问题",
  "options": ["选项1", "选项2", "选项3"],
  "timeoutSeconds": 15
}
要求：选项短小、可执行、互斥度适中。`,
            },
            {
              role: 'user',
              content: `主任务：${mainTask || '未提供'}\n最新代理回复：${latestReply || '无'}\n近期上下文：\n${history}`,
            },
          ],
          temperature: 1,
        },
        {
          headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
          timeout: 60000,
        }
      );
      const payload = parseJsonPayload(response.data?.choices?.[0]?.message?.content);
      const options = Array.isArray(payload.options) ? payload.options.slice(0, 3) : [];
      res.json({
        title: payload.title || '副驾建议',
        prompt: payload.prompt || '请选择你希望系统下一步采用的协作策略。',
        options:
          options.length > 0 ? options : ['继续当前节奏', '先总结再推进', '强化风险控制'],
        timeoutSeconds: Math.max(5, Math.min(60, Number(payload.timeoutSeconds) || 15)),
      });
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('generate-user-prompt 错误:', error.response?.data || error.message);
      res.status(500).json({
        error: '生成用户提示失败',
        detail: message,
      });
    }
  });

  apiRouter.post('/evaluate-session', async (req, res) => {
    const { messages = [], rubric = [], expectedDeliverables = [], mainTask = '' } = req.body || {};
    const safeMessages = Array.isArray(messages) ? messages : [];
    const safeRubric = Array.isArray(rubric) ? rubric : [];
    const safeDeliverables = Array.isArray(expectedDeliverables) ? expectedDeliverables : [];

    const transcript = safeMessages
      .slice(-40)
      .map((msg) => {
        const role = msg?.role || 'assistant';
        const content = typeof msg?.content === 'string' ? msg.content : '';
        return `${role}: ${content}`;
      })
      .join('\n');

    try {
      const response = await axios.post(
        apiUrl,
        {
          messages: [
            {
              role: 'system',
              content: `你是多代理协作评测器。请对会话质量评分，输出严格 JSON：
{
  "completeness": 1-5,
  "correctness": 1-5,
  "coherence": 1-5,
  "actionability": 1-5,
  "creativity": 1-5,
  "strengths": ["优点1", "优点2"],
  "weaknesses": ["不足1", "不足2"],
  "rationale": "100字内评分理由"
}
评分要依据任务目标、预期交付物与评估 rubric。`,
            },
            {
              role: 'user',
              content: `主任务：${mainTask || '未提供'}
预期交付物：${JSON.stringify(safeDeliverables, null, 2)}
评分 rubric：${JSON.stringify(safeRubric, null, 2)}
对话记录：
${transcript}`,
            },
          ],
          temperature: 1,
        },
        {
          headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
          timeout: 60000,
        }
      );
      const payload = parseJsonPayload(response.data?.choices?.[0]?.message?.content);
      const normalize = (value) => Math.max(1, Math.min(5, Math.round(Number(value) || 3)));
      res.json({
        completeness: normalize(payload.completeness),
        correctness: normalize(payload.correctness),
        coherence: normalize(payload.coherence),
        actionability: normalize(payload.actionability),
        creativity: normalize(payload.creativity),
        strengths: Array.isArray(payload.strengths) ? payload.strengths.slice(0, 4) : [],
        weaknesses: Array.isArray(payload.weaknesses) ? payload.weaknesses.slice(0, 4) : [],
        rationale: payload.rationale || '已根据会话内容与 rubric 自动评分。',
      });
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('evaluate-session 错误:', error.response?.data || error.message);
      res.status(500).json({
        error: '自动评估失败',
        detail: message,
      });
    }
  });

  apiRouter.post('/chat', async (req, res) => {
    const {
      messages,
      agentRole,
      agentName,
      agentStyle = {},
      agentPaletteSpec = {},
      mainTask = '',
      teamAgents = [],
      mode = 'direct',
      enableInvite = false,
      allowUserMention = true,
    } = req.body || {};

    const safeMessages = Array.isArray(messages) ? messages : [];
    const safeTeamAgents = Array.isArray(teamAgents) ? teamAgents : [];

    const normalizeSlider = (value, fallback = 50) => {
      const num = Number(value);
      if (Number.isNaN(num)) return fallback;
      return Math.max(0, Math.min(100, Math.round(num)));
    };
    const style = {
      formality: normalizeSlider(agentStyle?.formality, 50),
      sentiment: normalizeSlider(agentStyle?.sentiment, 50),
      complexity: normalizeSlider(agentStyle?.complexity, 50),
    };
    const cleanLabel = (value, fallback) => {
      if (typeof value !== 'string') return fallback;
      const trimmed = value.trim().replace(/[\n\r\t]/g, ' ');
      return trimmed || fallback;
    };
    const paletteSpec = {
      formality: {
        left: cleanLabel(agentPaletteSpec?.formality?.left, '发散思考'),
        right: cleanLabel(agentPaletteSpec?.formality?.right, '结构表达'),
      },
      sentiment: {
        left: cleanLabel(agentPaletteSpec?.sentiment?.left, '审慎判断'),
        right: cleanLabel(agentPaletteSpec?.sentiment?.right, '积极推进'),
      },
      complexity: {
        left: cleanLabel(agentPaletteSpec?.complexity?.left, '深入分析'),
        right: cleanLabel(agentPaletteSpec?.complexity?.right, '简洁沟通'),
      },
    };

    const styleDirection = (value, left, right) => {
      if (value <= 33) return left;
      if (value >= 67) return right;
      return `平衡（${left}/${right}）`;
    };

    const teammateSummary = safeTeamAgents
      .map((item) => {
        if (typeof item === 'string') return item;
        const name = item?.name || '未知代理';
        const role = item?.role || '未定义角色';
        return `${name}(${role})`;
      })
      .join('、');

    const autonomousRule =
      mode === 'autonomous'
        ? `你正处于多代理自动协作模式。请遵守：
1) 每次回复 2-5 句，直接推进任务，给出“当前产出”或“下一步”。
2) 至少 @ 一个队友协作（如 @架构师、@前端工程师）${allowUserMention ? '，必要时也可 @用户 进行确认。' : '。'} 
3) 若需要新角色加入，请在最后单独一行输出：
[INVITE] 名称|角色|偏好
若不需要新增角色，不要输出 INVITE 行。`
        : `你正处于点对点问答模式，请直接回答用户问题并给出可执行建议。`;

    const styleRule = `你的沟通调色盘（基于当前角色定位，仅风格偏好，无好坏）：
- 维度A ${style.formality}/100（${paletteSpec.formality.left} ↔ ${paletteSpec.formality.right}），当前倾向：${styleDirection(style.formality, paletteSpec.formality.left, paletteSpec.formality.right)}
- 维度B ${style.sentiment}/100（${paletteSpec.sentiment.left} ↔ ${paletteSpec.sentiment.right}），当前倾向：${styleDirection(style.sentiment, paletteSpec.sentiment.left, paletteSpec.sentiment.right)}
- 维度C ${style.complexity}/100（${paletteSpec.complexity.left} ↔ ${paletteSpec.complexity.right}），当前倾向：${styleDirection(style.complexity, paletteSpec.complexity.left, paletteSpec.complexity.right)}
请按以上风格输出，不要解释分值本身。`;

    const systemPrompt = `你是一个名为 ${agentName || '未命名代理'} 的AI代理，你的角色是 ${agentRole || '协作成员'}。
主任务：${mainTask || '（未提供）'}
当前团队：${teammateSummary || '（暂无）'}
请始终使用中文，语气专业、简洁、可执行。
${styleRule}
${autonomousRule}`;

    try {
      const response = await axios.post(
        apiUrl,
        {
          messages: [{ role: 'system', content: systemPrompt }, ...safeMessages],
          temperature: 1,
        },
        {
          headers: { 'api-key': config.apiKey, 'Content-Type': 'application/json' },
          timeout: 60000,
        }
      );
      let content = response.data?.choices?.[0]?.message?.content;
      if (Array.isArray(content)) {
        content = content
          .map((item) => (typeof item === 'string' ? item : item?.text || ''))
          .join('');
      }
      if (typeof content !== 'string') {
        content = '';
      }

      // 非自动模式时，去掉模型可能误输出的 INVITE 行
      if (!enableInvite) {
        content = content
          .split('\n')
          .filter((line) => !line.trim().startsWith('[INVITE]'))
          .join('\n')
          .trim();
      }

      res.json({ reply: content });
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('chat 错误:', error.response?.data || error.message);
      res.status(500).json({ error: '代理回复失败', detail: message });
    }
  });

  app.use('/api', apiRouter);

  if (isProd) {
    app.use(express.static(join(__dirname, 'dist')));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(join(__dirname, 'dist', 'index.html'));
    });
  }

  const server = app.listen(PORT, () => {
    if (isProd) {
      console.log(`\n多代理协作系统已启动: http://localhost:${PORT}`);
    } else {
      console.log(`\nAPI 已启动: http://localhost:${PORT}（前端由 Vite 在 5173 提供，/api 已代理到此处）`);
    }
    console.log(`Azure: ${config.endpoint} deploy=${config.deployment}\n`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `\n端口 ${PORT} 已被占用。请关闭占用该端口的进程后再运行。`
      );
    }
    throw err;
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
