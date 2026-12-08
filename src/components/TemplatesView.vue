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
        <button class="btn primary" @click="use(t)">使用此模板</button>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { BUILTIN_TEMPLATES, type PromptTemplate } from "../constants/templates";
import { useAppStore } from "../stores/app";

const store = useAppStore();

function use(t: PromptTemplate) {
  store.input = t.content;
  store.tab = "optimize";
  store.toast("info", "已载入模板，可继续优化");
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
</style>
