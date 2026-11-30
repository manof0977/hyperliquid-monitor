/* app.js — boot sequence. */
(function (global) {
  "use strict";
  const OT = global.OT;
  const U = OT.util;
  const D = OT.data;

  async function main() {
    OT.ui.wire();
    OT.ui.buildTfBar();
    OT.ui.ALERTS.restore();
    OT.ui.log("boot: OpenTerminal");

    // symbol universe first (so the datalist and watch search are useful)
    const [syms, hlCoins] = await Promise.all([
      D.loadExchangeSymbols(),
      D.loadHlCoins(),
    ]);
    OT.ui.buildSymbolDatalist();
    OT.ui.log("symbols: " + syms.length + " Binance USDT spot · " + hlCoins.length + " Hyperliquid perps");

    await OT.charts.boot();

    // live quote loop for the sidebar (websocket only covers the charted symbol)
    setInterval(refreshQuotes, 20000);
    setTimeout(refreshQuotes, 1500);

    window.addEventListener("beforeunload", () => OT.charts.save());
    document.getElementById("app").dataset.ready = "1";
  }

  const refreshQuotes = U.debounce(async () => {
    try {
      const syms = OT.ui.watchSyms().slice(0, 30);
      const qs = await D.fetchQuotes(syms);
      Object.assign(D.state.quotes, qs);
      OT.ui.renderWatchlist();
    } catch (e) {
      /* silent — sidebar is cosmetic */
    }
  }, 300);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", main);
  } else {
    main();
  }
})(window);
