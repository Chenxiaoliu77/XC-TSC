import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const pub = path.join(root, "public");
const read = (f: string) => fs.readFileSync(path.join(pub, f));
const sha = (f: string) => crypto.createHash("sha256").update(read(f)).digest("hex");
const pngDim = (f: string) => { const b = read(f); return b.readUInt32BE(16) + "x" + b.readUInt32BE(20); };

describe("logo 资产一致性（机制闸门，防主题坐标系假闭环回归）", () => {
  const required = ["logo-source.png", "logo.png", "logo-192.png", "logo-512.png", "logo-64.png", "logo-maskable-512.png", "apple-touch-icon.png", "favicon.ico", "logo.svg", "manifest.webmanifest", ".logo-source-info.txt"];

  it("必需资产齐全", () => {
    for (const f of required) expect(fs.existsSync(path.join(pub, f)), f).toBe(true);
  });

  it("桌面原图 sha 锚点匹配（禁止悄悄换源）", () => {
    expect(sha("logo-source.png")).toBe("0f373fd5cd8384d0a500056b32b22f3c236d6ef9de89dad92725782774906af7");
  });

  it("public 与 src 两处 SVG 内容一致（禁止漂移）", () => {
    const a = fs.readFileSync(path.join(pub, "logo.svg"), "utf8");
    const b = fs.readFileSync(path.join(root, "src", "assets", "logo.svg"), "utf8");
    expect(a).toBe(b);
  });

  it("两处 SVG 均无 prefers-color-scheme（核心防线：与 data-theme 同坐标系）", () => {
    const a = fs.readFileSync(path.join(pub, "logo.svg"), "utf8");
    const b = fs.readFileSync(path.join(root, "src", "assets", "logo.svg"), "utf8");
    expect(a).not.toMatch(/prefers-color-scheme/);
    expect(b).not.toMatch(/prefers-color-scheme/);
  });

  it("SVG 结构完整：根闭合 + viewBox + data URI", () => {
    const s = fs.readFileSync(path.join(pub, "logo.svg"), "utf8");
    expect(s.trim()).toMatch(/^<svg[\s\S]*<\/svg>$/);
    expect(s).toContain("viewBox=\"0 0 192 192\"");
    expect(s).toContain("data:image");
  });

  it("PNG 派生尺寸正确", () => {
    const dims: Record<string, string> = { "logo-192.png": "192x192", "logo-512.png": "512x512", "logo-64.png": "64x64", "logo-maskable-512.png": "512x512", "apple-touch-icon.png": "180x180" };
    for (const [f, d] of Object.entries(dims)) expect(pngDim(f), f).toBe(d);
  });

  it("favicon.ico 格式合法且含 4 尺寸", () => {
    const ico = read("favicon.ico");
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(4);
  });

  it("manifest 主题色/背景/display 与图标文件一致", () => {
    const mf = JSON.parse(fs.readFileSync(path.join(pub, "manifest.webmanifest"), "utf8"));
    expect(mf.theme_color).toBe("#0b1e4d");
    expect(mf.background_color).toBe("#ffffff");
    expect(mf.display).toBe("standalone");
    for (const ic of mf.icons) expect(fs.existsSync(path.join(pub, ic.src.replace(/^\//, ""))), ic.src).toBe(true);
  });

  it("index.html 集成点齐全", () => {
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    for (const ref of ["/logo.svg", "/favicon.ico", "/apple-touch-icon.png", "/manifest.webmanifest"]) expect(html, ref).toContain(ref);
  });
});