/* indicators.js — pure math. No DOM, no chart lib. Fully unit-testable. */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});

  /* ─────────────────── primitives ─────────────────── */
  function sma(values, period) {
    const out = new Array(values.length).fill(null);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= period) sum -= values[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function ema(values, period) {
    const out = new Array(values.length).fill(null);
    if (values.length < period) return out;
    const k = 2 / (period + 1);
    let prev = 0;
    for (let i = 0; i < period; i++) prev += values[i];
    prev /= period;
    out[period - 1] = prev;
    for (let i = period; i < values.length; i++) {
      prev = values[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  /** Wilder smoothing (RSI / ATR / ADX) */
  function wilder(values, period) {
    const out = new Array(values.length).fill(null);
    if (values.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += values[i];
    let prev = sum / period;
    out[period - 1] = prev;
    for (let i = period; i < values.length; i++) {
      prev = (prev * (period - 1) + values[i]) / period;
      out[i] = prev;
    }
    return out;
  }

  function stdev(values, period) {
    const out = new Array(values.length).fill(null);
    for (let i = period - 1; i < values.length; i++) {
      let mean = 0;
      for (let j = i - period + 1; j <= i; j++) mean += values[j];
      mean /= period;
      let v = 0;
      for (let j = i - period + 1; j <= i; j++) v += (values[j] - mean) ** 2;
      out[i] = Math.sqrt(v / period);
    }
    return out;
  }

  /* ─────────────────── indicator catalogue ───────────────────
     Each entry: { id, label, group, params, calc(candles, params) -> series }
     series = { type: 'line'|'hist'|'band'|'area', series: [{key,color,data:[{time,value}]}] }
     ─────────────────────────────────────────────────────────── */

  const C = {
    blue: "#4c9aff",
    amber: "#f0a92b",
    violet: "#b48bff",
    teal: "#26c6b0",
    pink: "#ff7aa8",
    gray: "#8b9bb0",
    red: "#ef5350",
    green: "#26a69a",
  };

  function closeArr(cs) {
    return cs.map((c) => c.close);
  }

  const INDICATORS = {
    /* ── overlays on price ── */
    ema: {
      id: "ema", label: "EMA", group: "overlay", title: "EMA(20) / EMA(50)",
      calc(cs, p) {
        p = p || {};
        const fast = p.fast || 20;
        const slow = p.slow || 50;
        const cl = closeArr(cs);
        return [
          { key: "ema" + fast, title: "EMA " + fast, color: C.blue, data: zipTime(cs, ema(cl, fast)) },
          { key: "ema" + slow, title: "EMA " + slow, color: C.amber, data: zipTime(cs, ema(cl, slow)) },
        ];
      },
    },
    sma: {
      id: "sma", label: "SMA", group: "overlay", title: "SMA(20) / SMA(200)",
      calc(cs) {
        const cl = closeArr(cs);
        return [
          { key: "sma20", title: "SMA 20", color: C.violet, data: zipTime(cs, sma(cl, 20)) },
          { key: "sma200", title: "SMA 200", color: C.gray, data: zipTime(cs, sma(cl, 200)) },
        ];
      },
    },
    bb: {
      id: "bb", label: "Bollinger", group: "overlay", title: "Bollinger(20,2)",
      calc(cs) {
        const cl = closeArr(cs);
        const mid = sma(cl, 20);
        const sd = stdev(cl, 20);
        return [
          { key: "bbu", title: "BB upper", color: C.gray, data: zipTime(cs, mid.map((m, i) => (m === null || sd[i] === null ? null : m + 2 * sd[i]))) },
          { key: "bbm", title: "BB basis", color: C.blue, data: zipTime(cs, mid) },
          { key: "bbl", title: "BB lower", color: C.gray, data: zipTime(cs, mid.map((m, i) => (m === null || sd[i] === null ? null : m - 2 * sd[i]))) },
        ];
      },
    },
    vwap: {
      id: "vwap", label: "VWAP", group: "overlay", title: "Session VWAP",
      calc(cs) {
        const out = new Array(cs.length).fill(null);
        let pv = 0, vv = 0, day = null;
        for (let i = 0; i < cs.length; i++) {
          const c = cs[i];
          const d = Math.floor(c.time / 86400);
          if (day === null || d !== day) { pv = 0; vv = 0; day = d; }
          const tp = (c.high + c.low + c.close) / 3;
          pv += tp * (c.volume || 0);
          vv += c.volume || 0;
          out[i] = vv > 0 ? pv / vv : c.close;
        }
        return [{ key: "vwap", title: "VWAP", color: C.pink, data: zipTime(cs, out) }];
      },
    },
    donchian: {
      id: "donchian", label: "Donchian", group: "overlay", title: "Donchian(20)",
      calc(cs) {
        const n = 20;
        const hi = new Array(cs.length).fill(null);
        const lo = new Array(cs.length).fill(null);
        for (let i = n - 1; i < cs.length; i++) {
          let h = -Infinity, l = Infinity;
          for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, cs[j].high); l = Math.min(l, cs[j].low); }
          hi[i] = h; lo[i] = l;
        }
        return [
          { key: "dch", title: "Donchian hi", color: C.gray, data: zipTime(cs, hi) },
          { key: "dcl", title: "Donchian lo", color: C.gray, data: zipTime(cs, lo) },
        ];
      },
    },

    /* ── oscillators in their own pane ── */
    volume: {
      id: "volume", label: "Volume", group: "osc", title: "Volume",
      calc(cs) {
        return [{
          key: "vol", title: "Volume", color: C.gray, kind: "hist",
          data: cs.map((c, i) => ({
            time: c.time,
            value: c.volume || 0,
            color: i > 0 && c.close >= cs[i - 1].close ? "rgba(38,166,154,.55)" : "rgba(239,83,80,.55)",
          })),
        }];
      },
    },
    rsi: {
      id: "rsi", label: "RSI", group: "osc", title: "RSI(14)", scale: [0, 100], levels: [30, 70],
      calc(cs) {
        const cl = closeArr(cs);
        const gains = [], losses = [];
        for (let i = 0; i < cl.length; i++) {
          const d = i === 0 ? 0 : cl[i] - cl[i - 1];
          gains.push(Math.max(d, 0));
          losses.push(Math.max(-d, 0));
        }
        const ag = wilder(gains, 14);
        const al = wilder(losses, 14);
        const out = cl.map((_, i) => {
          if (ag[i] === null || al[i] === null) return null;
          if (al[i] === 0) return 100;
          const rs = ag[i] / al[i];
          return 100 - 100 / (1 + rs);
        });
        return [{ key: "rsi", title: "RSI 14", color: C.violet, data: zipTime(cs, out) }];
      },
    },
    macd: {
      id: "macd", label: "MACD", group: "osc", title: "MACD(12,26,9)",
      calc(cs) {
        const cl = closeArr(cs);
        const f = ema(cl, 12), s = ema(cl, 26);
        const macd = cl.map((_, i) => (f[i] === null || s[i] === null ? null : f[i] - s[i]));
        const valid = macd.filter((v) => v !== null);
        const sigArr = ema(valid, 9);
        const sig = new Array(cl.length).fill(null);
        let k = 0;
        for (let i = 0; i < cl.length; i++) if (macd[i] !== null) sig[i] = sigArr[k++];
        const hist = macd.map((m, i) => (m === null || sig[i] === null ? null : m - sig[i]));
        return [
          { key: "macdhist", title: "Hist", color: C.gray, kind: "hist", data: zipTime(cs, hist).map((d) => ({ time: d.time, value: d.value, color: d.value >= 0 ? "rgba(38,166,154,.5)" : "rgba(239,83,80,.5)" })) },
          { key: "macd", title: "MACD", color: C.blue, data: zipTime(cs, macd) },
          { key: "signal", title: "Signal", color: C.amber, data: zipTime(cs, sig) },
        ];
      },
    },
    stoch: {
      id: "stoch", label: "Stochastic", group: "osc", title: "Stoch(14,3)", scale: [0, 100], levels: [20, 80],
      calc(cs) {
        const kRaw = cs.map((c, i) => {
          if (i < 13) return null;
          let h = -Infinity, l = Infinity;
          for (let j = i - 13; j <= i; j++) { h = Math.max(h, cs[j].high); l = Math.min(l, cs[j].low); }
          return h === l ? 50 : ((c.close - l) / (h - l)) * 100;
        });
        const valid = kRaw.filter((v) => v !== null);
        const dArr = sma(valid, 3);
        const d = new Array(cs.length).fill(null);
        let k = 0;
        for (let i = 0; i < cs.length; i++) if (kRaw[i] !== null) d[i] = dArr[k++];
        return [
          { key: "k", title: "%K", color: C.blue, data: zipTime(cs, kRaw) },
          { key: "d", title: "%D", color: C.amber, data: zipTime(cs, d) },
        ];
      },
    },
    atr: {
      id: "atr", label: "ATR", group: "osc", title: "ATR(14)",
      calc(cs) {
        const tr = cs.map((c, i) => {
          if (i === 0) return c.high - c.low;
          const pc = cs[i - 1].close;
          return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
        });
        return [{ key: "atr", title: "ATR 14", color: C.teal, data: zipTime(cs, wilder(tr, 14)) }];
      },
    },
    obv: {
      id: "obv", label: "OBV", group: "osc", title: "On-Balance Volume",
      calc(cs) {
        let acc = 0;
        const out = cs.map((c, i) => {
          if (i > 0) acc += c.close > cs[i - 1].close ? c.volume || 0 : c.close < cs[i - 1].close ? -(c.volume || 0) : 0;
          return acc;
        });
        return [{ key: "obv", title: "OBV", color: C.pink, data: zipTime(cs, out) }];
      },
    },
  };

  function zipTime(cs, values) {
    const out = [];
    for (let i = 0; i < cs.length; i++) {
      if (values[i] === null || values[i] === undefined || !isFinite(values[i])) continue;
      out.push({ time: cs[i].time, value: values[i] });
    }
    return out;
  }

  /* ─────────────────── smart-money structure ───────────────────
     Non-repainting: swings confirmed only after 3 right-hand bars closed.
     Same rule the Python engine in backend/app/analysis/structure.py uses.
     ─────────────────────────────────────────────────────────────── */
  function swings(cs, left, right) {
    const L = left || 3, R = right || 3;
    const out = [];
    for (let i = L; i < cs.length - R; i++) {
      const hi = cs[i].high;
      const lo = cs[i].low;
      let isHigh = true, isLow = true;
      for (let j = i - L; j <= i + R; j++) {
        if (j === i) continue;
        /* Tie rule: a bar left of us must be *below* us (a plateau's earlier bar
           beats us), but a bar to the right only disqualifies us if it is
           strictly higher. Consequence: the LAST bar of a flat top/bottom becomes
           the swing, which is the level a trader would actually draw — and it
           stays non-repainting because it is decided by closed bars only. */
        if (j < i) {
          if (cs[j].high >= hi) isHigh = false;
          if (cs[j].low <= lo) isLow = false;
        } else {
          if (cs[j].high > hi) isHigh = false;
          if (cs[j].low < lo) isLow = false;
        }
        if (!isHigh && !isLow) break;
      }
      if (isHigh) out.push({ type: "H", i, price: hi, confirmAt: i + R });
      if (isLow) out.push({ type: "L", i, price: lo, confirmAt: i + R });
    }
    return out;
  }

  /** Break of structure / change of character on closed candles. */
  function structure(cs, left, right) {
    const sw = swings(cs, left, right);
    const events = [];
    let lastHigh = null, lastLow = null, trend = 0;
    for (let i = 0; i < cs.length; i++) {
      // only swings confirmed by this bar can be broken by it
      for (const s of sw) if (s.confirmAt === i) { if (s.type === "H") lastHigh = s; else lastLow = s; }
      if (lastHigh && cs[i].close > lastHigh.price) {
        const prevTrend = trend;
        trend = 1;
        events.push({ i, time: cs[i].time, price: lastHigh.price, kind: prevTrend === -1 ? "CHoCH" : "BOS", dir: 1 });
        lastHigh = null;
      } else if (lastLow && cs[i].close < lastLow.price) {
        const prevTrend = trend;
        trend = -1;
        events.push({ i, time: cs[i].time, price: lastLow.price, kind: prevTrend === 1 ? "CHoCH" : "BOS", dir: -1 });
        lastLow = null;
      }
    }
    return { swings: sw, events, trend };
  }

  /* ─────────────────── order blocks + fair value gaps ─────────────────── */
  function fairValueGaps(cs) {
    const out = [];
    for (let i = 2; i < cs.length; i++) {
      const a = cs[i - 2], c = cs[i];
      if (c.low > a.high) out.push({ i, top: c.low, bottom: a.high, dir: 1, time: c.time, filled: false });
      else if (c.high < a.low) out.push({ i, top: a.low, bottom: c.high, dir: -1, time: c.time, filled: false });
    }
    return out;
  }

  function orderBlocks(cs, events, lookback) {
    const lb = lookback || 40;
    const out = [];
    for (const ev of events) {
      // the impulse leg: last opposite-colour candle before the break
      for (let j = ev.i - 1; j >= Math.max(0, ev.i - lb); j--) {
        const c = cs[j];
        const bullishCandle = c.close >= c.open;
        if ((ev.dir === 1 && !bullishCandle) || (ev.dir === -1 && bullishCandle)) {
          out.push({ i: j, time: c.time, top: c.high, bottom: c.low, dir: ev.dir, kind: ev.kind });
          break;
        }
      }
    }
    return out;
  }

  /* ─────────────────── volume profile ─────────────────── */
  function volumeProfile(cs, bins) {
    const n = bins || 40;
    if (!cs.length) return [];
    let hi = -Infinity, lo = Infinity;
    for (const c of cs) { hi = Math.max(hi, c.high); lo = Math.min(lo, c.low); }
    if (!isFinite(hi) || hi <= lo) return [];
    const step = (hi - lo) / n;
    const rows = new Array(n).fill(0);
    for (const c of cs) {
      const v = c.volume || 0;
      const a = Math.max(0, Math.min(n - 1, Math.floor((c.low - lo) / step)));
      const b = Math.max(0, Math.min(n - 1, Math.floor((c.high - lo) / step)));
      const w = v / (b - a + 1);
      for (let k = a; k <= b; k++) rows[k] += w;
    }
    return rows.map((v, k) => ({ price: lo + step * (k + 0.5), value: v }));
  }

  OT.indicators = { sma, ema, wilder, stdev, INDICATORS, swings, structure, fairValueGaps, orderBlocks, volumeProfile, zipTime };
})(window);
