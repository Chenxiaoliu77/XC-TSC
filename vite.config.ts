/// <reference types="vitest" />
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      "/api": { target: "http://localhost:8787", changeOrigin: true },
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  },
  build: {
    target: "es2020"
  },
  test: {
    environment: "jsdom",
    // 并发确定性加固（2026-12-11）：曾出现一次 12 文件 suite 级失败、用例全跳过（211/282），
    // 形态为加载阶段失败而非断言失败；唯一可疑变量是 15 个 jsdom worker + 多个 spawn 真实代理进程的瞬时压力。
    // 显式限制并发并放宽 hook 超时，用确定性换少量耗时。
    maxWorkers: 8,
    hookTimeout: 30000,
    testTimeout: 20000,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      reportsDirectory: "coverage",
      include: ["src/**/*.ts", "src/**/*.vue"],
      exclude: ["src/env.d.ts", "src/main.ts", "src/**/*.d.ts"],
      // M2: 覆盖率阈值门禁，防质量回归（services lines 约 94.75%，留足余量）
      thresholds: { lines: 85, statements: 80 }
    }
  }
});
