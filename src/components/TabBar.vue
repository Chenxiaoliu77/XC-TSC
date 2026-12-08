<template>
  <nav class="tabbar-wrap">
    <div class="tabbar">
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
    </div>
  </nav>
</template>

<script setup lang="ts">
import { useAppStore } from "../stores/app";
import type { TabName } from "../types";

const store = useAppStore();

const tabs: { id: TabName; label: string; icon: string }[] = [
  { id: "optimize", label: "提示词优化", icon: "✎" },
  { id: "templates", label: "模板库", icon: "▦" },
  { id: "history", label: "历史记录", icon: "◔" },
  { id: "guide", label: "使用指南", icon: "?" }
];
</script>

<style scoped>
.tabbar-wrap { display: flex; justify-content: center; padding: 20px 16px 4px; }
.tabbar { display: inline-flex; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-pill); padding: 4px; gap: 2px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04); }
.tab { appearance: none; border: none; background: transparent; padding: 8px 22px; font-size: 14px; color: var(--text-2); cursor: pointer; border-radius: var(--radius-pill); display: inline-flex; align-items: center; gap: 6px; transition: background 0.15s, color 0.15s; }
.tab:hover { color: var(--primary); }
.tab.active { background: var(--primary); color: #fff; font-weight: 600; }
.tab-ico { font-size: 13px; line-height: 1; }
</style>
