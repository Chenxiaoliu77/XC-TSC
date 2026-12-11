// 服务商预设 — docs/03 第 1 节 ProviderPreset、docs/08 第 2 节配置表
import type { ProviderPreset } from "../types";

export const PROVIDERS: ProviderPreset[] = [
  {
    id: "deepseek",
    name: "DeepSeek",
    baseURL: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    docsUrl: "https://platform.deepseek.com"
  },
  {
    id: "openai",
    name: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4o"],
    docsUrl: "https://platform.openai.com"
  },
  {
    id: "zhipu",
    name: "智谱",
    baseURL: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4-flash", "glm-4-plus"],
    docsUrl: "https://open.bigmodel.cn"
  },
  {
    id: "siliconflow",
    name: "SiliconFlow",
    baseURL: "https://api.siliconflow.cn/v1",
    models: ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen2.5-72B-Instruct"],
    docsUrl: "https://siliconflow.cn"
  },
  {
    id: "moonshot",
    name: "Moonshot",
    baseURL: "https://api.moonshot.cn/v1",
    models: ["moonshot-v1-8k", "moonshot-v1-32k"],
    docsUrl: "https://platform.moonshot.cn"
  },
  {
    id: "gemini-compat",
    name: "Gemini 兼容端",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    models: ["gemini-2.0-flash"],
    docsUrl: "https://aistudio.google.com"
  },
  {
    id: "wenxin",
    name: "文心一言（OpenAI 兼容）",
    baseURL: "https://qianfan.baidubce.com/v2",
    models: ["ernie-4.0-8k-latest", "ernie-3.5-8k", "ernie-speed-128k"],
    docsUrl: "https://cloud.baidu.com/product/wenxinworkshop"
  },
  {
    id: "lmstudio",
    name: "LM Studio 本地",
    baseURL: "http://localhost:1234/v1",
    models: ["local-model"],
    docsUrl: "https://lmstudio.ai"
  },
  {
    id: "ollama",
    name: "Ollama 本地",
    baseURL: "http://localhost:11434/v1",
    models: ["qwen2.5", "llama3.1"],
    docsUrl: "https://ollama.com"
  },
  {
    id: "custom",
    name: "自定义 OpenAI 兼容端",
    baseURL: "",
    models: [],
    docsUrl: ""
  }
];

export function findProvider(id: string): ProviderPreset | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
