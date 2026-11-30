/* data.js — market data. All public endpoints, no API keys.
   Crypto spot: Binance REST + WebSocket stream (works from anywhere).
   Hyperliquid: HL public info API for REST; live prices from the Binance
   feed of the same coin when available (HL perp ~= spot for our purposes),
   since HL's API does not send CORS headers to browsers. */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});
  const U = OT.util;

  const BINANCE = "https://api.binance.com";
  const HL = "https://api.hyperliquid.xyz";

  const TF = {
    "1m": { binance: "1m", ms: 60e3 },
    "5m": { binance: "5m", ms: 300e3 },
    "15m": { binance: "15m", ms: 900e3 },
    "1h": { binance: "1h", ms: 3600e3 },
    "4h": { binance: "4h", ms: 14400e3 },
    "1d": { binance: "1d", ms: 86400e3 },
  };
  const TFS = Object.keys(TF);

  /* ───────────────────── symbols ───────────────────── */
  const FALLBACK = [
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT",
    "AVAXUSDT", "LINKUSDT", "TONUSDT", "SUIUSDT", "APTUSDT", "ARBUSDT", "OPUSDT",
    "LTCUSDT", "DOTUSDT", "NEARUSDT", "INJUSDT", "SEIUSDT", "TIAUSDT", "PEPEUSDT",
    "WIFUSDT", "BONKUSDT", "JUPUSDT", "ENAUSDT", "AAVEUSDT", "UNIUSDT", "FILUSDT",
    "ATOMUSDT", "TRXUSDT", "HBARUSDT", "ONDOUSDT", "WLDUSDT", "FETUSDT", "RUNEUSDT",
  ];

  const state = {
    symbols: FALLBACK.slice(),
    quotes: Object.create(null), // "BTCUSDT" -> {price, changePct}
    hlCoins: [],
  };

  /** Resolve user input to a feed symbol.
      "HL:HYPE" / "HYPE-PERP" → Hyperliquid perp (data pulled from the same coin's
      Binance spot feed, which is the closest free live proxy). */
  function resolveSymbol(userInput) {
    const raw = String(userInput || "").trim().toUpperCase();
    if (raw.startsWith("HL:")) {
      const coin = raw.slice(3).replace(/[^A-Z0-9]/g, "");
      return { kind: "hl", coin: coin, feed: coin + "USDT", label: "HL:" + coin };
    }
    const feed = binanceSymbol(raw);
    return { kind: "binance", coin: feed.replace(/USDT$/, ""), feed: feed, label: feed };
  }

  function binanceSymbol(userInput) {
    let s = String(userInput || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!s) return "";
    if (s.endsWith("USDT")) return s;
    if (s.endsWith("USD")) return s + "T";
    if (/^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|TON|SUI|APT|ARB|OP|LTC|DOT|NEAR|INJ|SEI|TIA|PEPE|WIF|BONK|JUP|ENA|AAVE|UNI|FIL|ATOM|TRX|HBAR|ONDO|WLD|FET|RUNE|HYPE)$/.test(s)) return s + "USDT";
    return s;
  }

  async function jget(url, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 12000);
    try {
      const r = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadExchangeSymbols() {
    try {
      const d = await jget(BINANCE + "/api/v3/exchangeInfo?permissions=SPOT", 15000);
      const list = (d.symbols || [])
        .filter((s) => s.status === "TRADING" && s.quoteAsset === "USDT" && s.isSpotTradingAllowed)
        .map((s) => s.symbol)
        .sort();
      if (list.length) state.symbols = list;
    } catch (e) {
      state.symbols = FALLBACK.slice();
    }
    return state.symbols;
  }

  async function loadHlCoins() {
    try {
      const d = await jget(HL + "/info", 12000, { type: "meta" });
      const coins = ((d && d.universe) || []).map((u) => u.name).filter(Boolean);
      state.hlCoins = coins;
    } catch (e) {
      state.hlCoins = ["BTC", "ETH", "SOL", "HYPE", "XRP", "DOGE", "SUI", "LINK", "AVAX", "BNB"];
    }
    return state.hlCoins;
  }

  /* ───────────────────── candles ───────────────────── */
  function normBinanceKlines(rows) {
    return rows.map((r) => ({
      time: Math.floor(r[0] / 1000),
      open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5],
    }));
  }

  async function fetchCandles(sym, tf, limit) {
    const t = TF[tf] ? tf : "1h";
    const n = Math.min(limit || 1000, 1000);
    const d = await jget(
      BINANCE + "/api/v3/klines?symbol=" + encodeURIComponent(sym) + "&interval=" + TF[t].binance + "&limit=" + n
    );
    if (!Array.isArray(d)) throw new Error("Bad kline response");
    return normBinanceKlines(d);
  }

  async function fetchQuotes(syms) {
    const d = await jget(BINANCE + "/api/v3/ticker/24hr?symbols=" + encodeURIComponent(JSON.stringify(syms)));
    const out = {};
    for (const r of d) out[r.symbol] = { price: +r.lastPrice, changePct: +r.priceChangePercent };
    return out;
  }

  /* ───────────────────── live websocket ───────────────────── */
  /* One stream per symbol; handles quote + live candle updates. */
  const streams = Object.create(null);
  const WS_BASE = "wss://stream.binance.com:9443/stream?streams=";

  function subscribe(sym, handlers) {
    if (streams[sym]) {
      streams[sym].handlers.push(handlers);
      if (streams[sym].quote) handlers.onQuote && handlers.onQuote(streams[sym].quote);
      return;
    }
    const entry = { handlers: [handlers], ws: null, quote: null, retry: 0, closed: false };
    streams[sym] = entry;

    const connect = () => {
      if (entry.closed) return;
      const lower = sym.toLowerCase();
      const url = WS_BASE + lower + "@trade/" + lower + "@kline_1m";
      let ws;
      try {
        ws = new WebSocket(url);
      } catch (e) {
        entry.retry++;
        setTimeout(connect, Math.min(30000, 800 * 2 ** entry.retry));
        return;
      }
      entry.ws = ws;
      ws.onopen = () => {
        entry.retry = 0;
        entry.handlers.forEach((h) => h.onStatus && h.onStatus("live"));
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        const d = msg && msg.data;
        if (!d) return;
        if (d.e === "trade") {
          entry.quote = { price: +d.p, changePct: entry.quote ? entry.quote.changePct : null };
          entry.handlers.forEach((h) => h.onQuote && h.onQuote(entry.quote));
        } else if (d.e === "kline" && d.k) {
          const k = d.k;
          const bar = {
            time: Math.floor(k.t / 1000),
            open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v,
            closed: !!k.x,
          };
          entry.handlers.forEach((h) => h.onBar && h.onBar(bar));
        }
      };
      ws.onclose = () => {
        entry.handlers.forEach((h) => h.onStatus && h.onStatus("reconnecting"));
        if (!entry.closed) {
          entry.retry++;
          setTimeout(connect, Math.min(30000, 800 * 2 ** entry.retry));
        }
      };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    };
    connect();
  }

  function unsubscribe(sym, handlers) {
    const entry = streams[sym];
    if (!entry) return;
    entry.handlers = entry.handlers.filter((h) => h !== handlers);
    if (!entry.handlers.length) {
      entry.closed = true;
      try { entry.ws && entry.ws.close(); } catch (e) {}
      delete streams[sym];
    }
  }

  /* ───────────────────── synthetic candle builder ─────────────────────
     Live ticks arrive as 1m bars. For higher timeframes we fold them into the
     forming bar so the last candle moves in real time. */
  function applyLiveBar(candles, bar, tfMs) {
    const bucket = Math.floor(bar.time / (tfMs / 1000)) * (tfMs / 1000);
    const last = candles[candles.length - 1];
    if (!last) {
      candles.push({ time: bucket, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume });
      return "append";
    }
    if (bucket > last.time) {
      candles.push({ time: bucket, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume });
      return "append";
    }
    if (bucket === last.time) {
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
      last.volume = Math.max(last.volume, bar.volume);
      return "update";
    }
    return "ignore"; // stale bucket (e.g. just after a fetch)
  }

  /* ───────────────── synthetic fallback ─────────────────
     Used ONLY when the exchange endpoint is unreachable (regional block, offline,
     exchange outage). Every bar is flagged so the UI can say so loudly. */
  function syntheticCandles(sym, tf, limit) {
    const step = (TF[tf] ? TF[tf].ms : 3600e3) / 1000;
    const n = limit || 500;
    const anchor = { BTCUSDT: 68000, ETHUSDT: 3300, SOLUSDT: 165, BNBUSDT: 590, XRPUSDT: 0.62,
      DOGEUSDT: 0.16, HYPEUSDT: 34, SUIUSDT: 3.6, LINKUSDT: 15.2, AVAXUSDT: 34 }[sym] || 100;
    let seed = 0;
    for (let i = 0; i < sym.length; i++) seed = (seed * 31 + sym.charCodeAt(i)) & 0x7fffffff;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const t0 = Math.floor(Date.now() / 1000 / step) * step - (n - 1) * step;
    const closes = [];
    let p = anchor;
    for (let i = 0; i < n; i++) {
      p *= 1 + (rnd() - 0.5) * 0.008 + Math.sin(i / 40) * 0.0006;
      closes.push(p);
    }
    const scale = anchor / closes[closes.length - 1];
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = closes[i] * scale;
      const o = i ? closes[i - 1] * scale : c * 0.999;
      out.push({
        time: t0 + i * step,
        open: +o.toFixed(6), high: +(Math.max(o, c) * (1 + rnd() * 0.0015)).toFixed(6),
        low: +(Math.min(o, c) * (1 - rnd() * 0.0015)).toFixed(6), close: +c.toFixed(6),
        volume: Math.round(400 + rnd() * 3600),
        synthetic: true,
      });
    }
    return out;
  }

  OT.data = {
    TF, TFS, state, FALLBACK, syntheticCandles,
    binanceSymbol, resolveSymbol, fetchCandles, fetchQuotes, loadExchangeSymbols, loadHlCoins,
    subscribe, unsubscribe, applyLiveBar, jget,
  };
})(window);
