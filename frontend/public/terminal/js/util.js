/* util.js — shared helpers. Global namespace: window.OT */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});

  /* ─────────────────────────── DOM ─────────────────────────── */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function el(tag, attrs, children) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        if (k === "class") n.className = attrs[k];
        else if (k === "text") n.textContent = attrs[k];
        else if (k === "html") n.innerHTML = attrs[k];
        else if (k.startsWith("on") && typeof attrs[k] === "function") n.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach((c) => n.appendChild(typeof c === "string" ? document.createTextNode(c) : c));
    return n;
  }

  /* ───────────────────────── storage ───────────────────────── */
  const NS = "ot.";
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(NS + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(NS + key, JSON.stringify(value));
      } catch (e) {
        /* quota / private mode — non-fatal */
      }
    },
    del(key) {
      try {
        localStorage.removeItem(NS + key);
      } catch (e) {}
    },
  };

  /* ─────────────────────────── format ──────────────────────── */
  function decimalsFor(price) {
    const a = Math.abs(price);
    if (!isFinite(a) || a === 0) return 2;
    if (a >= 10000) return 0;
    if (a >= 1000) return 1;
    if (a >= 100) return 2;
    if (a >= 1) return 3;
    if (a >= 0.01) return 5;
    if (a >= 0.0001) return 6;
    return 8;
  }
  /** Group digits manually — Intl/toLocaleString throws in some headless
      Chromium builds and on locked-down browsers. */
  function group(n) {
    const neg = n < 0;
    const parts = Math.abs(n).toFixed(0).split("");
    for (let i = parts.length - 3; i > 0; i -= 3) parts.splice(i, 0, ",");
    return (neg ? "-" : "") + parts.join("");
  }
  function toFixedSafe(n, d) {
    const s = n.toFixed(d);
    const [int, frac] = s.split(".");
    const grouped = group(parseFloat(int)) + (frac ? "." + frac : "");
    return n < 0 && parseFloat(int) === 0 ? "-" + grouped.replace(/^-/, "") : grouped;
  }
  function fmtPrice(price, dp) {
    if (price === null || price === undefined || !isFinite(price)) return "—";
    const d = dp === undefined ? decimalsFor(price) : dp;
    /* round-then-format: toFixed(2.35, 1) yields "2.3" because 2.35 is stored as
       2.34999…; going through 10^d first rounds the way a trader expects. */
    const f = Math.pow(10, d);
    const rounded = Math.round(price * f) / f;
    return toFixedSafe(rounded, d);
  }
  function fmtCompact(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return (n / 1e3).toFixed(2) + "K";
    return n.toFixed(a < 10 ? 2 : 0);
  }
  function fmtPct(x) {
    if (!isFinite(x)) return "—";
    const s = x >= 0 ? "+" : "";
    return s + x.toFixed(2) + "%";
  }
  function fmtTime(t, tf) {
    const d = new Date(t * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    const date = d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
    const time = pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
    return tf && tf.endsWith("d") ? date : date + " " + time;
  }
  function cls(n) {
    return n > 0 ? "up" : n < 0 ? "dn" : "flat";
  }

  /* ─────────────────────────── toast ───────────────────────── */
  function toast(msg, kind, ms) {
    const host = $("#toasts");
    if (!host) return;
    const n = el("div", { class: "toast " + (kind || ""), text: msg });
    host.appendChild(n);
    setTimeout(() => n.remove(), ms || 2600);
  }

  /* ─────────────────────────── misc ────────────────────────── */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const uid = () => Math.random().toString(36).slice(2, 10);
  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }
  function beep() {
    try {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      const ctx = beep._ctx || (beep._ctx = new Ctx());
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 880;
      g.gain.value = 0.05;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.12);
    } catch (e) {}
  }

  /* binary search: last index with arr[i].time <= t */
  function indexAtTime(times, t) {
    let lo = 0;
    let hi = times.length - 1;
    if (!times.length) return -1;
    if (t < times[0]) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (times[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  OT.util = {
    $, $$, el, store, decimalsFor, fmtPrice, fmtCompact, fmtPct, fmtTime, cls,
    toast, clamp, uid, debounce, beep, indexAtTime,
  };
})(window);
