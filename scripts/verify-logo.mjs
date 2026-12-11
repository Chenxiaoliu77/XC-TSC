// Logo 资产一致性校验（零依赖，仅 Node 内置模块）
// 用途：把「深色主题 logo 坐标系错位」这类人工发现固化为机制闸门。
// 更新资产后必须同步本脚本的锚点常量，强制走一次显式审查。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");
const ok = [];
const errors = [];
function check(cond, msg) { (cond ? ok : errors).push(msg); }
const read = (f) => fs.readFileSync(path.join(pub, f));
const sha = (f) => crypto.createHash("sha256").update(read(f)).digest("hex");

// 1. 必需资产齐全
const required = ["logo-source.png", "logo.png", "logo-192.png", "logo-512.png", "logo-64.png", "logo-maskable-512.png", "apple-touch-icon.png", "favicon.ico", "logo.svg", "manifest.webmanifest", ".logo-source-info.txt"];
for (const f of required) check(fs.existsSync(path.join(pub, f)), "存在: " + f);
if (errors.length) { console.error("缺失资产: " + errors.join(", ")); process.exit(1); }

// 2. 溯源锚点：桌面原图 sha（禁止悄悄换源图）
const SOURCE_SHA = "0f373fd5cd8384d0a500056b32b22f3c236d6ef9de89dad92725782774906af7";
check(sha("logo-source.png") === SOURCE_SHA, "logo-source.png sha256 锚点匹配");

// 3. 两处 SVG 必须完全一致（public 用于 favicon，src 用于应用内，禁止漂移）
const svgPub = fs.readFileSync(path.join(pub, "logo.svg"), "utf8");
const svgSrcPath = path.join(root, "src", "assets", "logo.svg");
const svgSrc = fs.existsSync(svgSrcPath) ? fs.readFileSync(svgSrcPath, "utf8") : "";
check(svgPub === svgSrc, "public/logo.svg 与 src/assets/logo.svg 内容一致");

// 4. 核心防线：SVG 不得内嵌 prefers-color-scheme 媒体查询。
//    应用主题由 app.ts 在 <html> 设 data-theme 驱动；img 引入的 SVG 是隔离文档，
//    读不到宿主 data-theme。上轮曾因此出现「切经典黑不生效」的假闭环。
check(!/prefers-color-scheme/.test(svgPub) && !/prefers-color-scheme/.test(svgSrc), "SVG 无 prefers-color-scheme（与 data-theme 同坐标系）");

// 5. SVG 结构：根元素闭合 / viewBox / data URI
check(/^<svg[\s\S]*<\/svg>\s*$/.test(svgPub.trim()), "SVG 根元素完整闭合");
check(svgPub.includes("viewBox=\"0 0 192 192\""), "SVG viewBox 为 0 0 192 192");
check(svgPub.includes("data:image"), "SVG 内嵌 data URI 位图");

// 6. PNG 派生尺寸（logo.png 保真全尺寸不锁），IHDR 大端读宽高
function pngDim(f) { const b = read(f); return b.readUInt32BE(16) + "x" + b.readUInt32BE(20); }
const dims = { "logo-192.png": "192x192", "logo-512.png": "512x512", "logo-64.png": "64x64", "logo-maskable-512.png": "512x512", "apple-touch-icon.png": "180x180" };
for (const [f, d] of Object.entries(dims)) check(pngDim(f) === d, f + " 尺寸 " + d);

// 7. favicon.ico：ICO 头 + 4 个尺寸条目
const ico = read("favicon.ico");
check(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) === 4, "favicon.ico 格式合法且含 4 尺寸");

// 8. manifest：主题色 / 背景 / display 与引用的图标文件存在
const mf = JSON.parse(fs.readFileSync(path.join(pub, "manifest.webmanifest"), "utf8"));
check(mf.theme_color === "#0b1e4d" && mf.background_color === "#ffffff" && mf.display === "standalone", "manifest 主题色/背景/display 正确");
for (const ic of mf.icons) check(fs.existsSync(path.join(pub, ic.src.replace(/^\//, ""))), "manifest 图标存在: " + ic.src);

// 9. index.html 集成点齐全
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
for (const ref of ["/logo.svg", "/favicon.ico", "/apple-touch-icon.png", "/manifest.webmanifest"]) check(html.includes(ref), "index.html 引用 " + ref);

// 结果
console.log("logo asset checks: " + ok.length + " passed");
if (errors.length) {
  console.error("logo asset verification FAILED (" + errors.length + "):");
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log("logo asset verification: PASS");