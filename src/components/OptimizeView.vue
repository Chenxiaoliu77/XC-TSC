<template>
  <div class="page">
    <div class="cols">
      <!-- 左：输入区 -->
      <section class="panel">
        <div class="panel-head">
          <h3>原始提示词</h3>
          <span class="count">{{ store.input.length }} 字</span>
        </div>
        <textarea
          v-model="store.input"
          class="ta"
          rows="10"
          placeholder="输入或粘贴你的原始提示词，也可以从模板库或示例载入…"
        ></textarea>
        <div class="rules">
          <button
            v-for="r in OPTIMIZE_RULES"
            :key="r.id"
            class="chip"
            :class="{ on: store.ruleId === r.id }"
            @click="store.ruleId = r.id"
          >{{ r.name }}</button>
        </div>
        <div class="ops">
          <button class="btn primary" :disabled="busy" @click="store.startOptimize()">
            {{ store.phase === "streaming" ? "生成中…" : "开始优化" }}
          </button>
          <button v-if="busy" class="btn ghost" @click="store.stopStreaming()">停止</button>
          <button class="btn ghost" @click="store.input = emptyText">清空</button>
          <button class="btn ghost" :disabled="!store.input" @click="copyInput">复制输入</button>
        </div>
        <p v-if="store.errorText" class="err">{{ store.errorText }}</p>
        <details class="samples">
          <summary>示例提示词</summary>
          <ul>
            <li v-for="s in SAMPLE_PROMPTS" :key="s.label">
              <button class="linklike" @click="store.input = s.content">{{ s.label }}</button>
            </li>
          </ul>
        </details>
      </section>

      <!-- 右：结果区 -->
      <section class="panel">
        <div class="panel-head">
          <h3>优化结果</h3>
          <span class="count">{{ store.optimized.length }} 字</span>
        </div>
        <div class="result" :class="{ empty: !store.optimized }">{{ store.optimized || resultHint }}</div>
        <div class="ops">
          <button class="btn ghost" :disabled="!store.optimized" @click="copyResult">复制结果</button>
          <button class="btn ghost" :disabled="!store.optimized" @click="store.openCompare()">对比测试</button>
        </div>
        <div class="iter" v-if="store.optimized">
          <label class="iter-label">迭代需求</label>
          <textarea
            v-model="iterReq"
            class="ta iter-ta"
            rows="2"
            placeholder="例如：再简洁一点 / 用 Markdown 列表输出 / 补充输出格式要求…"
          ></textarea>
          <div class="ops">
            <button class="btn primary" :disabled="iterBusy" @click="goIterate">
              {{ store.phase === "iterating" ? "迭代中…" : "迭代优化" }}
            </button>
            <span class="iter-count" v-if="store.iterations.length">已完成 {{ store.iterations.length }} 轮</span>
          </div>
          <ul class="iter-list" v-if="store.iterations.length">
            <li v-for="(it, i) in store.iterations" :key="it.at">
              <strong>第 {{ i + 1 }} 轮</strong>：{{ it.requirement }}
            </li>
          </ul>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useAppStore } from "../stores/app";
import { OPTIMIZE_RULES, SAMPLE_PROMPTS } from "../constants/templates";

const store = useAppStore();
const iterReq = ref("");
const emptyText = "";
const resultHint = "结果将流式显示在这里…";

const streaming = computed(() => store.phase === "streaming");
const iterating = computed(() => store.phase === "iterating");
const busy = computed(() => streaming.value || iterating.value);
const iterBusy = computed(() => iterating.value);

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
.page { padding: 16px; max-width: 1280px; margin: 0 auto; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
@media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
.panel { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; }
.panel-head h3 { margin: 0; font-size: 15px; }
.count { color: var(--text-3); font-size: 12px; }
.ta { width: 100%; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; font-size: 14px; line-height: 1.6; resize: vertical; font-family: inherit; box-sizing: border-box; }
.ta:focus { outline: none; border-color: var(--primary); }
.rules { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { border: 1px solid var(--border); background: transparent; border-radius: 999px; padding: 5px 12px; font-size: 13px; color: var(--text-2); cursor: pointer; }
.chip.on { color: var(--primary); border-color: var(--primary); background: var(--primary-bg); }
.ops { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.err { margin: 0; color: #dc2626; font-size: 13px; background: #fef2f2; border-radius: 8px; padding: 8px 12px; }
.samples summary { cursor: pointer; color: var(--text-3); font-size: 13px; }
.samples ul { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.linklike { border: 1px dashed var(--border); background: transparent; border-radius: 8px; padding: 6px 10px; font-size: 13px; color: var(--text-2); cursor: pointer; text-align: left; }
.linklike:hover { border-color: var(--primary); color: var(--primary); }
.result { min-height: 220px; max-height: 420px; overflow-y: auto; white-space: pre-wrap; font-size: 14px; line-height: 1.7; border: 1px solid var(--border); border-radius: 8px; padding: 12px; color: var(--text-1); }
.result.empty { color: var(--text-3); }
.iter { border-top: 1px dashed var(--border); padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.iter-label { font-size: 13px; color: var(--text-2); }
.iter-ta { min-height: 44px; }
.iter-count { color: var(--text-3); font-size: 12px; }
.iter-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.iter-list li { font-size: 12px; color: var(--text-2); }
</style>
