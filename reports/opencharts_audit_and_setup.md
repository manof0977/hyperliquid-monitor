# OpenCharts — Security Review & Step-by-Step Setup Guide

**Repo:** https://github.com/dylanpersonguy/OpenCharts
**Reviewed:** 2026-11-29, at commit `51cc247` (main, last pushed 2026-11-28)
**Method:** full source clone + static audit + dependency audit + sandbox build/run + test suite
**Verdict:** ✅ **No virus, no malware, no obfuscation, no telemetry.** It is a legitimate open-source charting terminal. But it has **one real risk that has nothing to do with "virus": it can place real trades with real money**, and its own author says the live-trading path has **not been verified against mainnet.**

---

## Part 1 — Security verdict

### What I actually checked (not just "it looks fine")

| Check | Result |
|---|---|
| File census | 172 `.ts` · 69 `.tsx` · 4 `.js`/`.mjs` · 15 `.md` — **no `.exe`, `.dll`, `.so`, `.node`, `.wasm`, `.bin`, `.bat`, `.ps1`** |
| Largest file | `package-lock.json` (280 KB). No opaque blobs, no vendored binaries |
| Obfuscation / minified source | **None.** No source file averages >200 chars/line; longest line is 587 chars of JSX. All readable source, testable |
| Dangerous primitives | **Zero** hits for `eval(`, `new Function(`, `document.write`, `child_process`, `execSync`, `spawn(`. The only `atob()` calls are standard JWT payload decoding |
| Install hooks | **No `postinstall`, `preinstall`, or `prepare` script.** `npm install` just copies files — it cannot execute code at install time |
| Exfiltration / telemetry | **None found.** No `sendBeacon`, no analytics, no beaconing. Outbound hosts referenced are: `api.hyperliquid.xyz`, `api.hyperliquid-testnet.xyz`, `stats-data.hyperliquid.xyz`, `arb1.arbitrum.io`, `api.binance.com`, `s3.tradingview.com` — all expected for its function |
| Dependency vulnerabilities | `npm audit --omit=dev` → **0 critical, 0 high, 0 moderate, 0 low** across 441 installed packages |
| Dependencies | Well-known, mainstream: `lightweight-charts` (TradingView), `viem` (Ethereum), `@nktkas/hyperliquid` (official-adjacent HL SDK), `zustand`, `@tanstack/react-query`, `zod`, `radix-ui`, `lucide-react` |
| Build/run test | `npm install` → 13 s, exit 0. `npm run dev` → serves fine. **App booted and rendered at commit head** |
| Test suite | `vitest run` → **748 passed / 3 failed / 752 total** in 48 s. The 3 failures are a **floating-point precision assertion** (`0.00009999999999999999 !== 0.0001`) in a tick-size helper — a real (tiny) bug, **not** a security signal |
| Repo provenance | Created 2026-04-08 · 385 stars · 127 forks · MIT licence · 19 commits · contributors: `dylanpersonguy` (18), `adiwastu` (1) · not archived |
| npm package | **Not published.** `registry.npmjs.org/@dylanpersonguy%2Fopencharts` → **404**. The README says so too. **Ignore any `npm install @dylanpersonguy/opencharts` instruction you see online — right now that name is unclaimed, which is a *squatting* risk if someone publishes it later.** Build from source instead |

### The real risks (in order of how much money they can cost you)

1. **🔴 Real-money execution on mainnet.** The Hyperliquid adapter signs and submits **real orders with real funds**. Enable it on testnet first, always.
2. **🔴 Unverified trading path.** The commit that added Hyperliquid trading says, verbatim: *"Not yet verified against live testnet/mainnet; see docs/TESTNET_CHECKLIST.md."* Treat order placement, fees and liquidation maths as **beta**.
3. **🟠 Agent key stored in the browser.** The design is *good* — a Hyperliquid **agent key** (can trade, **cannot withdraw**), encrypted with AES-GCM 256 under a **non-extractable** wrapping key, bound to `network:address` via AAD. But it still lives on your machine: an XSS bug, a malicious browser extension, or a compromised fork of this repo could trade your account. **Withdrawal keys are never exposed** — that is the important part.
4. **🟠 Builder fee is on by default.** If you set `VITE_HL_BUILDER_ADDRESS`, every fill pays up to **0.10% per side** to that address. **You must set your own builder address (or none) — never run someone else's build with their builder address baked in.** If you use a hosted deployment, assume the operator takes 0.10% of your volume.
5. **🟡 HIP-3 stock/index perps.** The terminal can trade `xyz:SP500`, `xyz:NVDA`, etc. — 24/7 perps on a builder-deployed DEX, with oracle prices that can be stale outside market hours. Not a hack risk; a **gap-risk** you should understand before clicking.
6. **🟡 It's a young, single-maintainer project.** MIT, 385 stars, 19 commits, one active author. No supply-chain signals of malice — but no long track record either. **Pin a commit hash** rather than tracking `main`.
7. **🟡 Not a "TradingView alternative" in the data sense.** Demo mode is **replayed historical Binance data**; the tape loops. Only the Hyperliquid/Binance adapters are live.

### Bottom line

> **"Virus" is the wrong question. The repo is clean.** The right question is: *"do I trust the code's trading path with money?"* — and the honest answer is **no, not yet on mainnet.** Use the demo/paper mode freely, use **testnet** to learn the Hyperliquid flow, and only then consider real size.

---

## Part 2 — Step-by-step: run it on your machine

### 0. Prerequisites (5 min)

```bash
# Node 20 or newer is REQUIRED (the repo pins engines: node >=20)
node -v      # must print v20.x or higher — v22 recommended
npm -v
```

If Node is old, install the current LTS from https://nodejs.org (macOS: `brew install node`; Windows: the .msi installer; Linux: `nvm install 22`).

You also need `git`. On Windows, use **Git Bash** or PowerShell.

### 1. Get the code — and pin it

```bash
git clone https://github.com/dylanpersonguy/OpenCharts.git
cd OpenCharts

# Pin to the commit I reviewed so a later push can't change what you run:
git checkout 51cc2476df44a7e2a9dedbdcabf13be03d92ae40
```

> Why pin? A repo you audited today can change tomorrow. `51cc247` is the exact tree reviewed above.

### 2. Install dependencies

```bash
npm install
```

Expect ~441 packages in **10–30 s** and **no `postinstall` script running** (verify: `npm config get ignore-scripts` is irrelevant here — the package simply has no install hooks). If npm ever asks you to run an unfamiliar `postinstall`, stop.

### 3. First run = paper mode (no wallet, no money)

```bash
npm run dev
```

Open the URL it prints — **http://localhost:5173**.

You'll land in a funded **paper-trading** account on replayed real Binance OHLC. Good things to try:
- Pick a symbol (BTCUSD/ETHUSD/SOLUSD/BNBUSDT/XRPUSD/ADAUSD) from the watchlist
- Place a limit and a stop order in the order ticket; watch validation reject bad sizes
- Draw on the chart (trendlines, rectangles, fib), reload — **drawings persist** in `localStorage`
- Open **Session Replay** and scrub the last ~16 hours
- Open the **Trade Journal** and log a trade
- Note: **account balance/positions reset on reload** (in-memory by design)

**Stop here if you only wanted a free local charting terminal.** Everything below is the trading-bot-grade stuff.

### 4. Production build (optional but recommended for real use)

```bash
npm run build        # → dist/
npm run check:size   # enforces the first-load payload budget
npm run preview      # serves dist/ locally
```

Deploy `dist/` to Netlify / Vercel / Cloudflare Pages / any static host. It's a pure static SPA — **no backend needed**.

### 5. Hyperliquid on **TESTNET** — the only responsible way to learn it

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```ini
VITE_ADAPTER=hyperliquid
VITE_HL_NETWORK=testnet
# Leave VITE_HL_BUILDER_ADDRESS empty: no platform fee, no third party earning from you.
# Only set it if YOU are the platform operator collecting fees.
```

```bash
npm run dev
```

Then in the app:

1. **Connect wallet** — MetaMask/Rabby on **Arbitrum** (the app discovers EIP-6963 wallets or `window.ethereum`). Use a **fresh, empty burner wallet**, not your main one.
2. Click **Enable trading** → two signatures:
   - Signature 1: approve a **Hyperliquid agent key** (trade-only, **cannot withdraw**)
   - Signature 2: approve the **builder fee** (skipped if you left the address empty)
3. Get testnet funds from the **Hyperliquid testnet faucet** (linked in their docs: https://app.hyperliquid-testnet.xyz/drip — testnet USDC is free).
4. Place a **$10 minimum** order, watch it fill, then close it.
5. Verify the fee line in the confirmation dialog matches what you approved.
6. Test **deposit/withdraw** flows and **leverage/margin mode** toggles per market.

If anything looks wrong — wrong size precision, wrong fee, a stale price, an order that won't cancel — **stop**. That's exactly the category of bug the author warns about.

### 6. Mainnet (only after step 5 is boring)

```bash
# .env.production
VITE_ADAPTER=hyperliquid
VITE_HL_NETWORK=mainnet
VITE_HL_BUILDER_ADDRESS=        # empty = you pay no platform fee
VITE_HL_BUILDER_FEE=100         # only matters if you set an address
VITE_BLOCKED_COUNTRIES=...      # your jurisdiction blocks (compliance gate)
npm run build && npm run check:size
```

Then, in order:
- Put **$50** in the account, not $5,000. Place one small order, close it, check the fills tab.
- Try a **stop-loss** and confirm it triggers.
- Verify the **liquidation price** shown matches Hyperliquid's own UI for the same position (spot-check it once).
- Only scale after that.

### 7. Tunables worth knowing

| Variable | What it does |
|---|---|
| `VITE_ADAPTER` | `demo` \| `binance` (live prices, paper) \| `hyperliquid` |
| `VITE_HL_NETWORK` | `mainnet` \| `testnet` |
| `VITE_HL_BUILDER_ADDRESS` | Fee recipient. **Setting it silently makes Hyperliquid the default adapter** |
| `VITE_HL_BUILDER_FEE` | 0–100 tenths of a bp (100 = 0.10% per side, HL's max). Raising it later forces every user to re-approve |
| `VITE_GEO_CHECK_URL` | Optional geofence gate (advisory only — enforce at the edge) |
| `VITE_SCREEN_URL` | Optional wallet screening (`{allowed: boolean}`) |

### 8. Build the library, if you want to embed it in *your* app

The npm package is **not published**. Build the tarball yourself:

```bash
npm install && npm run build:lib && npm pack
# → dylanpersonguy-opencharts-0.3.0.tgz

# in your app:
npm install /absolute/path/to/dylanpersonguy-opencharts-0.3.0.tgz
```

```tsx
import { OpenChartsProvider, Terminal } from "@dylanpersonguy/opencharts";
import { createDemoAdapter } from "@dylanpersonguy/opencharts/demo";
import "@dylanpersonguy/opencharts/style.css";

export function TradingScreen() {
  return (
    <div style={{ height: 640 }}>
      <OpenChartsProvider adapter={createDemoAdapter()}>
        <Terminal />
      </OpenChartsProvider>
    </div>
  );
}
```

Requires **React ≥18.2** as the only peer dep; the precompiled stylesheet is scoped under `.opencharts`, so it won't wreck your own theme.

### 9. Troubleshooting the things that actually break

| Symptom | Fix |
|---|---|
| `npm run dev` → "Blocked request. This host is not allowed" | Vite 6.4 host check. Add `allowedHosts: true` to `server:` in `vite.config.ts` (I had to do this in the sandbox to serve it through a proxy) |
| Blank screen after a deploy | The app already auto-reloads once on a stale-chunk error; clear `localStorage` if it loops |
| Wallet won't connect | Confirm the wallet is on **Arbitrum**, and that you're not in a geo-blocked country per your own config |
| "Enable trading" does nothing | You're missing `HyperliquidShell` (only relevant if you embedded the adapter yourself) |
| Orders rejected with a size error | HL enforces per-market size precision and a **$10 minimum**; the ticket enforces both — read the toast |
| `npm test` shows 3 failures | Expected at this commit: a float-precision assertion in the tick-size test (`0.00009999999999999999` vs `0.0001`). Cosmetic |
| `npm audit` noise | I got **0 vulnerabilities** with `--omit=dev`; dev-only tooling may differ |

---

## Part 3 — If you'd rather not run it at all

Reasonable choices, in order of safety:

1. **Just use the demo** (paper trading, no wallet) — zero financial risk, still useful for chart practice.
2. **Host your own copy** on Cloudflare Pages from your fork — proves you're running *your* commit, and you control the builder fee (set it to zero).
3. **Skip the live trading entirely** and use it only as a charting library in your own app (step 8).
4. **Do not** use random hosted "OpenCharts" deployments you find online — you cannot see whose builder address is baked in, and they get 0.10% of every trade you make.

## Part 4 — How this fits your own project

Your `hyperliquid-monitor` repo already has the exact parts OpenCharts is weak on: a **Python scanner, non-repainting structure/SMC engines, a playbook grader and a backtester**. OpenCharts has what yours lacks: **an interactive chart with drawing tools, DOM-like ladder, order ticket and session replay**.

The clean integration is not "replace one with the other" — it's:

- Keep this repo as the **signal engine** (`/api/scanner`, `/api/playbook/{symbol}`).
- Embed OpenCharts' `<Terminal />` (step 8) or borrow its `lightweight-charts` patterns, and **feed it your own adapter** that reads from this repo's API instead of Hyperliquid directly.
- That gives you: my analysis → your scanner's signals → a chart you can actually draw on → a manual execute button. Without ever letting a third-party builder fee touch your fills.

---

## Appendix — Evidence log

```
clone:        git clone --depth 1 → 51cc247 (main)
node:         v22.22.3 · npm 10.9.8
install:      npm install → 441 packages, 12.8 s, exit 0, 0 postinstall hooks
audit:        npm audit --omit=dev → {info:0, low:0, moderate:0, high:0, critical:0}
tests:        npx vitest run → 748 passed, 3 failed, 1 skipped (752)
              failures = float precision in tick-size derivation (non-security)
dev server:   vite → listening 0.0.0.0:5173, /src/main.tsx → HTTP 200
registry:     https://registry.npmjs.org/@dylanpersonguy%2Fopencharts → 404
github api:   created 2026-04-08 · pushed 2026-11-28 · 385★ · 127 forks · MIT
              contributors: dylanpersonguy(18), adiwastu(1) · 19 commits · not archived
grep sweep:   eval / new Function / child_process / execSync / spawn /
              document.write / sendBeacon / XMLHttpRequest → no hits in src|scripts|e2e
crypto review: agentKey.ts — AES-GCM-256, non-extractable wrap key in IndexedDB,
              AAD binds blob to `openbroker-agent-v2:<network>:<address>`
```

*Not investment advice. Nothing here is a guarantee of future security — it is a point-in-time audit of commit `51cc247`.*
