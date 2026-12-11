// 零依赖开发启动：同时起文心代理(8787) + Vite(dev)，Ctrl+C 一起退出
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const node = process.execPath;
const children = [];

function start(name, args) {
  const c = spawn(node, args, { cwd: root, stdio: "inherit" });
  children.push(c);
  c.on("exit", (code) => { if (code && code !== 0) process.exitCode = code; });
  return c;
}

start("proxy", ["server/proxy.mjs"]);
start("vite", ["node_modules/vite/bin/vite.js"]);

function shutdown() {
  for (const c of children) { try { c.kill("SIGTERM"); } catch {} }
  setTimeout(() => process.exit(0), 300);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);