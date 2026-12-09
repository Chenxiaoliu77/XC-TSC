<template>
  <div class="page">
    <div class="toolbar">
      <span class="count">共 {{ store.history.length }} 条</span>
      <span class="toolbar-ops">
        <button v-if="store.history.length" class="btn ghost" @click="exportHistory">⬇ 导出 JSON</button>
        <button v-if="store.unlocked" class="btn ghost" @click="exportEnc">🔐 加密导出</button>
        <button v-if="store.unlocked" class="btn ghost" @click="fileInput?.click()">🔓 加密导入</button>
        <button v-if="store.history.length" class="btn danger-ghost" @click="confirmClear">清空全部</button>
        <input ref="fileInput" type="file" accept=".pwenc,application/json" style="display:none" @change="importEnc" />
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
          <button class="btn ghost" @click="viewItem = h">查看</button>
          <button class="btn ghost" @click="store.restoreHistory(h.id)">恢复</button>
          <button class="btn danger-ghost" @click="confirmDelete(h.id)">删除</button>
        </div>
      </li>
    </ul>

    <!-- 查看详情弹窗 -->
    <div class="mask" v-if="viewItem" @click.self="viewItem = null">
      <div class="modal">
        <header class="head">
          <h2>历史详情</h2>
          <button class="x" @click="viewItem = null">×</button>
        </header>
        <div class="body">
          <div class="meta">
            <span class="time">{{ fmtTime(viewItem.createdAt) }}</span>
            <span v-if="viewItem.iterations.length" class="iter-badge">{{ viewItem.iterations.length }} 轮迭代</span>
          </div>
          <div class="block">
            <h4>原始提示词</h4>
            <div class="full">{{ viewItem.original }}</div>
          </div>
          <div class="block">
            <h4>优化后的提示词</h4>
            <div class="full">{{ viewItem.optimized }}</div>
          </div>
          <div class="block iter" v-for="(it, i) in viewItem.iterations" :key="i">
            <h4>第 {{ i + 1 }} 轮迭代 · {{ fmtTime(it.at) }}</h4>
            <div class="req">需求：{{ it.requirement }}</div>
            <div class="full">{{ it.result }}</div>
          </div>
          <div class="ops">
            <button class="btn primary" @click="store.restoreHistory(viewItem.id); viewItem = null">恢复此记录</button>
            <button class="btn ghost" @click="viewItem = null">关闭</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from "vue";
import { useAppStore } from "../stores/app";
import type { HistoryItem } from "../types";

const store = useAppStore();
const viewItem = ref<HistoryItem | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

function onEsc(e: KeyboardEvent) {
  if (e.key === "Escape" && viewItem.value) viewItem.value = null;
}
watch(viewItem, (v) => {
  if (v) window.addEventListener("keydown", onEsc);
  else window.removeEventListener("keydown", onEsc);
});
onBeforeUnmount(() => window.removeEventListener("keydown", onEsc));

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

async function exportEnc() {
    try {
      const text = await store.exportEncrypted();
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "prompt-workshop-encrypted-" + new Date().toISOString().slice(0, 10) + ".pwenc";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      store.toast("success", "已导出加密备份（当前口令可解）");
    } catch (e) {
      store.toast("error", "导出失败：" + ((e as Error).message ?? String(e)));
    }
  }

  async function importEnc(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    try {
      const text = await f.text();
      const r = await store.importEncrypted(text);
      store.toast("success", "导入完成：历史 +" + r.history + " 条，模型 +" + r.models + " 个，规则 +" + (r.rules ?? 0) + " 条");
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      store.toast("error", msg === "InvalidPassphrase" ? "导入失败：口令不一致，无法解密" : "导入失败：" + msg);
    }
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
.mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { background: var(--card); border-radius: 12px; width: min(720px, calc(100vw - 32px)); max-height: 86vh; display: flex; flex-direction: column; }
.head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border); }
.head h2 { margin: 0; font-size: 16px; }
.x { border: none; background: none; font-size: 22px; color: var(--text-3); cursor: pointer; line-height: 1; }
.body { padding: 14px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.body .meta { margin-bottom: 0; }
.block { border: 1px solid var(--border); border-radius: 8px; padding: 12px; }
.block.iter { border-left: 3px solid var(--primary); }
.block h4 { margin: 0 0 8px; font-size: 13px; color: var(--primary); }
.req { font-size: 13px; color: var(--text-2); margin-bottom: 8px; }
.full { font-size: 13px; line-height: 1.7; white-space: pre-wrap; color: var(--text-2); word-break: break-word; }
.body .ops { margin-top: 0; }
</style>
