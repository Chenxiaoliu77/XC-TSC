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
