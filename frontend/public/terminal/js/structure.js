/* structure.js — market structure (BOS / CHoCH), order blocks and fair value gaps
   drawn from the same non-repainting rules as the Python engine in this repo
   (backend/app/analysis/structure.py): a swing is only confirmed after N closed
   bars to its right, and a break only counts on a CLOSED candle. */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});
  const U = OT.util;

  const S = { on: false, blocks: false, fvg: false, swings: false };

  function toggle(pane, which) {
    if (which === "all") {
      S.on = !S.on;
      if (!S.on) { S.blocks = false; S.fvg = false; S.swings = false; }
      else { S.blocks = true; }
    } else {
      S[which] = !S[which];
      S.on = S.blocks || S.fvg || S.swings;
    }
    if (pane) { recompute(pane); if (pane.overlay._redraw) pane.overlay._redraw(); }
    if (OT.ui) OT.ui.refreshIndicatorUi();
  }

  /* Caches the computed structure for a pane so the overlay can paint it cheaply. */
  function recompute(pane) {
    if (!pane.candles.length) return;
    const c = pane.candles;
    if (!S.on) { pane.struct = null; return; }
    const st = OT.indicators.structure(c, 3, 3);
    const blocks = S.blocks ? OT.indicators.orderBlocks(c, st.events, 30) : [];
    const fvgs = S.fvg ? OT.indicators.fairValueGaps(c).slice(-24) : [];
    pane.struct = { events: st.events.slice(-12), blocks: blocks.slice(-10), fvgs, swings: S.swings ? st.swings.slice(-16) : [] };
  }

  /* ───────── painter (called from draw.js redraw) ───────── */
  function paint(pane, ctx, helpers) {
    const st = pane.struct;
    if (!S.on || !st) return;
    const { toXY, paneH, paneW, line, label, hexA } = helpers;
    const { candle } = pane;

    // ── fair value gaps (unfilled only) ──
    for (const g of st.fvgs) {
      if (g.filled) continue;
      // mark as filled if price traded back through it since
      let filled = false;
      for (let i = g.i + 1; i < pane.candles.length; i++) {
        if (g.dir === 1 && pane.candles[i].low <= g.bottom) { filled = true; break; }
        if (g.dir === -1 && pane.candles[i].high >= g.top) { filled = true; break; }
      }
      if (filled) continue;
      const yTop = candle.priceToCoordinate(g.top);
      const yBot = candle.priceToCoordinate(g.bottom);
      if (yTop === null || yBot === null) continue;
      const xStart = pane.chart.timeScale().timeToCoordinate(g.time);
      const xEnd = paneW;
      if (xStart === null) continue;
      ctx.save();
      ctx.fillStyle = g.dir === 1 ? "rgba(38,166,154,.13)" : "rgba(239,83,80,.13)";
      ctx.fillRect(xStart, Math.min(yTop, yBot), xEnd - xStart, Math.abs(yBot - yTop));
      ctx.restore();
    }

    // ── order blocks ──
    for (const b of st.blocks) {
      let mitigated = false;
      for (let i = b.i + 4; i < pane.candles.length; i++) {
        if (b.dir === 1 && pane.candles[i].low <= b.bottom) { mitigated = true; break; }
        if (b.dir === -1 && pane.candles[i].high >= b.top) { mitigated = true; break; }
      }
      if (mitigated) continue;
      const yTop = candle.priceToCoordinate(b.top);
      const yBot = candle.priceToCoordinate(b.bottom);
      if (yTop === null || yBot === null) continue;
      const x0 = pane.chart.timeScale().timeToCoordinate(b.time);
      if (x0 === null) continue;
      ctx.save();
      ctx.fillStyle = b.dir === 1 ? "rgba(38,166,154,.20)" : "rgba(239,83,80,.20)";
      ctx.strokeStyle = b.dir === 1 ? "rgba(38,166,154,.55)" : "rgba(239,83,80,.55)";
      ctx.lineWidth = 1;
      const y = Math.min(yTop, yBot);
      const h = Math.max(2, Math.abs(yBot - yTop));
      ctx.fillRect(x0, y, paneW - x0, h);
      ctx.strokeRect(x0, y, paneW - x0, h);
      ctx.restore();
      label(x0 + 4, y - 2, b.dir === 1 ? "OB ▲" : "OB ▼", b.dir === 1 ? "#3ddc97" : "#ff7a76");
    }

    // ── BOS / CHoCH lines ──
    for (const ev of st.events) {
      const y = candle.priceToCoordinate(ev.price);
      const x = pane.chart.timeScale().timeToCoordinate(ev.time);
      if (y === null || x === null) continue;
      const col = ev.kind === "CHoCH" ? "#f0a92b" : ev.dir === 1 ? "#26a69a" : "#ef5350";
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(Math.max(0, x - 90), y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.restore();
      label(x - 88, y - 3, ev.kind + (ev.dir === 1 ? " ↑" : " ↓"), col);
    }

    // ── swing dots ──
    for (const sw of st.swings) {
      const p = toXY({ time: pane.candles[sw.i].time, price: sw.price });
      if (!p) continue;
      ctx.save();
      ctx.fillStyle = sw.type === "H" ? "rgba(239,83,80,.85)" : "rgba(38,166,154,.85)";
      ctx.beginPath();
      ctx.arc(p.x, p.y + (sw.type === "H" ? -5 : 5), 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    void paneH;
    void line;
    void hexA;
  }

  OT.structure = { S, toggle, recompute, paint };
})(window);
