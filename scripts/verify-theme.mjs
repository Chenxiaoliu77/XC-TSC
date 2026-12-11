// 主题对比度与坐标系一致性校验（零依赖，仅 Node 内置模块）
// 用途：把「深色主题全页视觉回归」固化为机制闸门，防主题色值/坐标系漂移。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = fs.readFileSync(path.join(root, "src", "style.css"), "utf8");
const appTs = fs.readFileSync(path.join(root, "src", "stores", "app.ts"), "utf8");
const settingsVue = fs.readFileSync(path.join(root, "src", "components", "SettingsModal.vue"), "utf8");
const ok = [];
const errors = [];
const warnings = [];
function check(cond, msg) { (cond ? ok : errors).push(msg); }

function block(marker) {
  const i = css.indexOf(marker);
  if (i < 0) return {};
  const open = css.indexOf("{", i);
  const close = css.indexOf("}", open);
  const vars = {};
  for (const decl of css.slice(open + 1, close).split(";")) {
    const p = decl.indexOf(":");
    if (p < 0) continue;
    const k = decl.slice(0, p).trim();
    if (!k.startsWith("--")) continue;
    vars[k] = decl.slice(p + 1).trim();
  }
  return vars;
}
function hex2rgb(h) {
  h = h.replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function lum(rgb) {
  const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const l1 = lum(hex2rgb(a)), l2 = lum(hex2rgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const q = String.fromCharCode(34);
const THEMES = ["default", "tech-blue", "vibrant-orange", "elegant-purple", "nature-green", "classic-dark"];
const blocks = { default: block(":root") };
for (const t of THEMES.slice(1)) {
  const marker = "[data-theme=" + q + t + q + "]";
  check(css.indexOf(marker) >= 0, "theme block present: " + t);
  const full = block(":root");
  Object.assign(full, block(marker));
  blocks[t] = full;
}

for (const k of ["--bg", "--card", "--border", "--text-1", "--text-2", "--text-3", "--primary"]) {
  const val = blocks["classic-dark"][k] || "";
  check(val.indexOf("#") === 0 && val.length === 7, "classic-dark covers " + k + " (" + val + ")");
}

for (const t of THEMES) {
  const bg = blocks[t]["--bg"];
  const c1 = contrast(blocks[t]["--text-1"], bg);
  const c2 = contrast(blocks[t]["--text-2"], bg);
  check(c1 >= 4.5, t + " text1/bg >=4.5 (" + c1.toFixed(2) + ")");
  check(c2 >= 4.5, t + " text2/bg >=4.5 (" + c2.toFixed(2) + ")");
}

const darkBtn = contrast("#18181b", blocks["classic-dark"]["--primary"]);
check(darkBtn >= 4.5, "classic-dark button fg/bg >=4.5 (" + darkBtn.toFixed(2) + ")");

const ANCHORS = { "--bg": "#101012", "--card": "#1c1c1f", "--border": "#2e2e33", "--text-1": "#e4e4e7", "--text-2": "#a1a1aa", "--text-3": "#71717a", "--primary": "#a1a1aa" };
for (const k of Object.keys(ANCHORS)) check(blocks["classic-dark"][k] === ANCHORS[k], "anchor " + k + " = " + ANCHORS[k]);

check(css.indexOf(".brand-logo { filter:") >= 0, "brand-logo host filter present");
check(css.indexOf(".unlock-logo { filter:") >= 0, "unlock-logo host filter present");
check(css.indexOf("prefers-color-scheme") < 0, "no prefers-color-scheme (single coordinate system)");
check(appTs.indexOf("removeAttribute(" + q + "data-theme" + q + ")") >= 0, "setTheme removes data-theme for default");
check(appTs.indexOf("setAttribute(" + q + "data-theme" + q) >= 0, "setTheme sets data-theme for named theme");

// 全主题按钮白字/主色强制达 WCAG AA >=4.5（v1.0.22 修复历史浅色不达标；此行为真门禁，低于即退出码1）
const BTN_AA = 4.5;
for (const t of THEMES.filter(x => x !== "classic-dark")) {
  const c = contrast("#ffffff", blocks[t]["--primary"]);
  check(c >= BTN_AA, t + " button white-on-primary >= AA 4.5 (now " + c.toFixed(2) + ")");
}

// 主题预览圆点色必须与真实主色一致（v1.0.22 补盲区：承诺-行动一致性）
for (const t of THEMES.filter(x => x !== "classic-dark")) {
  const dotMarker = "[data-theme-dot=" + q + t + q + "] { background: ";
  const di = settingsVue.indexOf(dotMarker);
  check(di >= 0, "theme-dot present: " + t);
  if (di >= 0) {
    const seg = settingsVue.slice(di + dotMarker.length);
    const dotColor = seg.slice(0, seg.indexOf(";")).trim();
    check(dotColor === blocks[t]["--primary"], "theme-dot " + t + " = primary " + blocks[t]["--primary"] + " (dot " + dotColor + ")");
  }
}

console.log("=== Theme contrast & coordinate-system verification ===");
for (const w of warnings) console.log("WARN " + w);
for (const m of ok) console.log("PASS " + m);
if (errors.length) { for (const m of errors) console.error("FAIL " + m); console.error("FAILED " + errors.length + " / " + (ok.length + errors.length)); process.exit(1); }
console.log("ALL PASS " + ok.length + " checks, " + warnings.length + " disclosed warnings");
