/* charts.js — layout manager, crosshair/range sync, replay engine, status bar. */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});
  const U = OT.util;
  const D = OT.data;

  const S = {
    panes: [],
    focused: null,
    layout: 1,
    sync: true,
    globalSym: "BTCUSDT",
    globalTf: "1h",
    theme: "dark",
    replay: { active: false, playing: false, cutoff: 0, speed: 1000, timer: null, max: 0 },
    suppress: false,
  };

  const LAYOUTS = {
    1: { cls: "layout-1", n: 1 },
    2: { cls: "layout-2v", n: 2 },
    3: { cls: "layout-2h", n: 2 },
    4: { cls: "layout-4", n: 4 },
  };

  function host() { return U.$("#charts"); }

  /* ─────────────────────── create / destroy ─────────────────────── */
  function newPane(opts) {
    const pane = OT.pane.createPane(host(), opts);
    pane.feedSym = D.resolveSymbol(pane.sym).feed;
    pane.sub = {
      onQuote: (q) => onQuote(pane, q),
      onBar: (b) => OT.pane.onLiveBar(pane, b),
      onStatus: (st) => {
        if (st === "live" && pane === S.focused) setFeed("live");
        if (st === "reconnecting" && pane === S.focused) setFeed("reconnecting", "err");
      },
    };
    pane.feedSym = pane.feedSym || D.resolveSymbol(pane.sym).feed;
    D.subscribe(pane.feedSym, pane.sub);
    S.panes.push(pane);
    return pane;
  }

  function findPaneForSymbol(sym) {
    return S.panes.find((p) => p.sym === sym) || S.panes[0];
  }

  function onQuote(pane, q) {
    if (!q) return;
    const feed = pane.feedSym || pane.sym;
    D.state.quotes[feed] = q;
    if (OT.ui) OT.ui.refreshWatchRow(feed, q);
    // feed the "session close" cells for the focused pane
    if (pane === S.focused) {
      const last = pane.candles[pane.candles.length - 1];
      const ref = U.$("#q-c");
      if (ref && last) ref.textContent = U.fmtPrice(q.price);
      const prev = pane.candles[pane.candles.length - 2] || last;
      if (prev && prev.close) {
        const chg = U.$("#q-chg");
        const pct = ((q.price - prev.close) / prev.close) * 100;
        if (chg) { chg.textContent = U.fmtPct(pct); chg.className = U.cls(pct); }
      }
    }
  }
  void findPaneForSymbol;

  function closePane(pane) {
    if (S.panes.length <= 1) {
      U.toast("Last chart — opening a new one instead", "warn");
      reloadPane(pane);
      return;
    }
    OT.pane.destroy(pane);
    S.panes = S.panes.filter((p) => p !== pane);
    if (S.focused === pane) focusPane(S.panes[0]);
    applyLayoutClass();
    updateStatus();
  }

  function reloadPane(pane) {
    OT.pane.loadCandles(pane);
    OT.pane.setSymbol(pane, pane.sym);
  }

  /* ─────────────────────── layout ─────────────────────── */
  function setLayout(n, opts) {
    n = Math.max(1, Math.min(4, n));
    const want = LAYOUTS[n].n;
    S.layout = n;
    const h = host();

    // remove extra panes
    while (S.panes.length > want) {
      const p = S.panes.pop();
      OT.pane.destroy(p);
    }
    // add panes
    const defaults = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"];
    while (S.panes.length < want) {
      const idx = S.panes.length;
      const sym = opts && opts.fill ? S.globalSym : defaults[idx] || "BTCUSDT";
      const p = newPane({ sym: sym, tf: S.globalTf });
      p.feedSym = res.feed;
      p.chart.applyOptions({ attributionLogo: true });
      OT.pane.applyTheme(p, S.theme);
      OT.pane.loadCandles(p);
      if (idx === 0) focusPane(p);
    }
    void h;
    applyLayoutClass();
    if (!S.focused) focusPane(S.panes[0]);
    syncAllFrom(S.panes[0]);
    updateStatus();
    save();
  }

  function applyLayoutClass() {
    const h = host();
    h.className = "";
    const cls = S.panes.length === 1 ? "layout-1" : S.panes.length === 2 ? (S.layout === 3 ? "layout-2h" : "layout-2v") : "layout-4";
    h.classList.add(cls);
  }

  function focusPane(pane) {
    if (!pane || !pane.alive) return;
    S.focused = pane;
    S.panes.forEach((p) => p.root.classList.toggle("focused", p === pane));
    if (OT.ui) {
      OT.ui.setSymbolInput(pane.sym);
      OT.ui.setTfActive(pane.tf);
      OT.ui.renderObjects();
      OT.pane.refreshLegend(pane);
      OT.ui.refreshIndicatorUi();
    }
    updateStatus();
    updateSession(pane);
  }

  /** Session tile: last bar O/H/L/C + % vs previous close + summed volume. */
  function updateSession(pane) {
    const c = (pane || S.focused) && (pane || S.focused).candles;
    if (!c || !c.length) return;
    const last = c[c.length - 1];
    const prev = c.length > 1 ? c[c.length - 2] : null;
    setText("#q-o", U.fmtPrice(last.open));
    setText("#q-h", U.fmtPrice(last.high));
    setText("#q-l", U.fmtPrice(last.low));
    setText("#q-c", U.fmtPrice(last.close));
    setText("#q-vol", U.fmtCompact(c.reduce((a, x) => a + (x.volume || 0), 0)));
    if (prev && prev.close) {
      const pct = ((last.close - prev.close) / prev.close) * 100;
      const chg = U.$("#q-chg");
      if (chg) { chg.textContent = U.fmtPct(pct); chg.className = U.cls(pct); }
    }
  }

  function setText(sel, txt) {
    const n = U.$(sel);
    if (n) n.textContent = txt;
  }

  /* ─────────────────────── sync ─────────────────────── */
  function onRangeChange(pane, range) {
    if (!S.sync || S.suppress || pane !== S.focused) return;
    applyRangeToAll(range, pane);
  }

  function applyRangeToAll(range, from) {
    S.suppress = true;
    for (const p of S.panes) {
      if (p === from) continue;
      try { p.chart.timeScale().setVisibleLogicalRange(range); } catch (e) {}
    }
    S.suppress = false;
  }

  function broadcastCrosshair(pane, time, logical) {
    if (!S.sync) return;
    for (const p of S.panes) {
      if (p === fromPane(pane)) continue;
      try {
        if (time !== null && time !== undefined) {
          const idx = U.indexAtTime(p.candles.map((c) => c.time), time);
          const c = p.candles[idx];
          if (c) p.chart.setCrosshairPosition(c.close, time, p.candle);
          else p.chart.clearCrosshairPosition();
        } else {
          p.chart.clearCrosshairPosition();
        }
      } catch (e) {}
      void logical;
    }
  }
  function fromPane(p) { return p; }

  function syncAllFrom(pane) {
    if (!pane) return;
    const lr = pane.chart.timeScale().getVisibleLogicalRange();
    if (lr) applyRangeToAll(lr, pane);
  }

  /* ─────────────────────── symbol / timeframe ─────────────────────── */
  async function setSymbol(input, opts) {
    const res = D.resolveSymbol(input);
    if (!res || !res.feed) return;
    const sym = res.label;
    S.globalSym = sym;
    S.globalFeed = res.feed;
    const target = opts && opts.pane ? opts.pane : S.focused || S.panes[0];
    if (!target) {
      // no charts yet → create the first one
      const p = newPane({ sym: sym, tf: S.globalTf });
      p.feedSym = res.feed;
      OT.pane.applyTheme(p, S.theme);
      focusPane(p);
      await OT.pane.loadCandles(p);
      save();
      return;
    }
    D.unsubscribe(target.feedSym || target.sym, target.sub);
    target.feedSym = res.feed;
    OT.pane.setSymbol(target, sym);
    D.subscribe(res.feed, target.sub);
    await OT.pane.loadCandles(target);
    if (OT.ui) { OT.ui.setSymbolInput(sym); OT.ui.renderObjects(); OT.ui.refreshIndicatorUi(); }
    if (target === S.focused) {
      OT.pane.refreshLegend(target);
      updateSession(target);
    }
    updateStatus();
    save();
  }

  async function setTf(tf) {
    if (!D.TF[tf]) return;
    S.globalTf = tf;
    const target = S.focused || S.panes[0];
    if (!target) {
      await setSymbol(S.globalSym);
      return;
    }
    target.tf = tf;
    target._hudRefs.tf.textContent = tf;
    await OT.pane.loadCandles(target);
    if (OT.ui) { OT.ui.setTfActive(tf); OT.ui.renderObjects(); }
    if (OT.ui) OT.ui.refreshIndicatorUi();
    updateStatus();
    save();
  }

  /* ─────────────────────── replay ─────────────────────── */
  function replayEnter(idx) {
    const p = S.focused || S.panes[0];
    if (!p || !p.candles.length) { U.toast("Load a chart first", "warn"); return; }
    const R = S.replay;
    R.active = true;
    R.max = p.candles.length - 1;
    R.cutoff = idx === undefined ? Math.max(10, Math.floor(p.candles.length * 0.7)) : idx;
    R.activePane = p;
    renderReplay();
    const range = U.$("#rp-range");
    if (range) { range.max = String(R.max); range.value = String(R.cutoff); }
    updateReplayReadout();
    if (OT.ui) OT.ui.openModal("modal-replay");
  }

  function renderReplay() {
    const R = S.replay;
    if (!R.active || !R.activePane) return;
    const p = R.activePane;
    const slice = p.candles.slice(0, R.cutoff + 1);
    p.candle.setData(slice);
    p.replayCursor = slice.length ? slice[slice.length - 1].close : null;
    if (p.overlay && p.overlay._redraw) p.overlay._redraw();
  }

  function replaySet(idx) {
    const R = S.replay;
    if (!R.active) return;
    R.cutoff = U.clamp(idx, 10, R.max);
    renderReplay();
    updateReplayReadout();
    const range = U.$("#rp-range");
    if (range) range.value = String(R.cutoff);
  }

  function replayStep(d) {
    const R = S.replay;
    if (!R.active) { replayEnter(); return; }
    replaySet(R.cutoff + (d || 1));
  }

  function replayPlay(on) {
    const R = S.replay;
    if (!R.active) return;
    R.playing = on === undefined ? !R.playing : on;
    const btn = U.$("#rp-toggle");
    if (btn) btn.textContent = R.playing ? "⏸ Pause" : "▶ Play";
    clearInterval(R.timer);
    if (R.playing) {
      R.timer = setInterval(() => {
        if (R.cutoff >= R.max) { replayPlay(false); U.toast("Replay finished", "ok"); return; }
        replaySet(R.cutoff + 1);
      }, R.speed);
    }
  }

  function replayExit() {
    const R = S.replay;
    R.active = false;
    replayPlay(false);
    if (R.activePane) {
      OT.pane.loadCandles(R.activePane);
      R.activePane = null;
    }
    if (OT.ui) OT.ui.closeModal("modal-replay");
    updateReplayReadout();
  }

  function updateReplayReadout() {
    const R = S.replay;
    const out = U.$("#rp-readout");
    if (!out) return;
    if (!R.active) { out.textContent = "idle"; return; }
    const p = R.activePane;
    const c = p.candles[R.cutoff];
    out.textContent = (c ? U.fmtTime(c.time, p.tf) : "—") + "  ·  " + U.fmtPrice(c ? c.close : NaN);
    const st = U.$("#st-tf");
    void st;
  }

  function onSpace() {
    if (S.replay.active) replayPlay();
    else replayEnter();
  }

  /* ─────────────────────── theme ─────────────────────── */
  function setTheme(t) {
    S.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    S.panes.forEach((p) => OT.pane.applyTheme(p, t));
    U.store.set("theme", t);
  }

  /* ─────────────────────── status + persistence ─────────────────────── */
  function updateStatus() {
    const p = S.focused || S.panes[0];
    if (!p) return;
    setText("#st-symbol", p.sym);
    setText("#st-tf", p.tf);
    setText("#st-bars", p.candles.length + " bars");
    const q = D.state.quotes[p.feedSym || p.sym];
    setText("#st-latency", q && q.price ? "live · last " + U.fmtPrice(q.price) : "—");
  }

  function setFeed(text, kind) {
    const n = U.$("#feed-status");
    if (!n) return;
    n.textContent = text;
    n.className = "feed-status " + (kind || (text === "live" ? "live" : ""));
  }

  const save = U.debounce(() => {
    U.store.set("layout", S.layout);
    U.store.set("globalSym", S.globalSym);
    U.store.set("globalTf", S.globalTf);
    U.store.set("sync", S.sync);
    const flash = U.$("#st-saved");
    if (flash) {
      flash.textContent = "saved " + U.fmtTime(Math.floor(Date.now()/1000));
    }
  }, 400);

  /* ─────────────────────── tool cursor ─────────────────────── */
  function applyTool() {
    if (!OT.draw || !OT.draw.objState) return;
    const tool = OT.draw.objState.tool;
    S.panes.forEach((p) => {
      p.overlay.className = "draw-layer tool-" + tool;
      /* the overlay is always interactive: with the cursor tool it only *selects*
         existing drawings, which is what a trading chart should do by default. */
      p.overlay.style.pointerEvents = "auto";
      p.overlay.style.cursor = tool === "cursor" ? "default" : tool === "select" ? "default" : "crosshair";
      p.overlay._redraw && p.overlay._redraw();
    });
  }

  OT.charts = {
    S, LAYOUTS, boot, newPane, closePane, setLayout, focusPane, applyLayoutClass,
    setSymbol, setTf, setTheme, updateStatus, setFeed, applyTool, save,
    broadcastCrosshair, onRangeChange, syncAllFrom,
    replayEnter, replayPlay, replayExit, replayStep, replaySet, updateReplayReadout, onSpace,
    setText, updateSession,
  };

  /* ─────────────────────── boot ─────────────────────── */
  async function boot() {
    S.theme = U.store.get("theme", "dark");
    document.documentElement.setAttribute("data-theme", S.theme);

    const savedSym = U.store.get("globalSym", "BTCUSDT");
    const savedTf = U.store.get("globalTf", "1h");
    const savedLayout = U.store.get("layout", 1);
    S.globalSym = savedSym;
    S.globalTf = savedTf;

    if (OT.draw) { OT.draw.loadAll(); OT.draw.updateToolbar(); }

    // First pane
    const p = newPane({ sym: savedSym, tf: savedTf });
    OT.pane.applyTheme(p, S.theme);
    focusPane(p);
    setLayout(savedLayout || 1);
    await OT.pane.loadCandles(p);

    applyTool(); // enable the drawing overlay from the first frame

    // Kick off feed status
    setFeed("connecting…");
    if (OT.ui) OT.ui.renderWatchlist();
    if (OT.ui) OT.ui.renderIndicatorChips();

    // Preload quotes for watchlist
    try {
      const syms = (OT.ui && OT.ui.watchSyms ? OT.ui.watchSyms() : ["BTCUSDT", "ETHUSDT", "SOLUSDT"]).slice(0, 30);
      const qs = await D.fetchQuotes(syms);
      Object.assign(D.state.quotes, qs);
      if (OT.ui) OT.ui.renderWatchlist();
    } catch (e) { /* quotes are optional */ }

    save();
  }

})(window);
