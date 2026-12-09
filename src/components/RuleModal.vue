<template>
  <div class="mask" @click.self="store.closeRuleModal()">
    <div class="modal" ref="modalRef" role="dialog" aria-modal="true" aria-labelledby="rule-title">
      <header class="head">
        <h2 id="rule-title">规则库 · 自我进化</h2>
        <button class="x" aria-label="关闭规则库" @click="store.closeRuleModal()">×</button>
      </header>
      <div class="body">
        <section class="section">
          <h3>我的规则（{{ store.customRules.length }}）</h3>
          <p class="hint">内置 {{ builtinCount }} 条规则在下拉框「框架」等分组中；自定义与进化规则在「我的进化」分组。占位符纪律由本地强制附加，任何规则都不会绕过。</p>
          <ul v-if="store.customRules.length" class="rlist">
            <li v-for="r in store.customRules" :key="r.id">
              <div class="r-main">
                <strong>{{ r.name }}</strong>
                <span class="r-sub">{{ r.desc }}</span>
              </div>
              <div class="r-ops">
                <button class="btn ghost sm" @click="editRule(r)">编辑</button>
                <button class="btn danger-ghost sm" @click="store.deleteCustomRule(r.id)">删除</button>
              </div>
            </li>
          </ul>
          <p v-else class="hint">暂无自定义规则。用下方「手动新增」或「AI 进化」创建。</p>
        </section>

        <section class="section">
          <h3>{{ editingId ? "编辑规则" : "手动新增规则" }}</h3>
          <div class="field"><label for="rule-name">名称</label><input id="rule-name" v-model.trim="form.name" placeholder="例如 小红书爆款文案" /></div>
          <div class="field"><label for="rule-group">分组</label><input id="rule-group" v-model.trim="form.group" placeholder="我的进化" /></div>
          <div class="field"><label for="rule-desc">描述</label><input id="rule-desc" v-model.trim="form.desc" placeholder="一句话说明用途" /></div>
          <div class="field col"><label for="rule-prompt">系统提示</label><textarea id="rule-prompt" v-model="form.systemPrompt" rows="6" placeholder="指导优化器如何改写此类提示词；占位符纪律会自动附加，无需填写"></textarea></div>
          <button class="btn primary" @click="submitRule">{{ editingId ? "保存修改" : "新增规则" }}</button>
          <button v-if="editingId" class="btn ghost" @click="resetForm">取消编辑</button>
        </section>

        <section class="section evolve">
          <h3>AI 自我进化（调用你已配置的模型，不内置任何出网地址）</h3>
          <p class="hint">从输入样例或历史记录中提炼一条可复用规则。出网仅发往你在「模型设置」里填写的 baseURL（NFR-1）。</p>
          <div class="field"><label for="evolve-name">规则名称</label><input id="evolve-name" v-model.trim="evolveName" placeholder="例如 客服工单优化" /></div>
          <div class="field">
            <label for="evolve-source">样本来源</label>
            <select id="evolve-source" v-model="evolveSource">
              <option value="sample">当前输入框内容</option>
              <option value="history">最近 8 条历史提示词</option>
            </select>
          </div>
          <div class="field"><label for="evolve-hint">补充偏好</label><input id="evolve-hint" v-model.trim="evolveHint" placeholder="可选，例如 偏技术面试场景" /></div>
          <button class="btn primary" :disabled="store.evolving" @click="doEvolve">{{ store.evolving ? "进化中…" : "✦ 一键进化新规则" }}</button>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from "vue";
import { useAppStore } from "../stores/app";
import { OPTIMIZE_RULES } from "../constants/templates";
import { useDialogA11y } from "../composables/useDialogA11y";
import type { CustomRule } from "../types";

const store = useAppStore();
const modalRef = ref<HTMLElement | null>(null);
useDialogA11y(modalRef, () => store.closeRuleModal());
const builtinCount = OPTIMIZE_RULES.length;
const editingId = ref("");
const evolveName = ref("");
const evolveSource = ref<"sample" | "history">("sample");
const evolveHint = ref("");
const form = reactive({ name: "", group: "我的进化", desc: "", systemPrompt: "" });

function resetForm() {
  editingId.value = "";
  form.name = ""; form.group = "我的进化"; form.desc = ""; form.systemPrompt = "";
}
function editRule(r: CustomRule) {
  editingId.value = r.id;
  form.name = r.name; form.group = r.group; form.desc = r.desc; form.systemPrompt = r.systemPrompt;
}
async function submitRule() {
  await store.saveCustomRule({ ...form, source: "manual", id: editingId.value || undefined });
  resetForm();
}

async function doEvolve() {
  const samples = evolveSource.value === "history"
    ? store.history.slice(0, 8).map((h) => h.original)
    : (store.input.trim() ? [store.input.trim()] : []);
  try {
    await store.evolveRule({ name: evolveName.value || "进化规则", source: evolveSource.value, samples, hint: evolveHint.value });
    evolveName.value = ""; evolveHint.value = "";
  } catch (e) {
    store.toast("error", "进化失败：" + (e as Error).message);
  }
}
</script>

<style scoped>
.mask { position: fixed; inset: 0; background: rgba(15,23,42,.45); display:flex; align-items:center; justify-content:center; z-index:60; }
.modal { background: var(--card); border-radius:12px; width:min(640px, calc(100vw - 32px)); max-height:86vh; display:flex; flex-direction:column; }
.head { display:flex; justify-content:space-between; align-items:center; padding:14px 18px; border-bottom:1px solid var(--border); }
.head h2 { margin:0; font-size:16px; }
.x { border:none; background:none; font-size:22px; color:var(--text-3); cursor:pointer; }
.body { padding:14px 18px; overflow-y:auto; }
.section { margin-bottom:20px; }
.section h3 { font-size:14px; margin:0 0 10px; }
.hint { color:var(--text-3); font-size:12px; margin:6px 0 10px; }
.field { display:flex; align-items:center; gap:10px; margin-bottom:8px; }
.field.col { flex-direction:column; align-items:stretch; }
.field label { flex:none; width:72px; font-size:13px; color:var(--text-2); }
.field input, .field select, .field textarea { flex:1; border:1px solid var(--border); border-radius:8px; padding:8px 10px; font-size:13px; outline:none; background:var(--bg); color:var(--text-1); }
.field input:focus, .field select:focus, .field textarea:focus { border-color:var(--primary); }
.rlist { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
.rlist li { border:1px solid var(--border); border-radius:8px; padding:10px 12px; display:flex; justify-content:space-between; gap:10px; align-items:center; }
.r-main { display:flex; flex-direction:column; gap:2px; min-width:0; }
.r-sub { color:var(--text-3); font-size:12px; }
.r-ops { display:flex; gap:6px; flex:none; }
.evolve { border-top:1px dashed var(--border); padding-top:14px; }
</style>
