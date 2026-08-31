import type { BenchmarkCategory, RubricItem } from '../store';

const softwareDesignRubric: RubricItem[] = [
  {
    dimension: '完整性',
    weight: 0.25,
    description: '是否覆盖了任务要求中的核心模块和关键场景。',
    scoringGuide: {
      1: '仅覆盖少量模块，关键环节缺失明显。',
      3: '覆盖主要模块，但边界场景或细节不充分。',
      5: '覆盖全面，模块边界与关键场景清晰完整。',
    },
  },
  {
    dimension: '正确性',
    weight: 0.25,
    description: '技术方案、结构设计与逻辑是否正确。',
    scoringGuide: {
      1: '存在明显技术错误或逻辑冲突。',
      3: '总体正确，但有局部不严谨或争议点。',
      5: '技术与逻辑准确，关键设计选择合理。',
    },
  },
  {
    dimension: '可执行性',
    weight: 0.3,
    description: '方案是否可落地，是否包含可执行步骤。',
    scoringGuide: {
      1: '描述空泛，难以直接执行。',
      3: '可部分执行，但步骤和优先级不明确。',
      5: '可直接执行，步骤清晰且优先级合理。',
    },
  },
  {
    dimension: '协同一致性',
    weight: 0.2,
    description: '多代理产出是否前后一致、互相支撑。',
    scoringGuide: {
      1: '输出冲突明显，协同弱。',
      3: '整体一致，偶有冲突或重复。',
      5: '高一致性，分工明确且互补。',
    },
  },
];

const creativePlanningRubric: RubricItem[] = [
  {
    dimension: '完整性',
    weight: 0.2,
    description: '是否覆盖策略目标、用户、执行路径与指标。',
    scoringGuide: {
      1: '仅有零散想法，缺少结构。',
      3: '结构基本完整，但部分要素薄弱。',
      5: '结构完整，目标-路径-指标闭环清晰。',
    },
  },
  {
    dimension: '可行性',
    weight: 0.25,
    description: '方案在资源、时间与现实约束下是否可行。',
    scoringGuide: {
      1: '脱离现实约束，难以实施。',
      3: '可行但风险评估不足。',
      5: '可行性强，风险与约束应对充分。',
    },
  },
  {
    dimension: '创新性',
    weight: 0.3,
    description: '方案是否具备新意和差异化价值。',
    scoringGuide: {
      1: '同质化严重，几乎无新意。',
      3: '有一定创新点，但差异化有限。',
      5: '创新性突出，差异化价值明确。',
    },
  },
  {
    dimension: '可执行性',
    weight: 0.25,
    description: '是否给出明确执行步骤与验证方式。',
    scoringGuide: {
      1: '缺少落地步骤。',
      3: '有步骤但不够细化。',
      5: '步骤、节奏、验证指标完整清晰。',
    },
  },
];

const problemSolvingRubric: RubricItem[] = [
  {
    dimension: '问题定位',
    weight: 0.25,
    description: '是否准确识别核心问题与成因。',
    scoringGuide: {
      1: '问题识别偏差明显。',
      3: '识别大体正确，但根因分析浅。',
      5: '问题定位精准，根因分析扎实。',
    },
  },
  {
    dimension: '分析深度',
    weight: 0.25,
    description: '是否体现系统性分析与证据链。',
    scoringGuide: {
      1: '分析浅层，缺少证据支撑。',
      3: '有分析但层次有限。',
      5: '分析系统深入，证据与推理充分。',
    },
  },
  {
    dimension: '方案质量',
    weight: 0.3,
    description: '方案是否有效、可落地、覆盖关键 trade-off。',
    scoringGuide: {
      1: '方案无效或难落地。',
      3: '方案可行但考虑不全面。',
      5: '方案高质量，trade-off 处理清晰。',
    },
  },
  {
    dimension: '协同一致性',
    weight: 0.2,
    description: '多角色输出是否形成一致决策。',
    scoringGuide: {
      1: '观点冲突且无法收敛。',
      3: '可收敛但一致性一般。',
      5: '协同良好，结论一致且互补。',
    },
  },
];

export const rubricByCategory: Record<BenchmarkCategory, RubricItem[]> = {
  'software-design': softwareDesignRubric,
  'creative-planning': creativePlanningRubric,
  'problem-solving': problemSolvingRubric,
};

export function getRubricForCategory(category: BenchmarkCategory): RubricItem[] {
  return rubricByCategory[category].map((item) => ({ ...item, scoringGuide: { ...item.scoringGuide } }));
}
