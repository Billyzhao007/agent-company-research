require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());
app.use(express.json());

const endpoint = (process.env.AZURE_OPENAI_ENDPOINT || 'https://YOUR-RESOURCE.openai.azure.com/').replace(/\/?$/, '/');
const apiKey = process.env.AZURE_OPENAI_API_KEY || '';
const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-5.2-chat';
const apiVersion = process.env.AZURE_OPENAI_API_VERSION || '2024-10-01-preview';

const apiUrl = `${endpoint}openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`;

// 健康检查：浏览器访问 http://localhost:3001 会看到此说明
app.get('/', (req, res) => {
  res.json({
    message: '多代理协作系统后端已运行',
    api: {
      'POST /api/recommend-agents': '根据任务描述推荐代理（body: { task: string }）',
      'POST /api/chat': '代理对话（body: { messages, agentRole, agentName }）',
      'GET /api/health': '健康检查'
    }
  });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

// 从 Azure 错误或响应中提取可读错误信息，便于前端展示
function getErrorMessage(error) {
  const data = error.response?.data;
  if (!data) return error.message || 'Unknown error';
  if (typeof data === 'string') return data;
  const err = data.error;
  if (err && typeof err === 'object' && typeof err.message === 'string')
    return err.message;
  const msg = data.message || data.error;
  return typeof msg === 'string' ? msg : JSON.stringify(data);
}

// 从模型返回的文本中解析 JSON 数组
function parseAgentsJson(content) {
  let raw = (content || '').trim();
  if (!raw) throw new Error('模型未返回内容');
  // 去掉 markdown 代码块
  raw = raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  // 尝试直接解析
  try {
    return JSON.parse(raw);
  } catch (_) {
    const match = raw.match(/\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    throw new Error('无法从返回内容中解析代理列表');
  }
}

app.post('/api/recommend-agents', async (req, res) => {
  const { task } = req.body || {};
  if (!task || typeof task !== 'string') {
    return res.status(400).json({ error: '请提供任务描述', detail: 'body.task is required' });
  }
  try {
    const response = await axios.post(apiUrl, {
      messages: [
        {
          role: 'system',
          content: `你是一个专业的AI助手，负责为一个任务推荐合适的代理（Agent）角色。
请输出一个JSON数组，数组中的每个对象代表一个推荐的代理。
每个对象必须包含以下字段：
- name: 代理的名称（例如：Alice, Bob, 架构师等）
- role: 代理的角色/职位（例如：前端开发，数据分析师，项目经理等）
- preferences: 代理的工作偏好或专长描述（例如：擅长UI设计，专注于后端逻辑等）

只输出合法的JSON数组，不要包含任何其他文字或Markdown标记（如 \`\`\`json ）。`
        },
        { role: 'user', content: `任务描述: ${task}` }
      ],
      temperature: 1
    }, {
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      timeout: 60000
    });

    const choice = response.data?.choices?.[0];
    const content = choice?.message?.content;
    if (content == null) {
      console.error('Unexpected Azure response:', JSON.stringify(response.data));
      return res.status(500).json({
        error: '推荐代理失败',
        detail: '模型返回格式异常，无 content'
      });
    }

    const agents = parseAgentsJson(content);
    if (!Array.isArray(agents) || agents.length === 0) {
      return res.status(500).json({
        error: '推荐代理失败',
        detail: '返回的不是非空数组'
      });
    }
    res.json(agents);
  } catch (error) {
    const message = getErrorMessage(error);
    const full = error.response?.data ? JSON.stringify(error.response.data) : error.message;
    console.error('recommend-agents 错误:', full);
    res.status(500).json({
      error: '推荐代理失败',
      detail: message
    });
  }
});

app.post('/api/chat', async (req, res) => {
  const { messages, agentRole, agentName } = req.body;
  // messages: array of { role: 'user'|'assistant', content: string }
  
  try {
    const response = await axios.post(apiUrl, {
      messages: [
        { 
          role: 'system', 
          content: `你是一个名为 ${agentName} 的AI代理，你的角色是 ${agentRole}。
请以这个身份参与群聊，回答专业、简洁，并且始终使用中文。如果需要其他代理协助，你可以提到他们。` 
        },
        ...messages
      ],
      temperature: 1
    }, {
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' }
    });

    res.json({ reply: response.data.choices[0].message.content });
  } catch (error) {
    console.error('Error in chat:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to get chat response' });
  }
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
  console.log(`Azure OpenAI: ${endpoint} deploy=${deployment} api-version=${apiVersion}`);
});
