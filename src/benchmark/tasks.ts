import type { BenchmarkTask } from '../store';
import { getRubricForCategory } from './rubrics';

export const BENCHMARK_TASKS: BenchmarkTask[] = [
  {
    id: 'A1-online-bookstore-api',
    version: 1,
    category: 'software-design',
    title: '在线书店 REST API 设计',
    description:
      '设计一个在线书店系统的 REST API，覆盖用户、书籍、订单、评论四大模块，明确认证方式、资源模型、关键接口和错误处理策略。',
    expectedDeliverables: [
      '核心资源模型与字段定义',
      '关键 API 列表（含请求/响应示例）',
      '鉴权与权限控制策略',
      '错误码规范与可观测性建议',
    ],
    evaluationRubric: getRubricForCategory('software-design'),
    difficulty: 'medium',
    recommendedAgents: [
      { name: 'Mia', role: '产品经理', preferences: '关注业务场景与用户流程完整性' },
      { name: 'Leo', role: '后端工程师', preferences: '偏好接口一致性与可扩展架构' },
      { name: 'Iris', role: '测试工程师', preferences: '重视异常路径和边界校验' },
      { name: 'Noah', role: '架构师', preferences: '关注安全、可维护性与演进路径' },
    ],
    maxRounds: 24,
  },
  {
    id: 'A2-realtime-chat-schema',
    version: 1,
    category: 'software-design',
    title: '实时聊天数据库 Schema 设计',
    description:
      '为实时聊天应用设计数据库 schema，覆盖用户、会话、消息、已读回执、消息检索与审计场景，并给出扩展策略。',
    expectedDeliverables: [
      '表结构与关键索引设计',
      '高频查询场景与索引映射',
      '一致性与并发处理策略',
      '归档与审计数据策略',
    ],
    evaluationRubric: getRubricForCategory('software-design'),
    difficulty: 'medium',
    recommendedAgents: [
      { name: 'Nina', role: '数据工程师', preferences: '偏好规范建模与索引优化' },
      { name: 'Ethan', role: '后端工程师', preferences: '关注高并发读写与一致性' },
      { name: 'Sophie', role: '测试工程师', preferences: '关注数据正确性与迁移安全' },
    ],
    maxRounds: 22,
  },
  {
    id: 'A3-ecommerce-microservice',
    version: 1,
    category: 'software-design',
    title: '电商平台微服务架构设计',
    description:
      '为电商平台设计微服务架构，覆盖商品、库存、订单、支付、营销与通知模块，并定义服务边界与通信模式。',
    expectedDeliverables: [
      '服务拆分与职责边界',
      '同步/异步通信策略',
      '故障隔离与降级策略',
      '部署演进与观测方案',
    ],
    evaluationRubric: getRubricForCategory('software-design'),
    difficulty: 'hard',
    recommendedAgents: [
      { name: 'Ava', role: '架构师', preferences: '擅长系统拆分与弹性设计' },
      { name: 'Ryan', role: '后端工程师', preferences: '关注工程落地与服务治理' },
      { name: 'Mason', role: '运维工程师', preferences: '关注稳定性、可观测与交付效率' },
      { name: 'Luna', role: '产品经理', preferences: '关注业务优先级与迭代节奏' },
    ],
    maxRounds: 28,
  },
  {
    id: 'A4-permission-system-design',
    version: 1,
    category: 'software-design',
    title: '文件权限管理系统设计',
    description:
      '设计企业文件权限管理系统，支持多角色、多组织层级、继承权限和审计追踪，要求可扩展到大规模用户。',
    expectedDeliverables: [
      '权限模型（RBAC/ABAC）与约束说明',
      '权限计算流程与缓存策略',
      '关键 API 与审计链路设计',
      '常见风险与防护机制',
    ],
    evaluationRubric: getRubricForCategory('software-design'),
    difficulty: 'hard',
    recommendedAgents: [
      { name: 'Olivia', role: '安全工程师', preferences: '强调最小权限与审计可追溯' },
      { name: 'Daniel', role: '后端工程师', preferences: '关注权限计算性能和一致性' },
      { name: 'Grace', role: '架构师', preferences: '关注多租户扩展和演进' },
    ],
    maxRounds: 26,
  },
  {
    id: 'B1-fitness-app-prd',
    version: 1,
    category: 'creative-planning',
    title: '健身 App PRD 方案',
    description:
      '为一款健身 App 撰写 PRD，包含目标用户、核心功能、价值主张、关键流程、版本路线和衡量指标。',
    expectedDeliverables: [
      '目标用户与核心痛点定义',
      'MVP 功能列表与优先级',
      '关键用户旅程与体验原则',
      '上线指标与实验计划',
    ],
    evaluationRubric: getRubricForCategory('creative-planning'),
    difficulty: 'medium',
    recommendedAgents: [
      { name: 'Emma', role: '产品经理', preferences: '关注用户价值和需求优先级' },
      { name: 'Zoe', role: 'UX 设计师', preferences: '关注体验流程与易用性' },
      { name: 'Henry', role: '数据分析师', preferences: '关注指标闭环和实验设计' },
    ],
    maxRounds: 20,
  },
  {
    id: 'B2-saas-gtm',
    version: 1,
    category: 'creative-planning',
    title: 'SaaS 产品 Go-to-Market 策略',
    description:
      '为一款 B2B SaaS 产品制定 GTM 策略，包括目标细分市场、定价、渠道、内容打法和销售协同方案。',
    expectedDeliverables: [
      '目标细分市场与定位语',
      '定价与包装建议',
      '渠道组合与阶段目标',
      '销售/市场协同执行计划',
    ],
    evaluationRubric: getRubricForCategory('creative-planning'),
    difficulty: 'hard',
    recommendedAgents: [
      { name: 'Liam', role: '增长经理', preferences: '关注增长杠杆与投放效率' },
      { name: 'Chloe', role: '市场策略师', preferences: '擅长定位与品牌叙事' },
      { name: 'Jacob', role: '销售运营', preferences: '关注线索转化与销售流程' },
      { name: 'Mila', role: '产品经理', preferences: '关注产品价值表达' },
    ],
    maxRounds: 24,
  },
  {
    id: 'B3-growth-experiment-plan',
    version: 1,
    category: 'creative-planning',
    title: '用户增长实验方案设计',
    description:
      '为一个内容平台设计增长实验方案，要求包含实验假设、实验设计、分流策略、指标与风险控制。',
    expectedDeliverables: [
      '实验假设与优先级',
      '实验分层与样本策略',
      '指标体系与显著性标准',
      '回滚机制与风险预案',
    ],
    evaluationRubric: getRubricForCategory('creative-planning'),
    difficulty: 'medium',
    recommendedAgents: [
      { name: 'Ella', role: '增长分析师', preferences: '重视实验严谨性与可解释性' },
      { name: 'Owen', role: '产品经理', preferences: '重视业务影响与执行节奏' },
      { name: 'Harper', role: '数据科学家', preferences: '关注统计有效性与偏差控制' },
    ],
    maxRounds: 22,
  },
  {
    id: 'C1-high-concurrency-bottleneck',
    version: 1,
    category: 'problem-solving',
    title: '高并发系统性能瓶颈诊断',
    description:
      '诊断一个高并发订单系统延迟抖动问题，给出排查路径、根因假设与优化方案，说明验证和上线策略。',
    expectedDeliverables: [
      '诊断路径与观察指标',
      '根因假设与证据链',
      '优化方案与优先级',
      '验证与发布策略',
    ],
    evaluationRubric: getRubricForCategory('problem-solving'),
    difficulty: 'hard',
    recommendedAgents: [
      { name: 'Victor', role: '后端工程师', preferences: '擅长性能排障和链路分析' },
      { name: 'Isla', role: 'SRE', preferences: '重视稳定性和观测体系' },
      { name: 'Caleb', role: '架构师', preferences: '关注系统级瓶颈与演进' },
    ],
    maxRounds: 26,
  },
  {
    id: 'C2-ecommerce-churn-analysis',
    version: 1,
    category: 'problem-solving',
    title: '电商用户流失分析与挽留策略',
    description:
      '分析电商平台用户流失原因，提出可执行的分群挽留策略与实验验证框架，明确收益和风险。',
    expectedDeliverables: [
      '流失分群与主要驱动因子',
      '针对性挽留策略',
      '实验与指标验证方案',
      '收益预估与风险说明',
    ],
    evaluationRubric: getRubricForCategory('problem-solving'),
    difficulty: 'medium',
    recommendedAgents: [
      { name: 'Aria', role: '数据分析师', preferences: '擅长用户行为洞察' },
      { name: 'Jack', role: '增长经理', preferences: '重视策略可执行性与 ROI' },
      { name: 'Nora', role: '产品经理', preferences: '关注用户体验与长期留存' },
    ],
    maxRounds: 22,
  },
  {
    id: 'C3-tech-tradeoff-evaluation',
    version: 1,
    category: 'problem-solving',
    title: '技术方案 Trade-off 评估',
    description:
      '针对给定业务场景，评估两种技术方案的 trade-off（成本、性能、复杂度、风险），并输出推荐决策。',
    expectedDeliverables: [
      '评估维度与权重定义',
      '两方案对比矩阵',
      '关键风险与缓解措施',
      '结论与决策建议',
    ],
    evaluationRubric: getRubricForCategory('problem-solving'),
    difficulty: 'medium',
    recommendedAgents: [
      { name: 'Ian', role: '架构师', preferences: '擅长技术决策与长期演进' },
      { name: 'Ruby', role: '后端工程师', preferences: '关注实现复杂度与性能' },
      { name: 'Eli', role: '项目经理', preferences: '关注成本、节奏与风险管理' },
    ],
    maxRounds: 20,
  },
];

let runtimeBenchmarkTasks: BenchmarkTask[] = [];

function withDefaultVersion(task: BenchmarkTask): BenchmarkTask {
  return {
    ...task,
    version: Number(task.version) > 0 ? Number(task.version) : 1,
  };
}

export function setRuntimeBenchmarkTasks(tasks: BenchmarkTask[]) {
  runtimeBenchmarkTasks = Array.isArray(tasks) ? tasks.map((task) => withDefaultVersion({ ...task })) : [];
}

export function getAllBenchmarkTasks() {
  const merged = new Map<string, BenchmarkTask>();
  BENCHMARK_TASKS.forEach((task) => {
    merged.set(task.id, withDefaultVersion(task));
  });
  runtimeBenchmarkTasks.forEach((task) => {
    merged.set(task.id, withDefaultVersion(task));
  });
  return Array.from(merged.values());
}

export function getBenchmarkTaskById(taskId: string) {
  return getAllBenchmarkTasks().find((task) => task.id === taskId) || null;
}

export function getBenchmarkTasksByCategory() {
  const tasks = getAllBenchmarkTasks();
  return {
    softwareDesign: tasks.filter((task) => task.category === 'software-design'),
    creativePlanning: tasks.filter((task) => task.category === 'creative-planning'),
    problemSolving: tasks.filter((task) => task.category === 'problem-solving'),
  };
}
