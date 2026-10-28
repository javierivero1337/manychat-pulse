// Checks WCAG contrast for every text/background pair Pulse uses, in both themes, straight from tokens.css.
// Usage: node web/scripts/contrast.mjs  (exits 1 when a pair is below its minimum)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(fileURLToPath(new URL("../src/ui/tokens.css", import.meta.url)), "utf8");

function block(selector) {
  const m = css.match(new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([\\s\\S]*?)\\n\\}`));
  if (!m) throw new Error(`no ${selector} block in tokens.css`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(([, k, v]) => [k, v]));
}

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [foreground, background, minimum]: 4.5 for text, 3 for large text and UI marks (focus ring, bars).
const PAIRS = [
  ["foreground", "background", 4.5],
  ["foreground", "card", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "card", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["sidebar-foreground", "sidebar", 4.5],
  ["muted-foreground", "sidebar", 4.5],
  ["sidebar-accent-foreground", "sidebar-accent", 4.5],
  ["heat-hot-fg", "card", 4.5],
  ["heat-hot-fg", "heat-hot-wash", 4.5],
  ["heat-warm-fg", "card", 4.5],
  ["heat-warm-fg", "heat-warm-wash", 4.5],
  ["heat-cool-fg", "card", 4.5],
  ["heat-cool-fg", "heat-cool-wash", 4.5],
  ["destructive", "card", 4.5],
  ["ring", "background", 3],
  ["ring", "card", 3],
  ["mark-strong", "card", 3],
  ["heat-hot", "card", 3],
  ["heat-warm", "card", 3],
  ["heat-cool", "card", 3],
];

let failed = 0;
for (const [theme, sel] of [["light", ":root"], ["dark", ".dark"]]) {
  const t = block(sel);
  for (const [fg, bg, min] of PAIRS) {
    if (!t[fg] || !t[bg]) throw new Error(`${theme}: missing --${t[fg] ? bg : fg}`);
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${theme.padEnd(5)} ${`${fg} on ${bg}`.padEnd(42)} ${r.toFixed(2)} (min ${min})`);
  }
}
console.log(failed ? `${failed} pair(s) below minimum` : "all pairs pass");
process.exit(failed ? 1 : 0);
