<template>
  <div class="page">
    <div class="grid">
      <article v-for="t in BUILTIN_TEMPLATES" :key="t.id" class="card">
        <div class="card-head">
          <h3>{{ t.title }}</h3>
          <span class="badge">{{ t.category }}</span>
        </div>
        <p class="desc">{{ t.desc }}</p>
        <pre class="preview">{{ t.content }}</pre>
        <div class="card-ops">
          <button class="btn primary" @click="use(t)">使用此模板</button>
          <button class="btn ghost" @click="openFill(t)">快捷填词</button>
        </div>
      </article>
    </div>

    <!-- 快捷填词对话框 -->
    <div v-if="fillTpl" class="dlg-mask" @click.self="fillTpl = null">
      <div class="dlg">
        <div class="dlg-head">
          <h3>快捷填词 — {{ fillTpl.title }}</h3>
          <button class="dlg-x" @click="fillTpl = null">✕</button>
        </div>
        <div class="dlg-tip">
          💡 系统识别模板中的占位符（{关键词}、【关键词】、[关键词]、&lt;关键词&gt;、(关键词)、「关键词」与 <span v-pre>{{关键词}}</span>），
          填写后保留原有标识符格式；留空的占位符保持原样。
        </div>
        <div v-if="!fillKeys.length" class="dlg-empty">该模板没有可替换的占位符，可直接使用。</div>
        <div v-else class="dlg-grid">
          <label v-for="(k, i) in fillKeys" :key="k.keyword + i" class="fill-item">
            <span class="fill-label">当前：<code>{{ k.keyword }}</code></span>
            <input v-model="k.value" class="fill-input" :placeholder="'输入' + k.keyword + '的内容（不含标识符）'" />
            <span v-if="k.value" class="fill-preview">将变为：<code>{{ k.bracket[0] + k.value + k.bracket[1] }}</code></span>
          </label>
        </div>
        <div class="dlg-ops">
          <button class="btn ghost" @click="clearFill">清空输入</button>
          <span class="dlg-ops-right">
            <button class="btn ghost" @click="fillTpl = null">取消</button>
            <button class="btn primary" @click="confirmFill">确认替换并使用</button>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { BUILTIN_TEMPLATES, type PromptTemplate } from "../constants/templates";
import { useAppStore } from "../stores/app";

const store = useAppStore();

function use(t: PromptTemplate) {
  store.input = t.content;
  store.tab = "optimize";
  store.toast("info", "已载入模板，可继续优化");
}

/** 填词项：keyword 含括号原文；bracket 是 [左, 右] 标识符对 */
interface FillKey {
  keyword: string;
  bracket: [string, string];
  value: string;
}

const fillTpl = ref<PromptTemplate | null>(null);
const fillKeys = ref<FillKey[]>([]);

function extractKeys(content: string): FillKey[] {
  const PATTERNS: [string, string, string][] = [
    ["{{", "}}", "{{([^{}]+)}}"],
    ["{", "}", "\\{([^\\{}]+)\\}"],
    ["【", "】", "【([^【】]+)】"],
    ["[", "]", "\\[[^\\[\\]]+\\]"],
    ["<", ">", "<[^<>]+>"],
    ["(", ")", "\\(([^\\()]+)\\)"],
    ["「", "」", "「([^「」]+)」"]
  ];
  const seen = new Set<string>();
  const keys: FillKey[] = [];
  for (const [l, r, src] of PATTERNS) {
    for (const m of content.matchAll(new RegExp(src, "g"))) {
      const full = m[0];
      if (seen.has(full)) continue;
      seen.add(full);
      keys.push({ keyword: full, bracket: [l, r], value: "" });
    }
  }
  return keys;
}
function openFill(t: PromptTemplate) {
  fillTpl.value = t;
  fillKeys.value = extractKeys(t.content);
}

function clearFill() {
  fillKeys.value = fillKeys.value.map((k) => ({ ...k, value: "" }));
}

function confirmFill() {
  if (!fillTpl.value) return;
  let out = fillTpl.value.content;
  for (const k of fillKeys.value) {
    if (!k.value.trim()) continue;
    out = out.split(k.keyword).join(k.bracket[0] + k.value + k.bracket[1]);
  }
  store.input = out;
  store.tab = "optimize";
  store.toast("info", "占位符已替换，模板已载入优化页");
  fillTpl.value = null;
}
</script>

<style scoped>
.page { padding: 16px; max-width: 1200px; margin: 0 auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
.card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.card-head { display: flex; align-items: center; justify-content: space-between; }
.card h3 { margin: 0; font-size: 15px; }
.badge { font-size: 12px; color: var(--primary); background: var(--primary-bg); border-radius: 999px; padding: 2px 10px; }
.desc { margin: 0; color: var(--text-2); font-size: 13px; }
.preview { margin: 0; font-size: 12px; color: var(--text-3); max-height: 96px; overflow: hidden; white-space: pre-wrap; font-family: inherit; }
.card-ops { display: flex; gap: 8px; }
.card-ops .btn { flex: 1; }
/* 快捷填词对话框 */
.dlg-mask { position: fixed; inset: 0; background: rgba(15, 18, 34, 0.55); display: flex; align-items: center; justify-content: center; z-index: 60; padding: 16px; }
.dlg { background: var(--card); border: 1px solid var(--border); border-radius: 14px; max-width: 640px; width: 100%; max-height: 82vh; overflow: auto; padding: 18px; }
.dlg-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.dlg-head h3 { margin: 0; font-size: 16px; }
.dlg-x { background: none; border: none; color: var(--text-3); font-size: 15px; cursor: pointer; padding: 4px 8px; }
.dlg-tip { font-size: 12px; color: var(--text-2); background: var(--primary-bg); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; line-height: 1.6; }
.dlg-empty { text-align: center; color: var(--text-3); padding: 32px 0; font-size: 13px; }
.dlg-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
.fill-item { display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.fill-label { color: var(--text-2); }
.fill-label code, .fill-preview code { background: var(--primary-bg); color: var(--primary); border-radius: 4px; padding: 1px 6px; }
.fill-input { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; background: var(--bg); color: var(--text); }
.fill-input:focus { outline: none; border-color: var(--primary); }
.fill-preview { color: var(--text-3); }
.dlg-ops { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; }
.dlg-ops-right { display: flex; gap: 8px; }
@media (max-width: 640px) { .dlg-grid { grid-template-columns: 1fr; } }
</style>
