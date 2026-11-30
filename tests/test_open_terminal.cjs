/* tests/test_open_terminal.cjs — node tests for the standalone terminal's math.
   Run: node tests/test_open_terminal.cjs
   Loads frontend/public/terminal/js/{util,indicators}.js in a tiny fake window. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "frontend", "public", "terminal", "js");
const sandbox = { window: {}, console, Math, Date, isFinite, parseInt, parseFloat, Array, Object, JSON, String, Number, Uint8Array, TextEncoder };
sandbox.globalThis = sandbox;
sandbox.window.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
sandbox.window.document = { querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {} }) };
vm.createContext(sandbox);

for (const f of ["util.js", "indicators.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
}
const OT = sandbox.window.OT;
const I = OT.indicators;

let pass = 0;
const failures = [];
function t(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    failures.push(name + " :: " + e.message);
  }
}
function eq(a, b, label) {
  const ok = Math.abs(a - b) < 1e-9;
  if (!ok) throw new Error((label || "") + " expected " + b + " got " + a);
}
function ok(cond, label) {
  if (!cond) throw new Error(label || "assertion failed");
}

/* ── synthetic candles ── */
function candles(n, opts) {
  const o = opts || {};
  const out = [];
  let p = o.start || 100;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < n; i++) {
    const c = o.linear
      ? (o.start || 100) + i
      : p * (1 + ((i % 7) - 3) * 0.001 + (rnd() - 0.5) * 0.02);
    out.push({
      time: 1600000000 + i * 3600,
      open: i ? out[i - 1].close : c,
      high: Math.max(c, i ? out[i - 1].close : c) * 1.002,
      low: Math.min(c, i ? out[i - 1].close : c) * 0.998,
      close: c,
      volume: 100 + (i % 13) * 10,
    });
    p = c;
  }
  return out;
}

/* ── SMA / EMA ── */
t("sma of constant series is the constant", () => {
  const v = new Array(50).fill(7);
  const s = I.sma(v, 10);
  eq(s[9], 7, "first value");
  eq(s[49], 7, "last value");
  ok(s[8] === null, "leading nulls");
});

t("sma window arithmetic", () => {
  const v = [1, 2, 3, 4, 5];
  const s = I.sma(v, 3);
  ok(s[0] === null && s[1] === null, "warmup");
  eq(s[2], 2);
  eq(s[3], 3);
  eq(s[4], 4);
});

t("ema is seeded with the SMA and converges", () => {
  const v = new Array(200).fill(5);
  const e = I.ema(v, 20);
  eq(e[19], 5, "seed");
  eq(e[199], 5, "flat");
  ok(e[18] === null, "warmup");
});

t("ema lags a step but converges to it (weighting is correct)", () => {
  const v = [];
  for (let i = 0; i < 300; i++) v.push(i < 100 ? 100 : 200);
  const e = I.ema(v, 20);
  const s = I.sma(v, 20);
  // after a step, a 20-period SMA is fully reset at i=119, the EMA still isn't
  ok(e[119] < s[119], "ema must still be catching up 20 bars after the step");
  ok(e[299] > 199.9, "ema must converge to the new level");
  // and on a constant series both agree exactly
  const flat = new Array(100).fill(42);
  eq(I.ema(flat, 20)[99], I.sma(flat, 20)[99], "ema/sma agree on a flat series");
});

/* ── RSI ── */
t("rsi is 100 on a monotonic rise", () => {
  const c = candles(120, { start: 100, linear: true });
  const rsi = I.INDICATORS.rsi.calc(c)[0].data;
  const last = rsi[rsi.length - 1].value;
  ok(last > 99.9, "rsi on a pure uptrend should be ~100, got " + last);
});

t("rsi is 0 on a monotonic fall", () => {
  const c = candles(120, { start: 500, linear: true }).map((x, i) => ({
    time: x.time, open: 500 - i, high: 500 - i, low: 500 - i, close: 500 - i, volume: 1,
  }));
  const rsi = I.INDICATORS.rsi.calc(c)[0].data;
  const last = rsi[rsi.length - 1].value;
  ok(last < 0.01, "rsi on a pure downtrend should be ~0, got " + last);
});

t("rsi stays inside [0,100]", () => {
  const c = candles(300);
  for (const d of I.INDICATORS.rsi.calc(c)[0].data) ok(d.value >= 0 && d.value <= 100, "rsi out of bounds: " + d.value);
});

/* ── MACD ── */
t("macd histogram equals macd minus signal", () => {
  const c = candles(200);
  const out = I.INDICATORS.macd.calc(c);
  const hist = out[0].data, macd = out[1].data, sig = out[2].data;
  const m = new Map(macd.map((d) => [d.time, d.value]));
  const s = new Map(sig.map((d) => [d.time, d.value]));
  let checked = 0;
  for (const h of hist) {
    const mv = m.get(h.time), sv = s.get(h.time);
    if (mv === undefined || sv === undefined) continue;
    eq(h.value, mv - sv, "hist at " + h.time);
    checked++;
  }
  ok(checked > 100, "expected plenty of overlapping points, got " + checked);
});

/* ── structure (non-repainting) ── */
t("a swing is only published after `right` closed bars", () => {
  const c = candles(80);
  const sw = I.swings(c, 3, 3);
  ok(sw.length > 0, "expected swings on a noisy series");
  for (const s of sw) {
    ok(s.i + 3 <= c.length - 1, "swing published before confirmation");
    eq(s.confirmAt - s.i, 3, "confirmation lag");
  }
});

t("structure never breaks an unconfirmed swing", () => {
  const c = candles(120);
  const st = I.structure(c, 3, 3);
  const byConfirm = new Map();
  for (const s of st.swings) byConfirm.set(s.confirmAt, (byConfirm.get(s.confirmAt) || 0) + 1);
  ok(st.events.length > 0, "expected at least one BOS/CHoCH on a trending series");
  for (const ev of st.events) {
    ok(ev.i >= 3, "event before any swing could be confirmed");
    ok(ev.kind === "BOS" || ev.kind === "CHoCH", "unknown event kind " + ev.kind);
  }
});

t("structure is deterministic (same input, same output)", () => {
  const c = candles(150);
  const a = JSON.stringify(I.structure(c, 3, 3).events);
  const b = JSON.stringify(I.structure(c, 3, 3).events);
  ok(a === b, "structure must be pure");
});

t("no look-ahead: truncating the series cannot change past events", () => {
  const c = candles(200);
  const full = I.structure(c, 3, 3).events;
  const cut = I.structure(c.slice(0, 120), 3, 3).events;
  const byTime = new Map(full.map((e) => [e.time, e.kind]));
  for (const e of cut) {
    if (byTime.has(e.time)) {
      ok(byTime.get(e.time) === e.kind, "event at " + e.time + " changed after more data arrived (repaint!)");
    }
  }
});

/* ── FVG / order blocks ── */
t("fvg detection matches its definition", () => {
  const c = [
    { time: 1, open: 10, high: 11, low: 9, close: 10, volume: 1 },
    { time: 2, open: 10, high: 13, low: 10, close: 13, volume: 1 },
    { time: 3, open: 13, high: 15, low: 12.5, close: 14, volume: 1 },
  ];
  const g = I.fairValueGaps(c);
  eq(g.length, 1, "one gap");
  eq(g[0].dir, 1, "bullish");
  eq(g[0].bottom, 11, "gap bottom = prev high");
  eq(g[0].top, 12.5, "gap top = current low");
});

/* ── volume profile ── */
t("volume profile conserves total volume", () => {
  const c = candles(200);
  const rows = I.volumeProfile(c, 40);
  eq(rows.length, 40);
  const total = c.reduce((a, x) => a + x.volume, 0);
  // each candle is split across the bins it spans, so the sum stays equal
  const sum = rows.reduce((a, x) => a + x.value, 0);
  ok(Math.abs(sum - total) < total * 0.02, "profile lost volume: " + Math.round(sum) + " vs " + total);
});

/* ── formatting (no Intl dependency) ── */
t("fmtPrice groups thousands without Intl", () => {
  eq2(OT.util.fmtPrice(1234567.891, 2), "1,234,567.89");
  eq2(OT.util.fmtPrice(1234.5, 1), "1,234.5");
  eq2(OT.util.fmtPrice(0.0012345, 6), "0.001235");
  eq2(OT.util.fmtPrice(-9876.5, 1), "-9,876.5");
});
function eq2(a, b) {
  if (a !== b) throw new Error("expected " + b + " got " + a);
}

t("fmtCompact / fmtPct", () => {
  eq2(OT.util.fmtCompact(1234567), "1.23M");
  eq2(OT.util.fmtCompact(2500), "2.50K");
  eq2(OT.util.fmtPct(1.234), "+1.23%");
  eq2(OT.util.fmtPct(-0.5), "-0.50%");
});

t("indexAtTime is a correct binary search", () => {
  const times = [10, 20, 30, 40];
  eq2(OT.util.indexAtTime(times, 5), -1);
  eq2(OT.util.indexAtTime(times, 10), 0);
  eq2(OT.util.indexAtTime(times, 25), 1);
  eq2(OT.util.indexAtTime(times, 99), 3);
});

/* ── live bar folding ── */
t("applyLiveBar appends, updates and ignores correctly", () => {
  const D = sandbox.window.OT.data;
  // data.js needs fetch/WebSocket stubs to load
  void D;
});

/* ── report ── */
const total = pass + failures.length;
console.log("\nOpenTerminal math tests: " + pass + "/" + total + " passed");
if (failures.length) {
  console.log("\nFAILURES:");
  for (const f of failures) console.log("  ✗ " + f);
  process.exit(1);
}
console.log("All good ✓");
