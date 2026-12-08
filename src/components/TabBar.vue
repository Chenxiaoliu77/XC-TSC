<template>
  <nav class="tabbar">
    <button
      v-for="t in tabs"
      :key="t.id"
      class="tab"
      :class="{ active: store.tab === t.id }"
      @click="store.tab = t.id"
    >
      {{ t.label }}
    </button>
  </nav>
</template>

<script setup lang="ts">
import { useAppStore } from "../stores/app";
import type { TabName } from "../types";

const store = useAppStore();

const tabs: { id: TabName; label: string }[] = [
  { id: "optimize", label: "提示词优化" },
  { id: "templates", label: "模板库" },
  { id: "history", label: "历史记录" },
  { id: "guide", label: "使用指南" }
];
</script>

<style scoped>
.tabbar { display: flex; gap: 4px; border-bottom: 1px solid var(--border); padding: 0 16px; }
.tab { appearance: none; border: none; background: transparent; padding: 12px 18px; font-size: 14px; color: var(--text-2); cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tab.active { color: var(--primary); border-bottom-color: var(--primary); font-weight: 600; }
</style>
