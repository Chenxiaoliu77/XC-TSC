<template>
  <div class="page">

    <!-- 双栏工作区 -->
    <div class="cols">
      <!-- 左：原始提示词 -->
      <section class="panel">
        <div class="panel-head">
          <h3><span class="head-ico in">▣</span> 原始提示词</h3>
          <div class="rule-pick">
            <select v-model="store.ruleId" class="select" aria-label="选择优化规则">
              <option value="" disabled>请选择优化规则</option>
              <optgroup v-for="g in RULE_GROUPS" :key="g.name" :label="g.name">
                <option v-for="r in g.rules" :key="r.id" :value="r.id">{{ r.name }}</option>
              </optgroup>
            </select>
            <span class="auto-evo" :title="store.autoEvolving ? '规则正在自动进化…' : '每次优化自动学习，达到阈值后规则自我进化'">
              <span v-if="store.autoEvolving" class="evo-dot active"></span>
              <span v-else class="evo-dot"></span>
              {{ store.autoEvolving ? "进化中…" : "自动进化" }}
            </span>
          </div>
        </div>
        <div class="ta-frame">
          <textarea
            v-model="store.input"
            class="ta"
            placeholder="请输入您需要优化的提示词内容...（Ctrl+Enter 快速优化）"
            @keydown.ctrl.enter.prevent="!busy && store.startOptimize()"
          ></textarea>
        </div>
        <div class="ops">
          <button class="btn primary grad-btn" :disabled="busy" @click="store.startOptimize()">
            {{ store.phase === "streaming" ? "生成中…" : store.detecting ? "探测中…" : "✦ 开始优化" }}
          </button>
          <button v-if="busy" class="btn ghost" @click="store.stopStreaming()">停止</button>
          <button class="btn ghost" @click="store.input = ''">↺ 清空</button>
          <span class="ops-end">
            <button class="iconbtn" title="复制输入" :disabled="!store.input" @click="copyInput">⧉</button>
          </span>
        </div>
        <p class="count">字符数: {{ store.input.length }}</p>
        <p v-if="store.errorText" class="err">{{ store.errorText }}</p>
      </section>

      <!-- 右：优化结果 -->
      <section class="panel">
        <div class="panel-head">
          <h3><span class="head-ico out">✦</span> 优化后的提示词</h3>
          <div class="head-right">
            <span v-if="store.optimized" class="badge">已优化</span>
            <select
              class="select"
              :value="store.activeLocalName ? 'local-auto' : (store.activeModelId || (store.demoMode || !store.models.length ? 'demo' : ''))"
              @change="pickModel($event)"
              aria-label="选择AI模型"
            >
              <option value="" disabled>选择AI模型</option>
              <option v-if="store.activeLocalName" value="local-auto">{{ store.activeLocalName }}（探测）</option>
              <option value="demo">无 AI 模型（内置演示）</option>
              <option v-for="m in store.models" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
          </div>
        </div>
        <div class="ta-frame">
          <textarea
            v-model="store.optimized"
            class="ta"
            placeholder="优化后的内容将在这里显示"
          ></textarea>
        </div>
        <div class="ops">
          <button class="btn ghost" :disabled="!store.optimized" @click="copyResult">复制结果</button>
          <button class="btn ghost" :disabled="!store.optimized" @click="store.openCompare()">对比测试</button>
        </div>
        <p class="count">字符数: {{ store.optimized.length }}</p>
      </section>
    </div>

    <!-- 迭代需求（独立卡片，学习示例卡排版） -->
    <section class="iter-card" v-if="store.optimized">
      <div class="iter-head">
        <span class="iter-title">✦ 迭代需求</span>
        <span class="iter-count" v-if="store.iterations.length">已完成 {{ store.iterations.length }} 轮</span>
      </div>
      <div class="ta-frame iter-frame">
        <textarea
          v-model="iterReq"
          class="ta iter-ta"
          placeholder="例如：再简洁一点 / 用 Markdown 列表输出 / 补充输出格式要求…（Ctrl+Enter 快速迭代）"
          @keydown.ctrl.enter.prevent="!iterBusy && goIterate()"
        ></textarea>
      </div>
      <div class="ops">
        <button class="btn primary" :disabled="iterBusy" @click="goIterate">
          {{ store.phase === "iterating" ? "迭代中…" : "✦ 迭代优化" }}
        </button>
      </div>
      <ul class="iter-list" v-if="store.iterations.length">
        <li v-for="(it, i) in store.iterations" :key="it.at">
          <strong>第 {{ i + 1 }} 轮</strong>：{{ it.requirement }}
        </li>
      </ul>
    </section>

    <!-- 示例提示词 -->
    <section class="samples-card">
      <div class="samples-head">⚠ 示例提示词</div>
      <div class="samples-grid">
        <button class="sample" v-for="s in SAMPLE_PROMPTS" :key="s.label" @click="store.input = s.content">
          {{ s.content }}
        </button>
      </div>
    </section>

    <!-- 特性卡 -->
    <section class="features">
      <div class="feat" v-for="f in FEATURES" :key="f.title">
        <div class="feat-ico" :style="{ background: f.bg }">{{ f.icon }}</div>
        <h4>{{ f.title }}</h4>
        <p>{{ f.desc }}</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useAppStore } from "../stores/app";
import { OPTIMIZE_RULES, SAMPLE_PROMPTS } from "../constants/templates";
import type { OptimizeRule } from "../constants/templates";

const store = useAppStore();
const iterReq = ref("");

/** 规则按 group 归组（保持 OPTIMIZE_RULES 原序），供下拉 optgroup 展示 */
const RULE_GROUPS = computed(() => {
  const groups: { name: string; rules: OptimizeRule[] }[] = [];
  const all: OptimizeRule[] = [...OPTIMIZE_RULES, ...store.customRules];
  for (const r of all) {
    let g = groups.find((x) => x.name === r.group);
    if (!g) {
      g = { name: r.group, rules: [] };
      groups.push(g);
    }
    g.rules.push(r);
  }
  return groups;
});

const FEATURES = [
  { icon: "✎", title: "语言规范化", desc: "将口语化表达转换为精确指令", bg: "linear-gradient(135deg, #6a8bff, #4f6ef7)" },
  { icon: "▤", title: "结构优化", desc: "改善语句逻辑，提高理解准确性", bg: "linear-gradient(135deg, #8b7bff, #6a5bf7)" },
  { icon: "✦", title: "关键词提取", desc: "突出重要信息和关键指令", bg: "linear-gradient(135deg, #f76a8b, #f74f6e)" },
  { icon: "◎", title: "格式整理", desc: "规范提示词格式和排版", bg: "linear-gradient(135deg, #f7a26a, #f76e4f)" }
];

const streaming = computed(() => store.phase === "streaming");
const iterating = computed(() => store.phase === "iterating");
const busy = computed(() => streaming.value || iterating.value || store.detecting);
const iterBusy = computed(() => iterating.value);

function pickModel(e: Event) {
  const val = (e.target as HTMLSelectElement).value;
  if (val === "local-auto") {
    store.toast("info", "本地模型是优化时自动探测的临时项，配置后可在设置中常驻");
    return;
  }
  if (val === "demo") {
    store.demoMode = true;
    return;
  }
  store.demoMode = false;
  store.activeModelId = val;
}

async function copyInput() {
  await navigator.clipboard.writeText(store.input);
  store.toast("success", "输入已复制");
}

async function copyResult() {
  await navigator.clipboard.writeText(store.optimized);
  store.toast("success", "结果已复制");
}

function goIterate() {
  const req = iterReq.value;
  store.iterate(req).then(() => {
    if (store.phase === "done") iterReq.value = "";
  });
}
</script>

<style scoped>
.page { padding: 8px 16px 32px; max-width: 1200px; margin: 0 auto; }

/* hero */
.hero-sub { margin: 10px 0 4px; font-size: 16px; color: var(--text-1); }
.hero-note { margin: 0; font-size: 13px; color: var(--text-3); }

/* 双栏 */
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; align-items: stretch; }
@media (max-width: 480px) { .panel-head { flex-direction: column; align-items: stretch; } .panel-head .select { width: 100%; } }
@media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
.panel { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 16px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04); min-height: 440px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.panel-head h3 { margin: 0; font-size: 15px; display: flex; align-items: center; gap: 8px; }
.head-ico { width: 26px; height: 26px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font-size: 14px; color: #fff; }
.head-ico.in { background: linear-gradient(135deg, #6a8bff, #4f6ef7); }
.head-ico.out { background: linear-gradient(135deg, #a05bf7, #6a5bf7); }
.head-right { display: flex; align-items: center; gap: 8px; }
.badge { font-size: 12px; color: #16a34a; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: var(--radius-pill); padding: 2px 10px; }
.select { border: 1px solid var(--border); border-radius: var(--radius-md); padding: 6px 28px 6px 12px; font-size: 13px; color: var(--text-2); background: var(--card); appearance: none; background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2710%27 height=%276%27%3E%3Cpath d=%27M1 1l4 4 4-4%27 stroke=%27%2394a3b8%27 stroke-width=%271.5%27 fill=%27none%27/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 10px center; cursor: pointer; }
.select:focus { outline: none; border-color: var(--primary); }
.ta-frame { border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; height: 280px; }
.iter-frame { height: 72px; }
.ta-frame:focus-within { border-color: var(--primary); }
.ta { display: block; width: 100%; height: 100%; border: none; padding: 12px 14px; font-size: 14px; line-height: 1.6; resize: none; font-family: inherit; background: transparent; }
.ta:focus { outline: none; }
.grad-btn { background: linear-gradient(90deg, #7c5cf7, #a05bf7); }
.ops { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.ops-end { margin-left: auto; }
.iconbtn { appearance: none; border: none; background: transparent; font-size: 16px; color: var(--text-3); cursor: pointer; padding: 4px 6px; }
.iconbtn:hover:not(:disabled) { color: var(--primary); }
.iconbtn:disabled { opacity: 0.4; cursor: not-allowed; }
.count { margin: 0; color: var(--text-3); font-size: 12px; }
.err { margin: 0; color: #dc2626; font-size: 13px; background: #fef2f2; border-radius: var(--radius-md); padding: 8px 12px; }
/* 迭代需求独立卡（学习示例卡排版） */
.iter-card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 16px; margin-top: 16px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04); display: flex; flex-direction: column; gap: 10px; }
.iter-head { display: flex; align-items: center; justify-content: space-between; }
.iter-title { font-size: 14px; font-weight: 600; color: var(--primary); }
.iter-count { color: var(--text-3); font-size: 12px; }
.iter-ta { height: 100%; }
.iter-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.iter-list li { font-size: 12px; color: var(--text-2); }

/* 示例卡 */
.samples-card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 16px; margin-top: 16px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04); }
.samples-head { font-size: 14px; font-weight: 600; color: #d97706; margin-bottom: 12px; }
.samples-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (max-width: 900px) { .samples-grid { grid-template-columns: 1fr; } }
.sample { text-align: left; border: 1px solid var(--border); background: var(--bg); border-radius: var(--radius-md); padding: 10px 14px; font-size: 13px; color: var(--text-2); cursor: pointer; transition: border-color 0.15s, color 0.15s; font-family: inherit; line-height: 1.5; }
.sample:hover { border-color: var(--primary); color: var(--primary); }

/* 特性卡 */
.features { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 16px; }
@media (max-width: 900px) { .features { grid-template-columns: repeat(2, 1fr); } }
.feat { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 20px 14px; text-align: center; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04); }
.feat-ico { width: 44px; height: 44px; margin: 0 auto 10px; border-radius: 12px; color: #fff; font-size: 20px; display: flex; align-items: center; justify-content: center; }
.feat h4 { margin: 0 0 6px; font-size: 15px; }
.feat p { margin: 0; font-size: 12px; color: var(--text-3); line-height: 1.5; }
.auto-evo{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);white-space:nowrap}
.evo-dot{width:7px;height:7px;border-radius:50%;background:var(--muted);opacity:.6}
.evo-dot.active{background:#4ade80;opacity:1;animation:evo-pulse 1s infinite}
@keyframes evo-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.5);opacity:.5}}
</style>
