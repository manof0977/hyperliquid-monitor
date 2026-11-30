/* pane.js — one chart pane: candles + real oscillator panes + drawing overlay.
   Built on lightweight-charts v5 (native multi-pane). */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});
  const U = OT.util;
  const D = OT.data;

  const LWC = global.LightweightCharts;
  const THEME = {
    dark: {
      layout: { background: { type: "solid", color: "#0b0e13" }, textColor: "#a7b4c6", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: "rgba(255,255,255,.045)" }, horzLines: { color: "rgba(255,255,255,.045)" } },
      rightPriceScale: { borderColor: "#1f2937", scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderColor: "#1f2937", timeVisible: true, secondsVisible: false, rightOffset: 6 },
      crosshair: { mode: 0, vertLine: { color: "#5d6b7f", width: 1, style: 2, labelBackgroundColor: "#1d2733" }, horzLine: { color: "#5d6b7f", width: 1, style: 2, labelBackgroundColor: "#1d2733" } },
    },
    light: {
      layout: { background: { type: "solid", color: "#ffffff" }, textColor: "#4d5c70", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: "rgba(16,24,38,.055)" }, horzLines: { color: "rgba(16,24,38,.055)" } },
      rightPriceScale: { borderColor: "#dbe2ec", scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderColor: "#dbe2ec", timeVisible: true, secondsVisible: false, rightOffset: 6 },
      crosshair: { mode: 0, vertLine: { color: "#8794a8", width: 1, style: 2, labelBackgroundColor: "#e3e9f1" }, horzLine: { color: "#8794a8", width: 1, style: 2, labelBackgroundColor: "#e3e9f1" } },
    },
  };
  const LOCALIZATION = { locale: "en-US", dateFormat: "yyyy-MM-dd" };

  let paneSeq = 0;

  function createPane(host, opts) {
    const id = ++paneSeq;
    const root = U.el("div", { class: "pane" });
    root.dataset.pane = id;
    const body = U.el("div", { class: "body", style: "position:absolute;inset:0" });
    root.appendChild(body);

    const hud = U.el("div", { class: "pane-hud" });
    hud.innerHTML =
      '<span class="pane-sym">—</span><span class="pane-tf"></span>' +
      '<span class="pane-px">—</span><span class="pane-chg"></span>' +
      '<div class="pane-ohlc"></div>';
    root.appendChild(hud);

    const closeBtn = U.el("button", { class: "btn icon pane-close", title: "Close pane", text: "✕" });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (OT.charts) OT.charts.closePane(pane);
    });
    root.appendChild(closeBtn);

    const overlay = U.el("canvas", { class: "draw-layer tool-cursor" });
    body.appendChild(overlay);

    const chart = LWC.createChart(body, Object.assign({ autoSize: true }, THEME.dark, { localization: LOCALIZATION }));
    const candle = chart.addSeries(LWC.CandlestickSeries, {
      upColor: "#26a69a",
      downColor: "#ef5350",
      borderUpColor: "#26a69a",
      borderDownColor: "#ef5350",
      wickUpColor: "#26a69a",
      wickDownColor: "#ef5350",
      priceLineVisible: true,
      priceLineColor: "#4c9aff",
      lastValueVisible: true,
    });

    /* The volume series is created lazily: an invisible series would still make
       lightweight-charts reserve a pane, leaving dead space under the chart. */
    let volumeSeries = null;

    const pane = {
      id: id, chart: chart, body: body, hud: hud, overlay: overlay, root: root,
      candle: candle,
      get volumeSeries() { return volumeSeries; },
      set volumeSeries(v) { volumeSeries = v; },
      LWC: LWC,
      sym: opts.sym || "BTCUSDT",
      tf: opts.tf || "1h",
      candles: [],
      indicators: [], // {instId, defId, title, osc, series[], paneIndex}
      oscCount: 0,
      alive: true,
      data() { return this.candles; },
      _hudRefs: {
        sym: hud.querySelector(".pane-sym"),
        tf: hud.querySelector(".pane-tf"),
        px: hud.querySelector(".pane-px"),
        chg: hud.querySelector(".pane-chg"),
        ohlc: hud.querySelector(".pane-ohlc"),
      },
    };

    const existing = U.$("#empty-state");
    if (existing) existing.classList.add("hidden");
    host.appendChild(root);

    root.addEventListener("pointerdown", () => OT.charts && OT.charts.focusPane(pane), true);

    chart.subscribeCrosshairMove((param) => {
      const ref = pane._hudRefs;
      if (!param || !param.time || !param.seriesData) {
        updateHudFromCandle(pane, pane.candles[pane.candles.length - 1]);
        return;
      }
      const d = param.seriesData.get(candle);
      if (d) {
        const idx = U.indexAtTime(pane.candles.map((c) => c.time), param.time);
        const c = pane.candles[idx];
        const prev = pane.candles[idx - 1];
        ref.ohlc.innerHTML =
          "<b>O</b> " + U.fmtPrice(d.open) + " <b>H</b> " + U.fmtPrice(d.high) +
          " <b>L</b> " + U.fmtPrice(d.low) + " <b>C</b> " + U.fmtPrice(d.close) +
          (c ? " <b>V</b> " + U.fmtCompact(c.volume) : "") +
          (prev ? " <b>Δ</b> " + U.fmtPct(((d.close - prev.close) / prev.close) * 100) : "");
        ref.px.textContent = U.fmtPrice(d.close);
        ref.px.className = "pane-px " + (prev ? U.cls(d.close - prev.close) : "");
        if (OT.charts) OT.charts.broadcastCrosshair(pane, param.time, param.logical);
      } else {
        updateHudFromCandle(pane, pane.candles[pane.candles.length - 1]);
      }
    });

    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range && OT.charts && OT.charts.onRangeChange) OT.charts.onRangeChange(pane, range);
    });

    setTimeout(() => OT.draw && OT.draw.attach(pane), 0);
    return pane;
  }

  function setSymbol(pane, sym) {
    pane.sym = sym;
    pane._hudRefs.sym.textContent = displaySym(sym);
    pane._hudRefs.tf.textContent = pane.tf;
    if (pane.overlay._redraw) setTimeout(() => pane.overlay._redraw(), 0);
  }

  const displaySym = (sym) => sym;

  function updateHudFromCandle(pane, c) {
    const ref = pane._hudRefs;
    if (!c) { ref.px.textContent = "—"; ref.chg.textContent = ""; return; }
    ref.px.textContent = U.fmtPrice(c.close);
    ref.px.className = "pane-px " + U.cls(c.close - c.open);
    ref.chg.textContent = U.fmtPct(((c.close - c.open) / c.open) * 100);
    ref.chg.className = "pane-chg " + U.cls(c.close - c.open);
    ref.ohlc.innerHTML =
      "<b>O</b> " + U.fmtPrice(c.open) + " <b>H</b> " + U.fmtPrice(c.high) +
      " <b>L</b> " + U.fmtPrice(c.low) + " <b>C</b> " + U.fmtPrice(c.close) +
      " <b>V</b> " + U.fmtCompact(c.volume);
  }

  async function loadCandles(pane) {
    const sym = pane.feedSym || D.resolveSymbol(pane.sym).feed;
    if (!sym) return;
    setLoading(pane, true);
    try {
      const cs = await D.fetchCandles(sym, pane.tf, 1000);
      if (!pane.alive) return;
      pane.candles = cs;
      pane.candle.setData(cs);
      setDemoBadge(pane, false);
      renderVolume(pane);
      renderIndicators(pane);
      if (pane.overlay._redraw) pane.overlay._redraw();
      updateHudFromCandle(pane, cs[cs.length - 1]);
      pane.chart.timeScale().fitContent();
      if (OT.charts) {
        OT.charts.updateStatus();
        if (pane === OT.charts.S.focused) OT.charts.updateSession(pane);
      }
      refreshLegend(pane);
    } catch (e) {
      // Exchange unreachable (regional block / offline / outage): never leave a
      // blank chart, but make it unmistakable that the data is synthetic.
      if (!pane.candles.length) {
        const demo = D.syntheticCandles(sym, pane.tf, 800);
        pane.candles = demo;
        pane.candle.setData(demo);
        pane.chart.timeScale().fitContent();
        updateHudFromCandle(pane, demo[demo.length - 1]);
        renderIndicators(pane);
        if (OT.charts) { OT.charts.setFeed("demo data (exchange unreachable)", "err"); OT.charts.updateSession(pane); }
        log("exchange unreachable — showing synthetic demo candles", "err");
        setDemoBadge(pane, true);
      } else {
        setError(pane, "Refresh failed: " + e.message);
      }
    } finally {
      setLoading(pane, false);
    }
  }

  function setDemoBadge(pane, on) {
    let b = pane.hud.querySelector(".demo-badge");
    if (on && !b) {
      b = U.el("span", { class: "demo-badge", text: "DEMO DATA" });
      pane.hud.appendChild(b);
    } else if (!on && b) {
      b.remove();
    }
  }

  function setLoading(pane, on) {
    if (on) {
      pane._hudRefs.chg.textContent = "loading…";
      pane._hudRefs.chg.className = "pane-chg flat";
    }
  }
  function setError(pane, msg) {
    pane._hudRefs.chg.textContent = msg;
    pane._hudRefs.chg.className = "pane-chg dn";
    log(msg, "err");
  }
  function log(msg, kind) {
    if (OT.ui && OT.ui.log) OT.ui.log(msg, kind);
  }

  /* ── live bar ── */
  function onLiveBar(pane, bar) {
    if (!pane.candles.length) return;
    const tfMs = D.TF[pane.tf] ? D.TF[pane.tf].ms : 3600e3;
    const res = D.applyLiveBar(pane.candles, bar, tfMs);
    if (res === "ignore") return;
    const last = pane.candles[pane.candles.length - 1];
    pane.candle.update(last);
    renderVolume(pane);
    renderIndicators(pane);
    updateHudFromCandle(pane, last);
    if (OT.structure && OT.structure.S.on) OT.structure.recompute(pane);
    if (pane.overlay._redraw) pane.overlay._redraw();
    if (OT.alerts) OT.alerts.check(pane.sym, last.close);
  }

  function renderVolume(pane) {
    const want = pane.indicators.some((i) => i.defId === "volume");

    // create on demand — an invisible series would still reserve a pane
    if (want && !pane.volumeSeries) {
      const idx = pane.chart.panes().length;
      pane.volumeSeries = pane.chart.addSeries(
        pane.LWC.HistogramSeries,
        { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false, priceScaleId: "" },
        idx
      );
    }
    if (!want) {
      if (pane.volumeSeries) {
        try { pane.chart.removeSeries(pane.volumeSeries); } catch (e) {}
        pane.volumeSeries = null;
        relayoutOscPanes(pane);
      }
      return;
    }
    if (!pane.volumeSeries) return;
    pane.volumeSeries.setData(
      pane.candles.map((c, i) => ({
        time: c.time,
        value: c.volume || 0,
        color: i > 0 && c.close >= pane.candles[i - 1].close ? "rgba(38,166,154,.38)" : "rgba(239,83,80,.38)",
      }))
    );
    relayoutOscPanes(pane);
  }

  /* ── indicators ── */
  function addIndicator(pane, defId) {
    const def = OT.indicators.INDICATORS[defId];
    if (!def) return;
    if (pane.indicators.some((i) => i.defId === defId)) {
      U.toast(def.label + " already on this chart");
      return;
    }
    const inst = {
      instId: U.uid(), defId: defId, title: def.title,
      osc: def.group === "osc" && defId !== "volume",
      series: [], paneIndex: 0,
    };
    pane.indicators.push(inst);
    renderIndicators(pane);
    if (OT.ui) OT.ui.refreshIndicatorUi();
  }

  function removeIndicator(pane, instId) {
    const inst = pane.indicators.find((i) => i.instId === instId);
    if (!inst) return;
    (inst.series || []).forEach((s) => {
      try { pane.chart.removeSeries(s); } catch (e) {}
    });
    pane.indicators = pane.indicators.filter((i) => i.instId !== instId);
    // v5: oscillator panes collapse on their own once empty, but sizes drift —
    // re-lay the panes so the price chart takes the freed space back.
    relayoutOscPanes(pane);
    renderVolume(pane);
    renderIndicators(pane);
    if (OT.ui) OT.ui.refreshIndicatorUi();
  }

  /** Give every oscillator pane a fixed, readable height (v5 setHeight). */
  function relayoutOscPanes(pane) {
    try {
      const panes = pane.chart.panes();
      if (panes.length <= 1) return;
      const total = pane.body.clientHeight || 600;
      for (let i = 1; i < panes.length; i++) {
        const h = Math.max(70, Math.round(total * 0.15));
        if (panes[i].setHeight) panes[i].setHeight(h);
      }
    } catch (e) {
      /* sizing is cosmetic — never break charting over it */
    }
  }

  function renderIndicators(pane) {
    if (!pane.indicators.length) return;
    for (const inst of pane.indicators) {
      const def = OT.indicators.INDICATORS[inst.defId];
      if (!def) continue;
      let out;
      try {
        out = def.calc(pane.candles, def.params);
      } catch (e) {
        continue;
      }
      const osc = inst.osc;
      const paneIndex = osc ? ensureOscPane(pane, inst) : 0;
      while ((inst.series || []).length < out.length) {
        const meta = out[inst.series.length];
        let s;
        const opts = {
          priceLineVisible: false,
          lastValueVisible: true,
          priceScaleId: osc ? "right" : "",
          color: meta.color,
        };
        if (meta.kind === "hist") s = pane.chart.addSeries(pane.LWC.HistogramSeries, opts, paneIndex);
        else s = pane.chart.addSeries(pane.LWC.LineSeries, Object.assign({ lineWidth: 1.6 }, opts), paneIndex);
        inst.series.push(s);
      }
      out.forEach((meta, k) => {
        const s = inst.series[k];
        if (!s) return;
        try { s.setData(meta.data); } catch (e) {}
      });
      // scale hints for bounded oscillators
      if (def.scale) {
        try {
          const ps = inst.series[0] && inst.series[0].priceScale();
          if (ps && ps.applyOptions) ps.applyOptions({ autoScale: false });
        } catch (e) {}
      }
    }
    relayoutOscPanes(pane);
    refreshLegend(pane);
  }

  function ensureOscPane(pane, inst) {
    if (inst.paneIndex) return inst.paneIndex;
    try {
      const idx = pane.chart.panes().length;
      const newPane = pane.chart.addPane();
      void newPane;
      inst.paneIndex = idx;
      return idx;
    } catch (e) {
      // very old builds: fall back to a stacked scale on the price chart
      inst.paneIndex = 0;
      return 0;
    }
  }

  function refreshLegend(pane) {
    if (!OT.ui || !OT.ui.renderLegend) return;
    if (!pane.root.classList.contains("focused")) return;
    if (!pane.indicators.length) { OT.ui.renderLegend([]); return; }
    const rows = [];
    for (const inst of pane.indicators) {
      const def = OT.indicators.INDICATORS[inst.defId];
      if (!def) continue;
      let out;
      try { out = def.calc(pane.candles, def.params); } catch (e) { continue; }
      for (const meta of out) {
        const lastVal = meta.data.length ? meta.data[meta.data.length - 1].value : null;
        rows.push({ color: meta.color, title: meta.title, value: lastVal });
      }
    }
    OT.ui.renderLegend(rows);
  }

  /* ── theme ── */
  function applyTheme(pane, theme) {
    const t = THEME[theme === "light" ? "light" : "dark"];
    pane.chart.applyOptions({
      layout: t.layout,
      grid: t.grid,
      rightPriceScale: t.rightPriceScale,
      timeScale: t.timeScale,
      crosshair: t.crosshair,
    });
    if (pane.overlay._redraw) pane.overlay._redraw();
  }

  function destroy(pane) {
    pane.alive = false;
    try { pane.chart.remove(); } catch (e) {}
    pane.root.remove();
    if (OT.data) OT.data.unsubscribe(pane.sym, pane.sub);
  }

  OT.pane = {
    createPane, loadCandles, setSymbol, onLiveBar, addIndicator, removeIndicator,
    renderIndicators, renderVolume, refreshLegend, applyTheme, destroy, displaySym,
    updateHudFromCandle, log,
  };
})(window);
