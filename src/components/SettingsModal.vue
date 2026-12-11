<template>
  <div class="mask" @click.self="store.closeSettings()">
    <div class="modal" ref="modalRef" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header class="head">
        <h2 id="settings-title">模型设置</h2>
        <button class="x" aria-label="关闭模型设置" @click="store.closeSettings()">×</button>
      </header>

      <div class="body">
        <section class="demo-row">
          <label class="switch">
            <input type="checkbox" v-model="store.demoMode" />
            <span>文心一言（体验版，无需连接 AI）</span>
          </label>
          <p class="hint">默认状态。以文心一言体验版呈现，无需 API Key 与网络即可使用优化流程，输出为内置演示文案（非真实文心 API 请求）。</p>
        </section>

        <section class="section advanced">
          <h3>高级</h3>
          <p class="hint">规则现在会随每次优化自动学习并自我进化。需要手动创建/编辑规则时可从这里进入。</p>
          <button class="btn ghost sm" @click="store.openRuleModal()">⚙ 手动规则管理</button>
        </section>

        <section class="section evo-audit" v-if="store.evolutionStats.audits || store.evolutionStats.pendingEvidence">
          <h3>自动进化状态</h3>
          <p class="hint">
            已发布 {{ store.evolutionStats.published }} 条 · 审计 {{ store.evolutionStats.audits }} 条 · 待学习证据 {{ store.evolutionStats.pendingEvidence }} 条 · 本地密文 {{ store.vaultSizeLabel }}
            <template v-if="store.autoEvolving"> · <strong>正在进化：{{ store.autoEvolving }}</strong></template>
          </p>
          <ul class="audit-list" v-if="store.evolutionAudit.length">
            <li v-for="a in [...store.evolutionAudit].reverse().slice(0, 8)" :key="a.id">
              <span class="audit-tag" :class="a.action">{{ a.action === "canary" ? "发布" : "回滚" }}</span>
              <span class="audit-reason">{{ a.reason }}</span>
              <time>{{ new Date(a.at).toLocaleString() }}</time>
            </li>
          </ul>
        </section>

        <section class="section">
          <h3>界面主题</h3>
          <div class="theme-grid">
            <button
              v-for="t in THEMES"
              :key="t.id"
              class="theme-item"
              :class="{ active: store.theme === t.id }"
              @click="store.setTheme(t.id)"
            >
              <span class="theme-dot" :data-theme-dot="t.id"></span>
              <span class="theme-meta">
                <strong>{{ t.name }}</strong>
                <small>{{ t.desc }}</small>
              </span>
            </button>
          </div>
        </section>

        <section class="section">
          <h3>添加模型</h3>
          <div class="field">
            <label>服务商</label>
            <select v-model="form.providerId">
              <option v-for="p in PROVIDERS" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </div>
          <div class="field">
            <label>名称</label>
            <input v-model.trim="form.name" placeholder="例如 DeepSeek 官方" />
          </div>
          <div class="field">
            <label>Base URL</label>
            <input v-model.trim="form.baseURL" :placeholder="preset.baseURL" />
          </div>
          <div class="field">
            <label>API Key</label>
            <input v-model.trim="form.apiKey" type="password" placeholder="sk-..." />
          </div>
          <div class="field">
            <label>模型 ID</label>
            <select v-if="preset.models.length" v-model="form.modelId">
              <option v-for="m in preset.models" :key="m" :value="m">{{ m }}</option>
            </select>
            <input v-else v-model.trim="form.modelId" placeholder="自定义模型 ID" />
          </div>
          <p v-if="preset.docsUrl" class="hint">获取 Key：<a :href="preset.docsUrl" target="_blank" rel="noreferrer">{{ preset.docsUrl }}</a></p>
          <button class="btn primary" @click="submit">保存模型</button>
          <button class="btn ghost" :disabled="testing" @click="testConn">{{ testing ? "测试中…" : "🔌 测试连接" }}</button>
        </section>

        <section class="section" v-if="store.models.length">
          <h3>已保存模型（{{ store.models.length }}）</h3>
          <ul class="mlist">
            <li v-for="m in store.models" :key="m.id" :class="{ active: m.id === store.defaultModelId }">
              <div class="m-main">
                <strong>{{ m.name }}</strong>
                <span class="m-sub">{{ m.modelId }} · {{ m.baseURL }}</span>
              </div>
              <div class="m-ops">
                <button v-if="m.id !== store.defaultModelId" class="btn ghost sm" @click="store.setDefaultModel(m.id)">设为默认</button>
                <span v-else class="default-tag">默认</span>
                <button class="btn danger-ghost sm" @click="store.removeModel(m.id)">删除</button>
              </div>
            </li>
          </ul>
        </section>

        <section class="section danger-zone">
          <h3>危险操作</h3>
          <button class="btn danger" @click="confirmReset">清空保险库（删除全部加密数据）</button>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, reactive, watch } from "vue";
import { useAppStore } from "../stores/app";
import { PROVIDERS, findProvider } from "../constants/providers";
import { THEMES } from "../constants/theme";
import { useDialogA11y } from "../composables/useDialogA11y";
import type { ModelConfig } from "../types";

const modalRef = ref<HTMLElement | null>(null);
useDialogA11y(modalRef, () => store.closeSettings());
const testing = ref(false);

const store = useAppStore();

const form = reactive({
  providerId: PROVIDERS[0].id,
  name: "",
  baseURL: PROVIDERS[0].baseURL,
  apiKey: "",
  modelId: PROVIDERS[0].models[0] ?? ""
});

const preset = computed(() => findProvider(form.providerId) ?? PROVIDERS[0]);

function onProviderChange() {
  form.baseURL = preset.value.baseURL;
  form.modelId = preset.value.models[0] ?? "";
  form.name = preset.value.name;
}

// 服务商切换时同步默认值
watch(() => form.providerId, onProviderChange);

async function testConn() {
    testing.value = true;
    try {
      const ms = await store.testConnection({ ...form, id: "test", createdAt: Date.now() } as ModelConfig);
      store.toast("success", "连接成功，延迟 " + ms + "ms");
    } catch (e) {
      store.toast("error", "连接失败：" + ((e as Error).message ?? String(e)));
    } finally {
      testing.value = false;
    }
  }

  function submit() {
  if (!form.name) { store.toast("error", "请填写名称"); return; }
  if (!form.baseURL) { store.toast("error", "请填写 Base URL"); return; }
  if (!form.apiKey) { store.toast("error", "请填写 API Key"); return; }
  if (!form.modelId) { store.toast("error", "请填写模型 ID"); return; }
  store.addModel({ name: form.name, baseURL: form.baseURL, apiKey: form.apiKey, modelId: form.modelId });
  form.apiKey = "";
}

function confirmReset() {
  if (window.confirm("确定清空保险库吗？全部模型与历史将被删除且无法恢复。")) {
    store.resetVault();
    store.closeSettings();
    store.toast("info", "保险库已清空");
  }
}
</script>

<style scoped>
.mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { background: var(--card); border-radius: 12px; width: min(560px, calc(100vw - 32px)); max-height: 86vh; display: flex; flex-direction: column; }
.head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid var(--border); }
.head h2 { margin: 0; font-size: 16px; }
.x { border: none; background: none; font-size: 22px; color: var(--text-3); cursor: pointer; line-height: 1; }
.body { padding: 14px 18px; overflow-y: auto; }
.section { margin-bottom: 20px; }
.section h3 { font-size: 14px; margin: 0 0 10px; }
.field { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.field label { flex: none; width: 72px; font-size: 13px; color: var(--text-2); }
.field input, .field select { flex: 1; border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; outline: none; }
.field input:focus, .field select:focus { border-color: var(--primary); }
.demo-row { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin-bottom: 16px; }
.switch { display: flex; gap: 8px; align-items: center; font-size: 14px; }
.hint { color: var(--text-3); font-size: 12px; margin: 6px 0 0; }
.hint a { color: var(--primary); }
.mlist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.mlist li { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.mlist li.active { border-color: var(--primary); }
.m-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.m-sub { color: var(--text-3); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.m-ops { display: flex; gap: 6px; align-items: center; flex: none; }
.default-tag { color: var(--primary); font-size: 12px; }
.danger-zone { border-top: 1px dashed var(--border); padding-top: 12px; }

/* 界面主题选择 */
.theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.theme-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); cursor: pointer; text-align: left; }
.theme-item:hover { border-color: var(--primary); }
.theme-item.active { border-color: var(--primary); background: var(--primary-bg); }
.theme-dot { width: 18px; height: 18px; border-radius: 50%; flex: none; background: var(--primary); border: 2px solid #fff; box-shadow: 0 0 0 1px var(--border); }
.theme-dot[data-theme-dot="default"] { background: #4868f7; }
.theme-dot[data-theme-dot="tech-blue"] { background: #1c6ef5; }
.theme-dot[data-theme-dot="vibrant-orange"] { background: #c45305; }
.theme-dot[data-theme-dot="elegant-purple"] { background: #9f43f6; }
.theme-dot[data-theme-dot="nature-green"] { background: #0c865e; }
.theme-dot[data-theme-dot="classic-dark"] { background: #18181b; box-shadow: 0 0 0 2px #52525b; }
.theme-meta { display: flex; flex-direction: column; }
.theme-meta strong { font-size: 13px; color: var(--text-1); }
.theme-meta small { color: var(--text-3); font-size: 11px; }

/* 自动进化审计（P2-3） */
.evo-audit { border: 1px solid var(--border); border-radius: 10px; padding: 12px; background: var(--bg); }
.audit-list { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.audit-list li { display: flex; gap: 8px; align-items: center; font-size: 12px; border-bottom: 1px dashed var(--border); padding-bottom: 6px; }
.audit-list li:last-child { border-bottom: none; padding-bottom: 0; }
.audit-tag { flex: none; padding: 1px 6px; border-radius: 4px; font-size: 11px; }
.audit-tag.canary { background: var(--primary-bg); color: var(--primary); }
.audit-tag.rollback { background: rgba(239,68,68,.12); color: #ef4444; }
.audit-reason { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-2); }
.audit-list time { flex: none; color: var(--text-3); font-size: 11px; }
</style>
