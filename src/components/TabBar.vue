<template>
  <nav class="tabbar-wrap">
    <button
      v-for="t in tabs"
      :key="t.id"
      class="tab"
      :class="{ active: store.tab === t.id }"
      @click="store.tab = t.id"
    >
      <span class="tab-ico">{{ t.icon }}</span>
      {{ t.label }}
    </button>
  </nav>
</template>

<script setup lang="ts">
import { useAppStore } from "../stores/app";
import type { TabName } from "../types";

const store = useAppStore();

const tabs: { id: TabName; label: string; icon: string }[] = [
  { id: "optimize", label: "提示词优化", icon: "⚡" },
  { id: "templates", label: "模板库", icon: "▤" },
  { id: "history", label: "历史记录", icon: "◔" },
  { id: "guide", label: "使用指南", icon: "?" }
];
</script>

<style scoped>
.tabbar-wrap { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; max-width: 1280px; margin: 0 auto; padding: 24px 24px 0; }
.tab { appearance: none; border: 1px solid transparent; background: transparent; padding: 12px 16px; font-size: 14px; color: var(--text-1); cursor: pointer; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-weight: 500; transition: background 0.15s, box-shadow 0.15s, color 0.15s; }
.tab:hover { color: var(--primary); }
.tab.active { background: var(--card); border-color: var(--border); box-shadow: 0 1px 4px rgba(15, 23, 42, 0.06); font-weight: 600; }
.tab-ico { font-size: 14px; line-height: 1; }
.tab-ico:only-child { display: none; }
@media (max-width: 480px) { .tabbar-wrap { grid-template-columns: repeat(2, 1fr); padding: 16px 16px 0; } .tab { padding: 10px 8px; font-size: 13px; } }
</style>
