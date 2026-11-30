# OpenTerminal — free professional charting

A no-build, no-account charting terminal that runs in the browser. It exists to
answer one question honestly: **which parts of a $60/month "Premium" charting
plan are actually features, and which are just paywalled capacity limits?**

Everything in the right-hand column below is a **capacity limit** you can host
yourself for $0. Everything in the left column is genuinely hard to replicate
(licensed exchange data, social network, mobile apps, broker integrations) and
is **not** claimed here.

| Free tier limit (2026 pricing) | OpenTerminal |
|---|---|
| 1 chart per tab | **Up to 4 charts**, synced crosshair + range, `Alt+1..4` |
| 2 indicators per chart | **Unlimited** (11 built-in, each on its own real pane) |
| 3 active alerts, expire in ~30 days | **Unlimited**, never expire, desktop notifications |
| 30 drawings, account-wide | **Unlimited**, stored locally, per symbol per timeframe |
| Daily-only Bar Replay | **Intraday replay on every timeframe** (1m…1d) |
| No volume profile | Built in (POC / value area from real volume) |
| SMA/EMA/RVOL only | EMA, SMA, Bollinger, VWAP, Donchian, RSI, MACD, Stoch, ATR, OBV, Volume |
| No SMC tooling | **BOS / CHoCH, order blocks, FVGs, swing points** (non-repainting) |
| Ads + upsell popups | None. No account, no telemetry, no tracking |

**What this is not:** a TradingView clone. It uses **TradingView Lightweight
Charts™** (Apache-2.0) as its rendering engine, has its own UI, and is not
affiliated with or endorsed by TradingView. It does not ship TradingView's
indicator library, Pine Script, social feeds, or exchange data entitlements.

---

## Run it

Three ways, pick one. **All three need nothing but Python 3** — no npm install,
no build step, no API keys.

### 1. Instant — double-click (recommended)

| OS | Do this |
|---|---|
| **Windows** | double-click **`run_terminal.bat`** |
| **macOS** | double-click **`run_terminal.sh`** (if blocked: right-click → Open) |
| **Linux** | `chmod +x run_terminal.sh && ./run_terminal.sh` |

Both scripts serve this folder and open your browser at
`http://127.0.0.1:8099/`. Options: `--port 9000`, `--no-open`.
Stop with `Ctrl+C`. If Python is missing, install it from python.org — on
Windows tick **"Add python.exe to PATH"** during setup.

### 2. Manual, no build

```bash
cd frontend/public/terminal
python3 -m http.server 8099
# open http://localhost:8099
```

No Python? Any static server works: `npx serve`, `php -S localhost:8099`,
VS Code's Live Server, or a `file://` double-click of `index.html`
(works, but data fetches may be blocked by CORS — use a server).

### 3. Inside this repo's app (full monitor + terminal together)

```bash
# from the repo root, once
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cd frontend && npm install && npx vite build && cd ..   # copies terminal into backend/static

# run
PYTHONPATH=$(pwd)/backend .venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- `http://localhost:8000/` → the scanner UI
- `http://localhost:8000/terminal/` → OpenTerminal
- `http://localhost:8000/docs` → API

On macOS/Linux `./start.sh` does the same thing in one step.
**`/terminal/` only exists after `npx vite build`** — a plain
`uvicorn` run without the build serves only the scanner.

### Deploy it free

Copy the `frontend/public/terminal/` folder to Netlify Drop, Cloudflare Pages,
Vercel, or GitHub Pages. It is a static site — no server, no env vars.

## Data

| Source | Used for | Keys needed |
|---|---|---|
| Binance **public** REST (`/api/v3/klines`, `/ticker/24hr`, `/exchangeInfo`) | candles, quotes, symbol list | none |
| Binance **public** WebSocket (`@trade`, `@kline_1m`) | live ticks + live candle | none |
| Hyperliquid **public** info API (`/info`) | `HL:*` symbol discovery | none |

**No API key, no account, no signup anywhere.** The app makes no other outbound
requests — no analytics, no fonts, no CDN.

Two honesty notes:

1. **`HL:BTC` etc. show Hyperliquid's symbol list but price from Binance spot.**
   Hyperliquid's API does not send CORS headers to browsers, so a pure static
   page cannot read it. Spot is a close proxy, not the perp mark — if you need
   the real perp price, run the repo's FastAPI proxy and point `data.js` at it.
2. **If the exchange is unreachable** (regional block, offline, outage) the app
   draws clearly-labelled **synthetic demo candles** with a red `DEMO DATA`
   badge instead of showing a blank chart. Never mistake it for market data.

Binance blocks some jurisdictions (notably the US) at the CDN level. In that
case you get the demo badge. Swap the endpoints in `js/data.js` for
`api.binance.us`, Coinbase, Kraken, or this repo's own proxy to fix it.

---

## Features

**Charts**
- Candlesticks + volume, 1m / 5m / 15m / 1h / 4h / 1d, 1000 bars per load
- Layouts: 1, 2 vertical, 2 horizontal, 4 — crosshair and visible range synced
- Dark / light themes, zoom/pan, price line, live last-value label

**Indicators** (unlimited, each oscillator gets its own pane with its own scale)
- Overlays: EMA(20/50), SMA(20/200), Bollinger(20,2), Session VWAP, Donchian(20)
- Oscillators: RSI(14), MACD(12,26,9), Stochastic(14,3), ATR(14), OBV, Volume

**Drawing** (unlimited, persisted, follow the chart across timeframes)
- Trend line, ray, arrow, horizontal, vertical, zone, **fib retracement**
  (0/23.6/38.2/50/61.8/78.6/100 with prices), **measure** (%, Δprice, bars),
  brush, **long/short position** (auto 1R stop + 2R target), text
- Select / click-to-select, delete with `Del`, clear-all per chart
- Objects survive reload and are scoped per symbol + timeframe

**Smart money structure** (the part stock TradingView makes you buy a script for)
- Swings confirmed only after **3 closed bars to the right** — no repainting
- **BOS / CHoCH** on closed candles only
- **Unmitigated order blocks** and **unfilled fair value gaps**
- Same rules as this repo's Python engine (`backend/app/analysis/structure.py`)

**Bar replay**
- Enter on any timeframe, play/pause, 0.5×–12×, scrubber, step forward/back
- `Space` toggles play, `←`/`→` step

**Alerts**
- Unlimited price alerts per symbol, above/below, arm-then-fire (so a price
  already past the level doesn't fire instantly)
- Toast + optional beep + optional desktop notification

---

## Keyboard

| Key | Action |
|---|---|
| `Alt`+`1..4` | chart layout |
| `Alt`+`I` / `Alt`+`R` / `Alt`+`A` | indicators / replay / alerts |
| `/` | focus the symbol box |
| `D` / `V` | draw (trend line) / select |
| `Space` | replay play/pause |
| `←` `→` | replay step |
| `Del` | delete selected drawing |
| `Esc` | cancel tool / close dialog |

---

## Architecture

```
index.html
css/app.css
js/
  lwc.js          lightweight-charts v5.3.0 standalone (vendored, Apache-2.0)
  util.js         formatting, storage, toasts (no Intl — see note)
  indicators.js   pure math: SMA/EMA/Wilder/StDev, 11 indicators,
                  swings / BOS / CHoCH / order blocks / FVG / volume profile
  data.js         Binance REST + WebSocket, HL symbol list, live-bar folding,
                  synthetic fallback
  draw.js         drawing object model, hit-testing, canvas painters
  structure.js    SMC overlay painter (BOS/CHoCH, OB, FVG, swings)
  pane.js         one chart pane: v5 chart, candles, indicator panes, overlay
  charts.js       layouts, crosshair/range sync, replay, status, persistence
  ui.js           watchlist, dialogs, alerts, keyboard
  app.js          boot
```

**Why v5 of Lightweight Charts?** v4 has no multi-pane support, so oscillators
could only be stacked onto the price scale (unreadable). v5's `addSeries(...,
paneIndex)` + `addPane()` gives each oscillator its own real pane with its own
axis. That's the difference between a toy and a terminal.

**Persistence** is `localStorage`, keyed `ot.*`: layout, symbol, timeframe,
theme, watchlist, alerts, and `ot.drawings.all` (every drawing object).

---

## Tests

```bash
node tests/test_open_terminal.cjs      # from the repo root — 18 assertions
```

Covers: SMA/EMA seeding and convergence, RSI bounds on monotonic and noisy
series, MACD histogram identity, **non-repainting** structure (truncating the
series cannot change past events), FVG definition, volume-profile conservation,
number formatting without `Intl`, binary-search indexing.

---

## Licences

- **This app's code:** MIT.
- **TradingView Lightweight Charts™ v5.3.0** (`js/lwc.js`): Apache License 2.0,
  © TradingView, Inc. — https://www.tradingview.com/
  The attribution logo is **left enabled** (`attributionLogo: true`) because
  Apache-2.0 + TradingView's terms require the notice and link to be visible.
  **If you fork this and turn the logo off, you must put the notice and link
  somewhere your users can see.**

Not affiliated with TradingView, Binance, or Hyperliquid. Not investment advice.
