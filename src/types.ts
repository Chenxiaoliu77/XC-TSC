// 核心类型定义 — docs/03数据模型与存储.md 第 1 节

/** 服务商预设（OpenAI 兼容协议） */
export interface ProviderPreset {
  id: string;
  name: string;
  baseURL: string;
  models: string[];
  docsUrl: string;
}

/** 用户模型配置（加密存储于 Vault） */
export interface ModelConfig {
  id: string;
  name: string;
  baseURL: string;
  apiKey: string;
  modelId: string;
  createdAt: number;
}

/** 迭代链节点 */
export interface Iteration {
  requirement: string;
  result: string;
  at: number;
}

/** 历史记录项 */
export interface HistoryItem {
  id: string;
  original: string;
  optimized: string;
  ruleId: string;
  modelId: string;
  iterations: Iteration[];
  createdAt: number;
}

/** 自定义/进化规则（F-11）：落库于 Vault，明文仅内存 */
export interface CustomRule {
  id: string;
  name: string;
  desc: string;
  group: string;
  systemPrompt: string;
  source: "manual" | "evolved";
  createdAt: number;
}

/** Vault 落库形态（加密前明文结构） */
export interface VaultData {
  version: 1;
  models: ModelConfig[];
  history: HistoryItem[];
  /** 无 AI 模型（内置演示）开关（可选字段：旧密文缺省视为 false，version 不升） */
  demoMode?: boolean;
  /** 自定义/进化规则（可选字段：旧密文缺省视为 []，version 不升） */
  customRules?: CustomRule[];
  /** 自动进化不可变证据（可选字段，缺省视为 []） */
  evolutionEvidence?: EvolutionEvidence[];
  /** 自动进化审计日志（可选字段，缺省视为 []） */
  evolutionAudit?: EvolutionAuditEntry[];
  /** 已发布的 canary 规则（按 ruleId 覆写内置/自定义，可选字段） */
  publishedRules?: CustomRule[];
}

/** Vault 密文信封 */
export interface VaultEnvelope {
  v: 1;
  salt: string;
  iv: string;
  ct: string;
}

/** OpenAI 兼容聊天消息 */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** chat 选项：流式回调 / 中断 / 温度 */
export interface ChatOptions {
  onDelta?: (chunk: string) => void;
  signal?: AbortSignal;
  temperature?: number;
}

/** 页签标识 */
export type TabName = "optimize" | "templates" | "history" | "guide";

/** 对比测试结果 */
export interface CompareResult {
  originalAnswer: string;
  optimizedAnswer: string;
  errorA?: string;
  errorB?: string;
}

/** 不可变学习证据（F-12）：在线执行只追加，不改规则/不改生产流量 */
export interface EvolutionEvidence {
  id: string;
  ruleId: string;
  /** 通用规则的样本 = 用户原始提示词（m03540） */
  sample: string;
  optimized: string;
  modelId: string;
  createdAt: number;
  /** 结果真值：无外部真值源时默认 unknown；本地弱真值由捕获时客观检查注入（见 weakTruth） */
  outcome: "unknown" | "success" | "partial" | "failure";
  /** 弱真值（F-12 第一层）：捕获时对「原始提示词占位符逐字保留」等客观事实的检查，非模型臆造、非外部真值 */
  weakTruth?: {
    /** 原始提示词中的每个 {{var}} 是否在优化结果中原样保留 */
    placeholderPreserved: boolean;
    /** 结果是否无引导语开头 */
    noLeadingGuide: boolean;
    /** 结果是否无代码围栏开头 */
    noCodeFence: boolean;
    /** 固定来源标记，仅本地检查 */
    source: "local-checks";
  };
  /** 证据来源位置（用于审计，不参与执行） */
  source: "optimize";
}

/** 可证伪变更契约（F-12）：发布 canary 前必须双向可测 */
export interface EvolutionContract {
  failureEvidence: string;
  inferredCause: string;
  component: string;
  proposedChange: string;
  expectedFix: string;
  possibleHarm: string;
  bidirectionalTest: string;
}

/** 三层评价信号（F-12）：结果真值→确定性检查→rubric，低置信不进学习集 */
export interface EvolutionSignal {
  outcome: "success" | "partial" | "failure";
  perDimension: string;
  evidenceRef: string;
  confidence: number;
  failureType?: string;
}

/** 规则进化审计条目（不可变追加，仅明文在内存/加密落库） */
export interface EvolutionAuditEntry {
  id: string;
  ruleId: string;
  at: number;
  action: "canary" | "rollback" | "skip";
  reason: string;
  contract: EvolutionContract;
  signal: EvolutionSignal;
}
