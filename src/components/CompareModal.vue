<template>
  <div class="mask" @click.self="store.closeCompare()">
    <div class="modal" ref="modalRef" role="dialog" aria-modal="true" aria-labelledby="cmp-title">
      <header class="head">
        <h2 id="cmp-title">对比测试</h2>
        <button class="x" aria-label="关闭对比测试" @click="store.closeCompare()">×</button>
      </header>

      <div class="body">
        <div class="ask">
          <label for="cmp-question">测试问题</label>
          <textarea
            id="cmp-question"
            v-model="question"
            rows="3"
            placeholder="输入一个真实问题，将分别用原始提示词与优化后提示词请求模型"
          />
          <button class="btn primary" :disabled="store.compareBusy" @click="run">开始对比</button>
          <button v-if="store.compareBusy" class="btn ghost" @click="store.stopCompare()">停止</button>
        </div>

        <div class="cols">
          <div class="col">
            <h4>原始提示词的回答</h4>
            <div v-if="store.compareResult" class="ans">{{ store.compareResult.originalAnswer || "（无内容）" }}</div>
            <div v-if="store.compareResult?.errorA" class="err">{{ store.compareResult.errorA }}</div>
          </div>
          <div class="col">
            <h4>优化后提示词的回答</h4>
            <div v-if="store.compareResult" class="ans">{{ store.compareResult.optimizedAnswer || "（无内容）" }}</div>
            <div v-if="store.compareResult?.errorB" class="err">{{ store.compareResult.errorB }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useAppStore } from "../stores/app";
import { useDialogA11y } from "../composables/useDialogA11y";

const store = useAppStore();
const modalRef = ref<HTMLElement | null>(null);
useDialogA11y(modalRef, () => store.closeCompare());
const question = ref("");

function run() {
  store.runCompare(question.value);
}
</script>

<style scoped>
.mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { background: var(--card); border-radius: 12px; width: min(920px, calc(100vw - 32px)); max-height: 86vh; display: flex; flex-direction: column; }
.head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border); }
.head h2 { margin: 0; font-size: 16px; }
.x { border: none; background: none; font-size: 22px; color: var(--text-3); cursor: pointer; line-height: 1; }
.body { padding: 14px 18px; overflow-y: auto; }
.ask { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.ask label { font-size: 13px; color: var(--text-2); }
.ask textarea { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; resize: vertical; font-family: inherit; }
.ask .btn { align-self: flex-start; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.col { border: 1px solid var(--border); border-radius: 8px; padding: 12px; min-height: 120px; }
.col h4 { margin: 0 0 8px; font-size: 13px; color: var(--primary); }
.ans { font-size: 13px; line-height: 1.7; white-space: pre-wrap; color: var(--text-2); }
.err { margin-top: 8px; color: #dc2626; font-size: 12px; }
@media (max-width: 720px) {
  .cols { grid-template-columns: 1fr; }
}
</style>
