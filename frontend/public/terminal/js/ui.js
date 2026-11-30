/* ui.js — sidebar, watchlist, dialogs, alerts, keyboard. */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});
  const U = OT.util;
  const D = OT.data;

  const DEFAULT_WATCH = [
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT",
    "HYPEUSDT", "SUIUSDT", "LINKUSDT", "AVAXUSDT",
  ];

  const S = {
    watch: U.store.get("watch", DEFAULT_WATCH),
    filter: "",
    modal: null,
  };

  /* ─────────────────────── watchlist ─────────────────────── */
  function watchSyms() {
    const f = S.filter.trim().toUpperCase();
    const base = S.watch.slice();
    if (!f) return base;
    const extra = D.state.symbols.filter((s) => s.includes(f)).slice(0, 48);
    return Array.from(new Set(base.concat(extra)));
  }

  function renderWatchlist() {
    const ul = U.$("#watchlist");
    if (!ul) return;
    ul.innerHTML = "";
    const f = S.filter.trim().toUpperCase();
    const syms = watchSyms();
    for (const sym of syms) {
      const q = D.state.quotes[sym];
      const li = U.el("li", {
        "data-sym": sym,
        onclick: () => OT.charts.setSymbol(sym),
      });
      const isActive = OT.charts.S.focused && OT.charts.S.focused.sym === sym;
      if (isActive) li.classList.add("active");
      const name = U.el("span", { class: "wl-sym", text: sym.replace(/USDT$/, "") });
      const px = U.el("span", { class: "wl-px", text: q ? U.fmtPrice(q.price) : "—" });
      const chg = U.el("span", { class: "wl-chg", text: q && q.changePct !== null ? U.fmtPct(q.changePct) : "" });
      if (q && q.changePct !== null) chg.className = "wl-chg " + U.cls(q.changePct);
      li.appendChild(name);
      li.appendChild(px);
      li.appendChild(chg);
      ul.appendChild(li);
    }
    void f;
  }

  function refreshWatchRow(sym, q) {
    const li = U.$('#watchlist li[data-sym="' + sym + '"]');
    if (!li) return;
    const px = li.querySelector(".wl-px");
    const chg = li.querySelector(".wl-chg");
    if (px) px.textContent = U.fmtPrice(q.price);
    if (chg && q.changePct !== null && q.changePct !== undefined) {
      chg.textContent = U.fmtPct(q.changePct);
      chg.className = "wl-chg " + U.cls(q.changePct);
    }
    if (OT.charts.S.focused && OT.charts.S.focused.sym === sym) {
      const px2 = U.$("#q-c");
      if (px2) px2.textContent = U.fmtPrice(q.price);
    }
  }

  /* ─────────────────────── objects panel ─────────────────────── */
  function renderObjects() {
    const ul = U.$("#object-list");
    if (!ul) return;
    ul.innerHTML = "";
    const p = OT.charts.S.focused;
    if (!p) return;
    const objs = OT.draw.objectsFor(p.sym, p.tf);
    if (!objs.length) {
      ul.appendChild(U.el("li", { class: "empty", text: "No drawings on this chart yet." }));
      return;
    }
    for (const o of objs) {
      const li = U.el("li", { title: "click to select · ✕ to delete" });
      const name = U.el("span", { class: "oname", text: (OT.draw.LABELS[o.type] || o.type) + (o.text ? ": " + o.text : "") });
      name.addEventListener("click", () => {
        OT.draw.objState.selection = o.id;
        OT.draw.objState.tool = "select";
        OT.draw.updateToolbar();
        OT.charts.applyTool();
        if (p.overlay._redraw) p.overlay._redraw();
      });
      const del = U.el("button", { class: "odel", text: "✕", title: "Delete" });
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        OT.draw.remove(o.id);
        if (p.overlay._redraw) p.overlay._redraw();
        renderObjects();
      });
      li.appendChild(name);
      li.appendChild(del);
      ul.appendChild(li);
    }
  }

  /* ─────────────────────── indicators ─────────────────────── */
  function renderIndicatorList() {
    const defs = OT.indicators.INDICATORS;
    const overlays = U.$("#ind-overlays");
    const oscs = U.$("#ind-osc");
    if (!overlays || !oscs) return;
    overlays.innerHTML = "";
    oscs.innerHTML = "";
    const p = OT.charts.S.focused;
    const active = p ? p.indicators.map((i) => i.defId) : [];
    for (const id in defs) {
      const d = defs[id];
      const host = d.group === "overlay" ? overlays : oscs;
      const item = U.el("div", { class: "ind-item" + (active.indexOf(id) >= 0 ? " on" : "") });
      item.innerHTML = "<span>" + d.label + "</span><small>" + (active.indexOf(id) >= 0 ? "on" : "+ add") + "</small>";
      item.addEventListener("click", () => {
        const pane = OT.charts.S.focused;
        if (!pane) return;
        if (active.indexOf(id) >= 0) OT.pane.removeIndicator(pane, pane.indicators.find((i) => i.defId === id).instId);
        else OT.pane.addIndicator(pane, id);
        renderIndicatorList();
      });
      host.appendChild(item);
    }
  }

  function renderIndicatorChips() {
    const host = U.$("#rb-indicators");
    if (!host) return;
    host.innerHTML = "";
    const p = OT.charts.S.focused;
    if (!p || !p.indicators.length) {
      host.appendChild(U.el("span", { class: "hint", text: "none — unlimited available" }));
      return;
    }
    for (const inst of p.indicators) {
      const chip = U.el("span", { class: "chip" + (inst.osc ? " osc" : "") });
      chip.appendChild(document.createTextNode(inst.title));
      const x = U.el("button", { text: "✕", title: "Remove" });
      x.addEventListener("click", () => {
        OT.pane.removeIndicator(p, inst.instId);
        renderIndicatorChips();
        renderIndicatorList();
      });
      chip.appendChild(x);
      host.appendChild(chip);
    }
  }

  function refreshIndicatorUi() {
    renderIndicatorChips();
    renderIndicatorList();
  }

  function renderLegend(rows) {
    const host = U.$("#rb-legend");
    if (!host) return;
    host.innerHTML = "";
    if (!rows || !rows.length) {
      host.appendChild(U.el("span", { class: "hint", text: "no indicators on the focused chart" }));
      return;
    }
    for (const r of rows.slice(0, 14)) {
      const row = U.el("div", { class: "row" });
      const left = U.el("span");
      left.innerHTML = '<i class="sw" style="background:' + r.color + '"></i>' + r.title;
      const right = U.el("span", { text: r.value === null ? "—" : U.fmtCompact(r.value) });
      row.appendChild(left);
      row.appendChild(right);
      host.appendChild(row);
    }
  }

  /* ─────────────────────── symbol input ─────────────────────── */
  function setSymbolInput(sym) {
    const inp = U.$("#symbol-input");
    if (inp && document.activeElement !== inp) inp.value = sym;
    const tag = U.$("#symbol-src");
    if (tag) {
      const isHl = /^HL:/.test(sym);
      tag.textContent = isHl ? "HYPERLIQUID" : "BINANCE";
      tag.className = "src-tag" + (isHl ? " hl" : "");
    }
  }

  function setTfActive(tf) {
    U.$$("#tf-bar .tf").forEach((b) => b.classList.toggle("active", b.dataset.tf === tf));
  }

  function buildTfBar() {
    const bar = U.$("#tf-bar");
    if (!bar) return;
    bar.innerHTML = "";
    for (const tf of D.TFS) {
      const b = U.el("button", { class: "tf", "data-tf": tf, text: tf });
      b.addEventListener("click", () => OT.charts.setTf(tf));
      bar.appendChild(b);
    }
    setTfActive(OT.charts.S.globalTf);
  }

  function buildSymbolDatalist() {
    const dl = U.$("#symbol-list");
    if (!dl) return;
    dl.innerHTML = "";
    const hl = (D.state.hlCoins || []).slice(0, 60);
    for (const c of hl) dl.appendChild(U.el("option", { value: "HL:" + c }));
    for (const s of D.state.symbols.slice(0, 400)) dl.appendChild(U.el("option", { value: s }));
  }

  /* ─────────────────────── modals ─────────────────────── */
  function openModal(id) {
    closeAllModals();
    const m = U.$("#" + id);
    const b = U.$("#modal-backdrop");
    if (m) m.classList.remove("hidden");
    if (b) b.classList.remove("hidden");
    S.modal = id;
    if (id === "modal-indicators") renderIndicatorList();
    if (id === "modal-alerts") renderAlerts();
    if (id === "modal-replay") OT.charts.updateReplayReadout();
  }
  function closeModal(id) {
    const m = U.$("#" + id);
    if (m) m.classList.add("hidden");
    const any = U.$$(".modal:not(.hidden)").length;
    if (!any) {
      const b = U.$("#modal-backdrop");
      if (b) b.classList.add("hidden");
    }
    S.modal = null;
  }
  function closeAllModals() {
    U.$$(".modal").forEach((m) => m.classList.add("hidden"));
    const b = U.$("#modal-backdrop");
    if (b) b.classList.add("hidden");
    S.modal = null;
  }

  /* ─────────────────────── alerts ─────────────────────── */
  const alerts = [];
  function renderAlerts() {
    const ul = U.$("#alert-list");
    if (!ul) return;
    ul.innerHTML = "";
    if (!alerts.length) {
      ul.appendChild(U.el("li", { class: "meta", text: "No alerts yet." }));
      return;
    }
    alerts.forEach((a, i) => {
      const li = U.el("li", { class: a.fired ? "fired" : "" });
      const meta = U.el("span", { class: "meta", text: a.sym + "  " });
      const txt = U.el("span", { text: (a.dir === "above" ? "≥ " : "≤ ") + U.fmtPrice(a.price) });
      const del = U.el("button", { class: "btn tiny danger", text: "del" });
      del.addEventListener("click", () => { alerts.splice(i, 1); renderAlerts(); });
      li.appendChild(meta);
      li.appendChild(txt);
      li.appendChild(del);
      ul.appendChild(li);
    });
  }

  function addAlert() {
    const price = parseFloat(U.$("#al-price").value);
    const dir = U.$("#al-dir").value;
    if (!isFinite(price) || price <= 0) { U.toast("Enter a price", "err"); return; }
    const p = OT.charts.S.focused;
    if (!p) return;
    alerts.push({ sym: p.sym, price: price, dir: dir, fired: false, armed: false });
    U.store.set("alerts", alerts);
    renderAlerts();
    U.toast("Alert set on " + p.sym, "ok");
  }

  const ALERTS = {
    list: alerts,
    check(sym, price) {
      let changed = false;
      for (const a of alerts) {
        if (a.fired || a.sym !== sym) continue;
        // arm once price is on the far side, so a price already beyond doesn't fire instantly
        if (!a.armed) {
          if ((a.dir === "above" && price < a.price) || (a.dir === "below" && price > a.price)) a.armed = true;
          continue;
        }
        if ((a.dir === "above" && price >= a.price) || (a.dir === "below" && price <= a.price)) {
          a.fired = true;
          changed = true;
          U.toast("🔔 " + sym + " " + (a.dir === "above" ? "≥" : "≤") + " " + U.fmtPrice(a.price), "warn", 6000);
          if (U.$("#al-sound") && U.$("#al-sound").checked) U.beep();
          if (U.$("#al-notify") && U.$("#al-notify").checked && "Notification" in window && Notification.permission === "granted") {
            try { new Notification("OpenTerminal alert", { body: sym + " " + (a.dir === "above" ? "≥" : "≤") + " " + U.fmtPrice(a.price) }); } catch (e) {}
          }
        }
      }
      if (changed) { renderAlerts(); U.store.set("alerts", alerts); }
    },
    restore() {
      const saved = U.store.get("alerts", []);
      saved.forEach((a) => alerts.push(a));
    },
  };

  /* ─────────────────────── replay wiring ─────────────────────── */
  function wireReplay() {
    const toggle = U.$("#rp-toggle");
    const step = U.$("#rp-step");
    const exit = U.$("#rp-exit");
    const speed = U.$("#rp-speed");
    const range = U.$("#rp-range");
    if (toggle) toggle.addEventListener("click", () => {
      if (!OT.charts.S.replay.active) OT.charts.replayEnter();
      else OT.charts.replayPlay();
    });
    if (step) step.addEventListener("click", () => OT.charts.replayStep(1));
    if (exit) exit.addEventListener("click", () => OT.charts.replayExit());
    if (speed) speed.addEventListener("change", () => {
      OT.charts.S.replay.speed = parseInt(speed.value, 10);
      if (OT.charts.S.replay.playing) OT.charts.replayPlay(true);
    });
    if (range) range.addEventListener("input", () => OT.charts.replaySet(parseInt(range.value, 10)));
  }

  /* ─────────────────────── wiring ─────────────────────── */
  function wire() {
    /* theme before first paint (charts.boot also sets it) */
    document.documentElement.setAttribute("data-theme", U.store.get("theme", "dark"));

    /* symbol input */
    const inp = U.$("#symbol-input");
    const go = U.debounce(() => {
      const v = inp.value.trim();
      if (!v) return;
      OT.charts.setSymbol(v);
    }, 420);
    if (inp) {
      inp.addEventListener("input", go);
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); OT.charts.setSymbol(inp.value.trim()); inp.blur(); }
      });
    }

    /* watch search */
    const ws = U.$("#watch-search");
    if (ws) ws.addEventListener("input", () => { S.filter = ws.value; renderWatchlist(); });

    /* side tabs */
    U.$$(".side-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        U.$$(".side-tab").forEach((t) => t.classList.toggle("active", t === tab));
        U.$$(".side-panel").forEach((p) => p.classList.add("hidden"));
        const panel = U.$("#panel-" + tab.dataset.tab);
        if (panel) panel.classList.remove("hidden");
      });
    });

    /* market-structure toggles */
    U.$$("[data-struct]").forEach((b) => {
      b.addEventListener("click", () => {
        const p = OT.charts.S.focused;
        OT.structure.toggle(p, b.dataset.struct);
        U.$$("[data-struct]").forEach((x) => {
          const key = x.dataset.struct;
          const on = key === "all" ? OT.structure.S.on : OT.structure.S[key];
          x.classList.toggle("active", !!on);
        });
        if (OT.draw && OT.draw.refreshStructure) OT.draw.refreshStructure(p);
      });
    });

    /* object clear */
    const oc = U.$("#obj-clear");
    if (oc) oc.addEventListener("click", () => {
      const p = OT.charts.S.focused;
      if (!p) return;
      if (!confirm("Delete all drawings on " + p.sym + " " + p.tf + "?")) return;
      OT.draw.clearFor(p.sym, p.tf);
      if (p.overlay._redraw) p.overlay._redraw();
      renderObjects();
      U.toast("Drawings cleared");
    });

    /* top buttons */
    const bind = (sel, fn) => { const n = U.$(sel); if (n) n.addEventListener("click", fn); };
    bind("#btn-layout", () => {
      const n = OT.charts.S.panes.length === 1 ? 2 : OT.charts.S.panes.length === 2 ? 4 : 1;
      OT.charts.setLayout(n);
      U.toast(n + " chart" + (n > 1 ? "s" : "") + " · unlimited layouts, no plan limit", "ok");
    });
    bind("#btn-indicators", () => openModal("modal-indicators"));
    bind("#btn-replay", () => OT.charts.replayEnter());
    bind("#btn-alerts", () => openModal("modal-alerts"));
    bind("#btn-help", () => openModal("modal-help"));
    bind("#btn-theme", () => {
      OT.charts.setTheme(OT.charts.S.theme === "dark" ? "light" : "dark");
    });

    /* modal close */
    U.$$("[data-close]").forEach((b) => b.addEventListener("click", () => closeAllModals()));
    const bd = U.$("#modal-backdrop");
    if (bd) bd.addEventListener("click", closeAllModals);

    /* alerts */
    bind("#al-add", addAlert);
    bind("#al-perm", () => {
      if ("Notification" in window) {
        Notification.requestPermission().then((p) => U.toast("Notifications: " + p, p === "granted" ? "ok" : "warn"));
      }
    });

    /* quick symbols on empty state */
    U.$$("[data-quick]").forEach((b) =>
      b.addEventListener("click", () => OT.charts.setSymbol(b.dataset.quick))
    );

    wireReplay();

    /* keyboard */
    document.addEventListener("keydown", (e) => {
      const tag = (e.target.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "select" || tag === "textarea";
      if (e.key === "Escape") {
        if (OT.draw.objState.tool !== "cursor") {
          OT.draw.objState.tool = "cursor";
          OT.draw.updateToolbar();
          OT.charts.applyTool();
        }
        closeAllModals();
        return;
      }
      if (typing) return;
      if (e.altKey) {
        if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
          e.preventDefault();
          OT.charts.setLayout(parseInt(e.key, 10));
          return;
        }
        if (e.key.toLowerCase() === "i") { e.preventDefault(); openModal("modal-indicators"); return; }
        if (e.key.toLowerCase() === "r") { e.preventDefault(); OT.charts.replayEnter(); return; }
        if (e.key.toLowerCase() === "a") { e.preventDefault(); openModal("modal-alerts"); return; }
      }
      if (e.key === "/") { e.preventDefault(); const i = U.$("#symbol-input"); if (i) i.focus(); return; }
      if (e.key === "?") { openModal("modal-help"); return; }
      if (e.key === " ") { e.preventDefault(); OT.charts.onSpace(); return; }
      if (e.key === "ArrowRight" && OT.charts.S.replay.active) { e.preventDefault(); OT.charts.replayStep(1); return; }
      if (e.key === "ArrowLeft" && OT.charts.S.replay.active) { e.preventDefault(); OT.charts.replayStep(-1); return; }
      if (e.key === "d" || e.key === "D") {
        OT.draw.objState.tool = "trend";
        OT.draw.updateToolbar();
        OT.charts.applyTool();
        return;
      }
      if (e.key === "v" || e.key === "V") {
        OT.draw.objState.tool = "select";
        OT.draw.updateToolbar();
        OT.charts.applyTool();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && OT.draw.objState.selection) {
        OT.draw.remove(OT.draw.objState.selection);
        const p = OT.charts.S.focused;
        if (p && p.overlay._redraw) p.overlay._redraw();
        renderObjects();
      }
    });
  }

  /* ─────────────────────── logging ─────────────────────── */
  function log(msg, kind) {
    const host = U.$("#feed-log");
    if (!host) return;
    const t = U.fmtTime(Math.floor(Date.now()/1000));
    const row = U.el("div", { text: t + "  " + msg });
    if (kind === "err") row.style.color = "var(--dn)";
    host.prepend(row);
    while (host.children.length > 60) host.lastChild.remove();
  }

  OT.ui = {
    S, DEFAULT_WATCH, wire, watchSyms, renderWatchlist, refreshWatchRow, renderObjects,
    renderIndicatorList, renderIndicatorChips, refreshIndicatorUi, renderLegend,
    setSymbolInput, setTfActive, buildTfBar, buildSymbolDatalist,
    openModal, closeModal, closeAllModals, renderAlerts, log,
    ALERTS,
  };
  OT.alerts = ALERTS;
})(window);
