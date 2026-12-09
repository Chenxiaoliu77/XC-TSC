<template>
  <div class="page">
    <div class="toolbar">
      <span class="count">共 {{ store.history.length }} 条</span>
      <span class="toolbar-ops">
        <button v-if="store.history.length" class="btn ghost" @click="exportHistory">⬇ 导出 JSON</button>
        <button v-if="store.history.length" class="btn danger-ghost" @click="confirmClear">清空全部</button>
      </span>
    </div>
    <p v-if="!store.history.length" class="empty">暂无历史记录，去优化第一条提示词吧</p>
    <ul class="list">
      <li v-for="h in store.history" :key="h.id" class="item">
        <div class="meta">
          <span class="time">{{ fmtTime(h.createdAt) }}</span>
          <span v-if="h.iterations.length" class="iter-badge">{{ h.iterations.length }} 轮迭代</span>
        </div>
        <div class="row"><span class="label">原始</span><span class="text">{{ h.original }}</span></div>
        <div class="row"><span class="label">优化</span><span class="text">{{ h.optimized }}</span></div>
        <div class="ops">
          <button class="btn ghost" @click="store.restoreHistory(h.id)">恢复</button>
          <button class="btn danger-ghost" @click="confirmDelete(h.id)">删除</button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { useAppStore } from "../stores/app";

const store = useAppStore();

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

function confirmDelete(id: string) {
  if (window.confirm("确定删除这条记录吗？")) {
    store.deleteHistory(id);
  }
}

function exportHistory() {
    const payload = {
      exportTime: new Date().toISOString(),
      totalRecords: store.history.length,
      records: store.history.map((h) => ({
        timestamp: new Date(h.createdAt).toISOString(),
        original: h.original,
        optimized: h.optimized,
        ruleId: h.ruleId,
        modelId: h.modelId,
        iterations: h.iterations.map((it) => ({ requirement: it.requirement, result: it.result, at: new Date(it.at).toISOString() }))
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "prompt-workshop-history-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

function confirmClear() {
  if (window.confirm("确定清空全部历史记录吗？此操作不可恢复。")) {
    store.clearHistory();
  }
}
</script>

<style scoped>
.page { padding: 16px; max-width: 900px; margin: 0 auto; }
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.count { color: var(--text-2); font-size: 13px; }
.toolbar-ops { display: flex; gap: 8px; }
.empty { text-align: center; color: var(--text-3); padding: 48px 0; }
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.item { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
.meta { display: flex; gap: 10px; align-items: center; margin-bottom: 8px; }
.time { color: var(--text-3); font-size: 12px; }
.iter-badge { font-size: 12px; color: var(--primary); background: var(--primary-bg); border-radius: 999px; padding: 2px 10px; }
.row { display: flex; gap: 8px; margin-bottom: 4px; font-size: 13px; }
.label { flex: none; color: var(--text-3); width: 32px; }
.text { color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ops { display: flex; gap: 8px; margin-top: 8px; }
</style>
