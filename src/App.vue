<template>
  <header class="app-header">
    <div class="inner">
      <h1 class="logo">提示词工坊</h1>
      <span class="spacer" />
      <span class="model-tag">{{ modelLabel }}</span>
      <button class="btn ghost sm" @click="store.openSettings()">模型设置</button>
    </div>
    <TabBar />
  </header>

  <main class="app-main">
    <OptimizeView v-show="store.tab === Tab.Optimize" />
    <TemplatesView v-show="store.tab === Tab.Templates" />
    <HistoryView v-show="store.tab === Tab.History" />
    <GuideView v-show="store.tab === Tab.Guide" />
  </main>

  <SettingsModal v-if="store.settingsOpen" />
  <CompareModal v-if="store.compareOpen" />

  <div class="toasts">
    <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.kind">{{ t.text }}</div>
  </div>

  <!-- 解锁遮罩：vault 未解锁时全屏拦截 -->
  <div class="mask" v-if="!store.unlocked">
    <div class="unlock">
      <h2>提示词工坊</h2>
      <p class="sub">本地加密保险库保护你的 API Key 与优化历史</p>
      <input
        v-model="pass"
        type="password"
        :placeholder="store.vaultExists ? inputHintUnlock : inputHintCreate"
        @keyup.enter="enter"
      />
      <button class="btn primary" @click="enter">{{ store.vaultExists ? btnUnlock : btnCreate }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useAppStore } from "./stores/app";
import TabBar from "./components/TabBar.vue";
import OptimizeView from "./components/OptimizeView.vue";
import TemplatesView from "./components/TemplatesView.vue";
import HistoryView from "./components/HistoryView.vue";
import GuideView from "./components/GuideView.vue";
import SettingsModal from "./components/SettingsModal.vue";
import CompareModal from "./components/CompareModal.vue";

const Tab = {
  Optimize: "optimize",
  Templates: "templates",
  History: "history",
  Guide: "guide"
} as const;

const store = useAppStore();
const pass = ref("");
const inputHintUnlock = "输入保险库口令解锁";
const inputHintCreate = "设置保险库口令（至少 6 位）";
const btnUnlock = "解锁";
const btnCreate = "创建保险库";

const modelLabel = computed(() => {
  if (store.demoMode) return "演示模式";
  const m = store.activeModel;
  return m ? m.name : "未配置模型";
});

async function enter() {
  try {
    if (!store.vaultExists) {
      if (pass.value.length < 6) {
        store.toast("error", "口令至少 6 位");
        return;
      }
      await store.createVault(pass.value);
    } else {
      await store.unlockVault(pass.value);
    }
    pass.value = "";
  } catch {
    store.toast("error", "口令错误或数据损坏");
  }
}
</script>

<style scoped>
.app-main { flex: 1; }
</style>
