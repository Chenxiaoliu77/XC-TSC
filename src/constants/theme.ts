// 站点主题 — docs/00 第 14.2 节（参考站五主题对齐）

export interface ThemeOption {
  id: string;
  name: string;
  desc: string;
}

export const THEMES: ThemeOption[] = [
  { id: "default", name: "默认靛蓝", desc: "本站原始配色" },
  { id: "tech-blue", name: "科技蓝", desc: "现代、专业、可信赖" },
  { id: "vibrant-orange", name: "活力橙", desc: "热情、活力、创新" },
  { id: "elegant-purple", name: "优雅紫", desc: "优雅、高级，适合设计与艺术" },
  { id: "nature-green", name: "自然绿", desc: "清新、自然、舒适" },
  { id: "classic-dark", name: "经典黑", desc: "简约、专业、高端" }
];
