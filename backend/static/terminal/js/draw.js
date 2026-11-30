/* draw.js — unlimited drawing objects, anchored in (time, price) space.
   Nothing here talks to a server: objects live in localStorage per symbol+tf. */
(function (global) {
  "use strict";
  const OT = (global.OT = global.OT || {});
  const U = OT.util;

  const COLORS = ["#4c9aff", "#f0a92b", "#b48bff", "#26c6b0", "#ff7aa8", "#ef5350", "#33c27f"];
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

  const TOOLS = [
    { id: "cursor", label: "Cursor", icon: '<path d="M4 2l10 7-4 .6 2.4 4.4-2 1L8 10.6 4.6 13z"/>' },
    { id: "select", label: "Select", icon: '<path d="M3 3l7 2.5-2 2 3 3-2 2-3-3-2 2z"/><rect x="10" y="10" width="6" height="6" rx="1"/>' },
    { id: "trend", label: "Trend", icon: '<path d="M3 15L15 4"/><circle cx="3" cy="15" r="1.6"/><circle cx="15" cy="4" r="1.6"/>' },
    { id: "ray", label: "Ray", icon: '<path d="M3 15L16 3"/><path d="M10 3h6v6" opacity=".5"/><circle cx="3" cy="15" r="1.6"/>' },
    { id: "hline", label: "H-Line", icon: '<path d="M2 9h16"/><circle cx="10" cy="9" r="1.6"/>' },
    { id: "vline", label: "V-Line", icon: '<path d="M9 2v16"/><circle cx="9" cy="10" r="1.6"/>' },
    { id: "rect", label: "Zone", icon: '<rect x="3" y="4" width="13" height="8" rx="1" opacity=".35"/><rect x="3" y="4" width="13" height="8" rx="1"/>' },
    { id: "fib", label: "Fib", icon: '<path d="M3 3h13M3 7h13M3 11h13M3 15h9"/><circle cx="4" cy="3" r="1.2"/><circle cx="4" cy="15" r="1.2"/>' },
    { id: "measure", label: "Measure", icon: '<path d="M2 12l4-4 3 3 3-3 4 4"/><path d="M2 16h14" stroke-dasharray="2 2"/>' },
    { id: "brush", label: "Brush", icon: '<path d="M3 14c3-6 5 2 8-3s4 1 5-2"/><circle cx="16" cy="4" r="1.4"/>' },
    { id: "long", label: "Long/Short", icon: '<rect x="3" y="4" width="13" height="4" rx="1" opacity=".5"/><rect x="3" y="11" width="13" height="4" rx="1"/><path d="M17 6h2M17 13h2"/>' },
    { id: "text", label: "Text", icon: '<path d="M4 4h12M10 4v12M7 16h6"/>' },
    { id: "arrow", label: "Arrow", icon: '<path d="M3 14L14 5"/><path d="M9 4h6v6"/>' },
  ];

  const objState = {
    tool: "cursor",
    objects: [], // all objects across keyed stores
    selection: null,
    color: COLORS[0],
    preview: null,
  };

  /* ───────────────── storage ───────────────── */
  function key(sym, tf) {
    return "drawings." + sym + "." + tf;
  }
  function loadAll() {
    objState.objects = U.store.get("drawings.all", []);
    return objState.objects;
  }
  function persist() {
    U.store.set("drawings.all", objState.objects);
    if (OT.ui && OT.ui.renderObjects) OT.ui.renderObjects();
  }
  function objectsFor(sym, tf) {
    return objState.objects.filter((o) => o.sym === sym && o.tf === tf);
  }
  function countFor(sym, tf) {
    return objectsFor(sym, tf).length;
  }
  function add(o) {
    o.id = o.id || U.uid();
    o.color = o.color || objState.color;
    objState.objects.push(o);
    persist();
    return o;
  }
  function remove(id) {
    objState.objects = objState.objects.filter((o) => o.id !== id);
    if (objState.selection === id) objState.selection = null;
    persist();
  }
  function clearFor(sym, tf) {
    objState.objects = objState.objects.filter((o) => !(o.sym === sym && o.tf === tf));
    objState.selection = null;
    persist();
  }
  const LABELS = {
    trend: "Trend line", ray: "Ray", hline: "Horizontal", vline: "Vertical",
    rect: "Zone", fib: "Fib retracement", measure: "Measure", brush: "Brush",
    long: "Long/Short position", text: "Text", arrow: "Arrow",
  };

  /* ───────────────── drawing ───────────────── */
  function attach(pane) {
    const cvs = pane.overlay;
    const ctx = cvs.getContext("2d");
    let drag = null; // {type, points:[...]}
    let dpr = 1;

    function resize() {
      const r = pane.body.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cvs.width = Math.max(1, Math.floor(r.width * dpr));
      cvs.height = Math.max(1, Math.floor(r.height * dpr));
      cvs.style.width = r.width + "px";
      cvs.style.height = r.height + "px";
      redraw();
    }

    function toXY(pt) {
      const y = pane.candle.priceToCoordinate(pt.price);
      const x = pane.chart.timeScale().timeToCoordinate(pt.time);
      if (y === null || x === null) return null;
      return { x, y };
    }
    function fromEvent(ev) {
      const r = pane.body.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      const price = pane.candle.coordinateToPrice(y);
      const time = pane.chart.timeScale().coordinateToTime(x);
      if (price === null) return null;
      // coordinateToTime returns null in the empty area to the right — extrapolate
      let t = time;
      if (t === null) {
        const lr = pane.chart.timeScale().getVisibleLogicalRange();
        const d = pane.data();
        if (!d.length || !lr) return null;
        const lastI = Math.round(lr.to);
        if (lastI >= d.length) {
          const step = d.length > 1 ? d[d.length - 1].time - d[d.length - 2].time : 60;
          t = d[d.length - 1].time + (lastI - (d.length - 1)) * step;
        } else if (lastI < 0) {
          const step = d.length > 1 ? d[1].time - d[0].time : 60;
          t = d[0].time + lastI * step;
        }
      }
      if (t === null) return null;
      return { x, y, time: Math.round(t), price };
    }

    /* ── paint helpers ── */
    function line(a, b, color, width, dash) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width || 1.5;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
    function dot(p, color) {
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    function label(x, y, text, color, align) {
      ctx.save();
      ctx.font = "600 11px ui-monospace,Menlo,Consolas,monospace";
      const w = ctx.measureText(text).width + 8;
      const bx = align === "right" ? x - w : x;
      ctx.fillStyle = "rgba(11,14,19,.86)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, y - 15, w, 16, 3);
      else ctx.rect(bx, y - 15, w, 16);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillText(text, bx + 4, y - 3.5);
      ctx.restore();
    }

    function paint(obj, live) {
      const pts = obj.points.map(toXY);
      const c = obj.color || COLORS[0];
      const W = cvs.width / dpr;
      const H = cvs.height / dpr;
      switch (obj.type) {
        case "trend": {
          if (!pts[0] || !pts[1]) return;
          line(pts[0], pts[1], c);
          dot(pts[0], c); dot(pts[1], c);
          break;
        }
        case "ray": {
          if (!pts[0] || !pts[1]) return;
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          if (dx === 0 && dy === 0) { line(pts[0], pts[1], c); break; }
          const k = Math.max(Math.abs(dx), Math.abs(dy));
          const ex = pts[0].x + (dx / Math.abs(dx || 1)) * k * 2.2;
          const ey = pts[0].y + (dy / Math.abs(dx || 1)) * k * 2.2;
          line(pts[0], { x: ex, y: ey }, c);
          dot(pts[0], c);
          break;
        }
        case "arrow": {
          if (!pts[0] || !pts[1]) return;
          line(pts[0], pts[1], c, 1.8);
          const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          const s = 9;
          ctx.save();
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.moveTo(pts[1].x, pts[1].y);
          ctx.lineTo(pts[1].x - s * Math.cos(ang - 0.4), pts[1].y - s * Math.sin(ang - 0.4));
          ctx.lineTo(pts[1].x - s * Math.cos(ang + 0.4), pts[1].y - s * Math.sin(ang + 0.4));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
        case "hline": {
          const y = pane.candle.priceToCoordinate(obj.points[0].price);
          if (y === null) return;
          line({ x: 0, y }, { x: W, y }, c, 1.4, obj.live ? [] : [5, 4]);
          label(4, y - 3, U.fmtPrice(obj.points[0].price), c);
          break;
        }
        case "vline": {
          const x = pane.chart.timeScale().timeToCoordinate(obj.points[0].time);
          if (x === null) return;
          line({ x, y: 0 }, { x, y: H }, c, 1.4, [5, 4]);
          break;
        }
        case "rect": {
          if (!pts[0] || !pts[1]) return;
          const x = Math.min(pts[0].x, pts[1].x);
          const y = Math.min(pts[0].y, pts[1].y);
          const w = Math.abs(pts[1].x - pts[0].x);
          const h = Math.abs(pts[1].y - pts[0].y);
          ctx.save();
          ctx.fillStyle = hexA(c, 0.12);
          ctx.strokeStyle = c;
          ctx.lineWidth = 1.3;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
          ctx.restore();
          const p0 = obj.points[0].price;
          const p1 = obj.points[1].price;
          const pct = p0 ? ((p1 - p0) / p0) * 100 : 0;
          label(x + 2, y - 2, U.fmtPrice(p0) + " → " + U.fmtPrice(p1) + "  " + U.fmtPct(pct), c);
          break;
        }
        case "fib": {
          if (!pts[0] || !pts[1]) return;
          const p0 = obj.points[0].price;
          const p1 = obj.points[1].price;
          const x0 = Math.min(pts[0].x, pts[1].x);
          const x1 = Math.max(pts[0].x, pts[1].x);
          const dir = p1 >= p0 ? 1 : -1;
          for (const f of FIB) {
            const price = p0 + (p1 - p0) * f;
            const y = pane.candle.priceToCoordinate(price);
            if (y === null) continue;
            const main = f === 0 || f === 0.5 || f === 1;
            line({ x: x0, y }, { x: x1, y }, c, main ? 1.4 : 1, f === 0.618 ? [] : [3, 3]);
            label(x1 + 2, y - 2, (f * 100).toFixed(1) + "%  " + U.fmtPrice(price), c);
          }
          ctx.save();
          ctx.fillStyle = hexA(c, 0.07);
          const yTop = pane.candle.priceToCoordinate(Math.max(p0, p1));
          const yBot = pane.candle.priceToCoordinate(Math.min(p0, p1));
          if (yTop !== null && yBot !== null) ctx.fillRect(x0, yTop, x1 - x0, yBot - yTop);
          ctx.restore();
          void dir;
          break;
        }
        case "measure": {
          if (!pts[0] || !pts[1]) return;
          const p0 = obj.points[0].price;
          const p1 = obj.points[1].price;
          const up = p1 >= p0;
          const col = up ? "#26a69a" : "#ef5350";
          const x = Math.min(pts[0].x, pts[1].x);
          const y = Math.min(pts[0].y, pts[1].y);
          const w = Math.abs(pts[1].x - pts[0].x);
          const h = Math.abs(pts[1].y - pts[0].y);
          ctx.save();
          ctx.fillStyle = hexA(col, 0.16);
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.2;
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
          ctx.restore();
          const pct = p0 ? ((p1 - p0) / p0) * 100 : 0;
          const bars = Math.round(Math.abs(pts[1].x - pts[0].x));
          const txt = U.fmtPct(pct) + "   " + (p1 >= p0 ? "+" : "") + U.fmtPrice(p1 - p0) + "   " + bars + " bars";
          label(x + w / 2 - 40, y + h / 2 + 6, txt, col);
          break;
        }
        case "brush": {
          if (obj.points.length < 2) return;
          ctx.save();
          ctx.strokeStyle = c;
          ctx.lineWidth = 2;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          let started = false;
          for (const p of obj.points) {
            const q = toXY(p);
            if (!q) continue;
            if (!started) { ctx.moveTo(q.x, q.y); started = true; }
            else ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
          ctx.restore();
          break;
        }
        case "long": {
          if (!pts[0] || !pts[1]) return;
          const entry = obj.points[0].price;
          const other = obj.points[1].price;
          const risk = Math.abs(entry - other);
          const longSide = other < entry;
          const stop = longSide ? entry - risk : entry + risk;
          const target = longSide ? entry + risk * 2 : entry - risk * 2;
          const yE = pane.candle.priceToCoordinate(entry);
          const yS = pane.candle.priceToCoordinate(stop);
          const yT = pane.candle.priceToCoordinate(target);
          const x0 = Math.min(pts[0].x, pts[1].x) - 30;
          const x1 = Math.max(pts[0].x, pts[1].x) + 40;
          if (yE === null || yS === null || yT === null) return;
          ctx.save();
          ctx.fillStyle = "rgba(239,83,80,.18)";
          ctx.fillRect(x0, Math.min(yE, yS), x1 - x0, Math.abs(yS - yE));
          ctx.fillStyle = "rgba(38,166,154,.18)";
          ctx.fillRect(x0, Math.min(yE, yT), x1 - x0, Math.abs(yT - yE));
          ctx.restore();
          line({ x: x0, y: yE }, { x: x1, y: yE }, c, 1.6);
          line({ x: x0, y: yS }, { x: x1, y: yS }, "#ef5350", 1.2, [4, 3]);
          line({ x: x0, y: yT }, { x: x1, y: yT }, "#26a69a", 1.2, [4, 3]);
          label(x0 + 3, yE - 2, "Entry " + U.fmtPrice(entry), c);
          label(x0 + 3, yS - 2, "Stop " + U.fmtPrice(stop), "#ef5350");
          label(x0 + 3, yT - 2, "Target 2R " + U.fmtPrice(target), "#26a69a");
          break;
        }
        case "text": {
          const p = pts[0];
          if (!p) return;
          label(p.x, p.y, obj.text || "text", c);
          break;
        }
      }
      if (live) {
        const p = pts[pts.length - 1];
        if (p) dot(p, "#ffffff");
      }
    }

    function hexA(hex, a) {
      const h = hex.replace("#", "");
      const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
    }

    const helpers = { toXY, paneW: 0, paneH: 0, line, label, hexA };

    function redraw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      helpers.paneW = cvs.width / dpr;
      helpers.paneH = cvs.height / dpr;
      // market-structure layer first (under the user's drawings)
      if (OT.structure && OT.structure.S.on) {
        try { OT.structure.paint(pane, ctx, helpers); } catch (e) {}
      }
      const objs = objectsFor(pane.sym, pane.tf);
      for (const o of objs) paint(o, false);
      if (objState.selection) {
        const o = objState.objects.find((x) => x.id === objState.selection);
        if (o && o.sym === pane.sym && o.tf === pane.tf) {
          for (const p of o.points) {
            const q = toXY(p);
            if (q) {
              ctx.save();
              ctx.fillStyle = "#fff";
              ctx.strokeStyle = "#000";
              ctx.beginPath();
              ctx.arc(q.x, q.y, 3, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }
        }
      }
      if (drag && drag.points.length) paint({ type: drag.type, points: drag.points, color: objState.color }, true);
      if (OT.draw.renderHud) OT.draw.renderHud(objs.length);
    }

    /* ── interaction ── */
    let previewPt = null;

    cvs.addEventListener("pointerdown", (ev) => {
      const tool = objState.tool;
      if (tool === "cursor") {
        /* click-to-select, but let drags fall through to the chart for panning */
        const hit = hitTest(ev);
        if (hit) {
          objState.selection = hit.id;
          redraw();
          if (OT.ui && OT.ui.renderObjects) OT.ui.renderObjects();
        }
        return;
      }
      const pt = fromEvent(ev);
      if (!pt) return;
      ev.preventDefault();
      ev.stopPropagation();
      cvs.setPointerCapture(ev.pointerId);

      if (tool === "select") {
        const hit = hitTest(ev);
        objState.selection = hit ? hit.id : null;
        redraw();
        if (OT.ui && OT.ui.renderObjects) OT.ui.renderObjects();
        return;
      }
      if (tool === "hline" || tool === "vline") {
        add({ type: tool, sym: pane.sym, tf: pane.tf, points: [{ time: pt.time, price: pt.price }] });
        redraw();
        return;
      }
      if (tool === "text") {
        const txt = window.prompt("Label text", "note");
        if (txt) add({ type: "text", text: txt.slice(0, 60), sym: pane.sym, tf: pane.tf, points: [{ time: pt.time, price: pt.price }] });
        redraw();
        return;
      }
      drag = { type: tool, points: [{ time: pt.time, price: pt.price }], start: pt };
      redraw();
    });

    cvs.addEventListener("pointermove", (ev) => {
      const pt = fromEvent(ev);
      previewPt = pt;
      if (drag) {
        if (!pt) return;
        if (drag.type === "brush") {
          const p = { time: pt.time, price: pt.price };
          const last = drag.points[drag.points.length - 1];
          if (!last || Math.abs(last.time - p.time) > 0 || Math.abs(last.price - p.price) > 0) drag.points.push(p);
        } else {
          drag.points[1] = { time: pt.time, price: pt.price };
        }
        redraw();
        return;
      }
      if (objState.tool === "select") {
        const hit = hitTest(ev);
        cvs.style.cursor = hit ? "pointer" : "default";
      } else if (objState.tool !== "cursor") {
        cvs.style.cursor = "crosshair";
      }
    });

    cvs.addEventListener("pointerup", (ev) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (d.type === "brush") {
        if (d.points.length > 1) add({ type: "brush", sym: pane.sym, tf: pane.tf, points: d.points });
      } else if (d.points.length === 2) {
        const a = d.points[0], b = d.points[1];
        const moved = Math.abs(a.price - b.price) > 0 || Math.abs(a.time - b.time) > 0;
        if (moved) add({ type: d.type, sym: pane.sym, tf: pane.tf, points: [a, b] });
      }
      redraw();
      void ev;
    });

    function hitTest(ev) {
      const r = pane.body.getBoundingClientRect();
      const mx = ev.clientX - r.left;
      const my = ev.clientY - r.top;
      const objs = objectsFor(pane.sym, pane.tf);
      let best = null;
      let bestD = 8;
      for (const o of objs) {
        if (o.type === "hline") {
          const y = pane.candle.priceToCoordinate(o.points[0].price);
          if (y !== null && Math.abs(y - my) < bestD) { bestD = Math.abs(y - my); best = o; }
        } else if (o.type === "vline") {
          const x = pane.chart.timeScale().timeToCoordinate(o.points[0].time);
          if (x !== null && Math.abs(x - mx) < bestD) { bestD = Math.abs(x - mx); best = o; }
        } else {
          for (const p of o.points) {
            const q = toXY(p);
            if (!q) continue;
            const d = Math.hypot(q.x - mx, q.y - my);
            if (d < bestD) { bestD = d; best = o; }
          }
          if (o.points.length >= 2) {
            const a = toXY(o.points[0]);
            const b = toXY(o.points[1]);
            if (a && b) {
              const d = distToSeg(mx, my, a, b);
              if (d < bestD) { bestD = d; best = o; }
            }
          }
        }
      }
      return best;
    }

    function distToSeg(px, py, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (!len2) return Math.hypot(px - a.x, py - a.y);
      let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
    }

    pane.overlay._redraw = redraw;
    pane.overlay._resize = resize;
    pane.overlay._hitTest = hitTest;
    pane.overlay._preview = () => previewPt;

    // redraw whenever the visible range or pane size changes
    let last = "";
    function tick() {
      if (!pane.alive) return;
      const lr = pane.chart.timeScale().getVisibleLogicalRange();
      const sig = lr ? lr.from.toFixed(2) + ":" + lr.to.toFixed(2) + ":" + cvs.width + "x" + cvs.height : "none";
      if (sig !== last) { last = sig; redraw(); }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    resize();
  }

  function updateToolbar() {
    const host = U.$("#draw-tools");
    if (!host) return;
    host.innerHTML = "";
    for (const t of TOOLS) {
      const b = U.el("button", {
        class: "dtool" + (objState.tool === t.id ? " active" : ""),
        title: t.label,
        onclick: () => {
          objState.tool = t.id;
          updateToolbar();
          if (OT.charts) OT.charts.applyTool();
        },
      });
      b.innerHTML = '<svg viewBox="0 0 20 20">' + t.icon + "</svg><span>" + t.label + "</span>";
      host.appendChild(b);
    }
  }

  function refreshStructure(pane) {
    if (!OT.structure) return;
    OT.structure.recompute(pane);
    if (pane.overlay && pane.overlay._redraw) pane.overlay._redraw();
  }

  OT.draw = {
    TOOLS, COLORS, objState, refreshStructure,
    attach, updateToolbar, add, remove, clearFor, objectsFor, countFor, loadAll,
    LABELS, FIB, persist,
  };
})(window);
