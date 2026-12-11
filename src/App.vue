<template>
  <header class="app-header">
    <div class="inner">
      <a class="brand" href="#" @click.prevent="store.tab = tabs.optimize">
        <img class="brand-logo" :src="logoUrl" alt="提示词工坊 Logo" />
        <span class="brand-name">提示词工坊</span>
      </a>
      <span class="spacer" />
      <div class="header-actions">
        <button class="btn ghost sm" :class="{ on: store.tab === tabs.optimize }" @click="store.tab = tabs.optimize">提示词优化</button>
        <button class="btn primary sm" @click="store.openSettings()">{{ store.demoMode ? "智谱 GLM（免费主力）" : (store.activeModel ? store.activeModel.name : "智谱 GLM（免费主力）") }}</button>
      </div>
    </div>
  </header>

  <TabBar />

  <div class="guest-bar" v-if="store.guestMode">
    <span v-if="store.proxyReady === false">⚠ 代理未启动，将回退内置演示文案；运行 <code>pnpm run dev</code> 可启用智谱真模型</span>
    <span v-else>智谱 GLM（免费主力）+ 会话级暂存（刷新不丢，关标签即清）；创建口令后可长期加密保存历史</span>
    <button class="btn ghost sm" @click="store.exitGuest()">创建口令</button>
  </div>

  <main class="app-main">
    <OptimizeView v-show="store.tab === Tab.Optimize" />
    <TemplatesView v-show="store.tab === Tab.Templates" />
    <HistoryView v-show="store.tab === Tab.History" />
    <GuideView v-show="store.tab === Tab.Guide" />
  </main>

  <SettingsModal v-if="store.settingsOpen" />
  <CompareModal v-if="store.compareOpen" />
  <RuleModal v-if="store.ruleModalOpen" />

  <div class="toasts">
    <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.kind">{{ t.text }}</div>
  </div>

  <!-- 解锁遮罩：vault 未解锁时全屏拦截 -->
  <div class="mask" v-if="!store.unlocked && !store.guestMode">
    <div class="unlock">
      <img class="unlock-logo" :src="logoUrl" alt="提示词工坊 Logo" />
      <h2>提示词工坊</h2>
      <p class="sub">本地加密保险库保护你的 API Key 与优化历史</p>
      <input
        v-model="pass"
        type="password"
        :placeholder="store.vaultExists ? inputHintUnlock : inputHintCreate"
        @keyup.enter="enter"
      />
      <button class="btn primary" @click="enter">{{ store.vaultExists ? btnUnlock : btnCreate }}</button>
      <button class="btn ghost guest-btn" @click="store.enterGuest()">先逛逛（智谱 GLM 免费主力，关标签即清）</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, defineAsyncComponent } from "vue";
import logoUrl from "./assets/logo.svg?url";
import { useAppStore } from "./stores/app";
import TabBar from "./components/TabBar.vue";
import OptimizeView from "./components/OptimizeView.vue";
import TemplatesView from "./components/TemplatesView.vue";
import HistoryView from "./components/HistoryView.vue";
import GuideView from "./components/GuideView.vue";
// P3-2：低频弹窗按需加载，拆出独立 chunk 减小首屏体积
const SettingsModal = defineAsyncComponent(() => import("./components/SettingsModal.vue"));
const CompareModal = defineAsyncComponent(() => import("./components/CompareModal.vue"));
const RuleModal = defineAsyncComponent(() => import("./components/RuleModal.vue"));

const Tab = {
  Optimize: "optimize",
  Templates: "templates",
  History: "history",
  Guide: "guide"
} as const;

const tabs = { optimize: "optimize" as const };

const store = useAppStore();
const pass = ref("");
const inputHintUnlock = "输入保险库口令解锁";
const inputHintCreate = "设置保险库口令（至少 6 位）";
const btnUnlock = "解锁";
const btnCreate = "创建保险库";

// Esc 关闭最上层弹窗（解锁遮罩除外——安全闸不允许 Esc 跳过）
function onKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (store.compareOpen) { store.closeCompare(); return; }
  if (store.ruleModalOpen) { store.closeRuleModal(); return; }
  if (store.settingsOpen) { store.closeSettings(); return; }
}
onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  // 访客态草稿恢复：刷新不丢，关标签即清（不进 Vault、不进 localStorage）
  store.restoreGuestOnBoot();
  // 静默探测代理就绪态：不可用时不阻断，仅在体验条提示将回退内置演示
  store.probeProxyOnBoot();
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));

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
.unlock-logo { display: block; width: 64px; height: 64px; margin: 0 auto 8px; }
</style>
