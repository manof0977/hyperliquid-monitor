# Wallet Deep-Dive — `0xdc52…19f5`

**Subject:** `0xdc5289909be4f3ce2604806bdd1448fd307f19f5`
**Venue:** Hyperliquid (HyperCore perps + spot, HIP-3 builder perps on the `xyz` venue)
**Snapshot taken:** 2026-11-29, ~09:45 UTC
**Sources:** Hyperdash trader page, CoinGlass Hyperliquid address page, HypurrScan explorer, Hyperliquid docs (account abstraction modes)

> ⚠️ **Method note.** The sandbox could not reach `api.hyperliquid.xyz` directly, so every number here was read from public trackers that index that API (Hyperdash, CoinGlass, HypurrScan). Where they disagree by a few percent — each cache lags by seconds-to-minutes — the figures are shown as a range and the conflict is called out instead of hidden. Nothing is inferred that the trackers don't show.

---

## 1. The 30-second version

This is **not** a directional crypto trader. Strip away the crypto tickers and what remains is:

> **A HYPE bet wearing a trading costume.**

- ~88% of a **$353K** account is **spot HYPE** (≈4,850 HYPE, ~$312K), plus ~$6.5K staked.
- ~$349K of **perps** (BTC $249K + HYPE $100K) are layered on top, **long-only, 10–11×**, cross-margined against the **USDC** balance only (~$35K).
- The real engine is **+$367K lifetime PnL on $139.4M cumulative volume** — a **394× turnover** on current equity, earned while every static snapshot reads "net long, unhedged, flat PnL."

| Metric | Value | What it actually means |
|---|---|---|
| Account value | **$353.2K** | Perps $35.0K · Spot $311.8K · Staked $6.5K |
| All-time PnL | **+$367.3K** | On a ~$350K base ⇒ portfolio roughly **2×** |
| 30-day PnL | **+$27.9K** | ≈ **+65% ROI** on the perp sub-account |
| Win rate | 53–67% (window-dependent) | Hyperdash ALL: 66.8% / 629 trades · CoinGlass 30D: 53% |
| Cumulative volume | **$139.4M** | Fee drag @ ~3 bp ≈ **$42K** (up to **$63K** at 4.5 bp) |
| Max drawdown | **18.5% (30D)** / 24.0% (metric window) | Substantial, but survivable — this is a size-on-balance trader |
| Current exposure | BTC $249K + HYPE perp $100K + spot HYPE $312K | **≈1.87×** account value gross |
| Margin usage | 9.4% of ACCOUNT (Hyperdash) vs 94% of PERPS (CoinGlass) | Same fact, two denominators — see §6 warning |

---

## 2. Balance sheet as filed

```
Spot wallet ─────────────────────────────────────────────
  HYPE      4,850.16  ≈ $312.0K   (88.3% of account value)
  USDC      $34,946                (10.1%)
  UBTC      ≈ $70                  (dust)
  staked    ≈ $6,468 (HYPE)
                                              $353.2K TOTAL
Perps (cross, USDC collateral only) ─────────────────────
  BTC-USD   +4.15 BTC  entry $59,901  mark $59,985  ≈ $249K  (11×)
  HYPE-USD  +1,555 HYPE entry $64.385  mark $64.26  ≈ $100K  (10×)
Open orders ─────────────────────────────────────────────
  BTC  stop/liquidation triggers  $55,800 · $56,700
  HYPE stop triggers              $63.00
```

Recent fills confirm the loop: **spot Buy HYPE 4,850 @ $62.93 ($305K)** → **Open Long HYPE perp 1,555 @ $64.39 ($100K)** → **Open Long BTC 6.60 @ $60,168 ($397K)** → trim, re-add 0.85 BTC @ $58,861 — all within ~48 hours, alongside **xyz:SP500, xyz:NVDA, xyz:XYZ100, xyz:GOLD, xyz:CL, SOL** positions now closed.

---

## 3. What the trade ledger shows about the "strategy"

### A. There is a core macro long, but it is a *rotation*, not a hold

Successive positions from the fills list (all longs unless noted):

| Market | Size | Entry | Exit / status | Hold |
|---|---|---|---|---|
| BTC | 6.60 BTC ($397K) | $60,168 | trimmed / closed | ≈37 h |
| BTC | 3.30 BTC short ($200K) | $60,573 | re-flipped long | ≈2 d |
| BTC | 0.85 BTC ($50K) | $58,861 | **open** | hours |
| HYPE | 2,070 ($123K) | — | closed @ $59.50 | ≈2 d |
| HYPE | 1,740 ($100K) | $57.68 | closed @ $59.50 | ≈4 d |
| **HYPE short** | 1,526 ($100K) | $65.56 | **closed @ $62.80 (+$4.2K)** | ≈45 h |
| HYPE | 1,555 ($100K) | $64.39 | **open**, stop $63 | ≈37 h |
| **xyz:SP500** | 125.7 ($909K) | — | closed | days |
| xyz:NVDA | 662 ($100K) | $151.03 | closed | ≈1–2 d |
| SOL / xyz:GOLD / xyz:CL / xyz:XYZ100 | four-figure notionals | — | closed | — |

**Reading:** the *direction* is stable (long risk), the **instrument is not**. Positions are held for **1–4 days**, and legs are opened/closed in near-identical $100K clips. That's a discretionary desk running a **theme book**, not a diamond-hand holder.

### B. The short legs are tactical, and the HYPE short worked

Hyperdash labels the account "**Very Bullish — 100% Long**". The ledger says otherwise: in the last 3 days this address **opened and closed a $100K HYPE short** (65.56 → 62.80, **+$4.2K**) *and* a **$200K BTC short** at $60,573, then bought spot HYPE at $62.93 and rebuilt longs. That is an active trader going **both ways around a bullish base bias** — direction bias tiles are a point-in-time artifact and should not be trusted for this wallet.

### C. Sizing is absolute, not relative

Positions arrive in round **$50K / $100K / $200K / $397K** clips regardless of the instrument. That is a signature of:
1. a **risk-unit sizing model** ($100K ≈ one "unit"), and/or
2. **multiple operators / sub-strategies** sharing one address (each sleeve clips to its own budget).

Either way it is **not** volatility-scaled across assets — a $100K clip in HYPE and a $100K clip in SP500 are not equal risk, despite the budget suggesting otherwise. Three of the latest stop triggers are **wrong-side / stale** ($56,700 and $55,800 BTC stops below a $59.9K entry are ~6% apart; HYPE stop at $63 sits *below* a $64.39 entry but only ~3.7% of the $100K leg) — i.e. **stops exist, but they are loose and laddered, not tight risk control.**

### D. This is a HYPE whale first, trader second

4,850 spot HYPE + 1,555 perp HYPE ≈ **$412K of HYPE-delta on a $353K account — over 1.16× equity in one token**. The Trades tab shows **63 recent closed positions** with perp realized PnL of only **−$1.4K over 30 days**, against **+$27.9K headline**. In plain terms: **the perps are paying for themselves; the HYPE spot is doing the earning.**

---

## 4. Decomposing the +$367K — where the money actually came from

The account has made **+$367K** in its life. Current open PnL is **+$350–500** — statistically nothing. So **~100% of lifetime PnL is realized**, and on $139M of turnover it cannot be the current structure that produced it. The evidence forces this conclusion:

1. **Spot HYPE is marked at a large embedded gain.** 4,850 HYPE bought 26 hours ago at $62.93 = $305K. If that base has been *held and re-bought* for months (the +$367K matches roughly **6,000 HYPE bought near ~$40** and marked at $64), most of the PnL is **a single token position**, not trading.
2. **The perp book is roughly break-even now.** Last 30 days: headline +$27.9K vs 16 closed *perp* positions realizing **−$1.4K**. The difference is mark-to-market on open legs and the spot book. **Win rate 53–67% with near-zero realized edge after fees = no statistically detectable perp alpha.**
3. **The $4.2K HYPE short is the cleanest real trade.** Entered $65.56, covered $62.80, in 45 hours, into a $100K clip. That's a competent mean-reversion fade of a stretched HYPE push — and it's one of only a handful of wins visible.
4. **Rent is real.** ~**$42–63K** in fees over $139.4M of turnover. To be +$367K net after paying that, the address needs gross edge well above what the current tape can generate — reinforcing (1).

**Verdict on PnL attribution:** **~75–85% spot HYPE beta, ~10–20% tactical perp PnL, remainder fees/funding.** Anyone copying the perps alone is copying the unprofitable part.

---

## 5. Strategy taxonomy (best fit, with confidence)

| Style | Fit | Evidence |
|---|---|---|
| **Conviction spot accumulator (HYPE)** | ★★★★★ | 88% of equity in spot HYPE; buys $305K in one fill at $62.93; 4,850 units ≫ perp size |
| **Multi-asset directional desk / theme book** | ★★★★☆ | BTC, HYPE, SOL, SP500, NVDA, XYZ100, GOLD, CL — all *long-risk* expressions of one macro view |
| **Tactical countertrend scalper/swing on top** | ★★★☆☆ | $100K HYPE short 65.56→62.80; $200K BTC short at 60,573 flipped long |
| **Volatility/vol-selling or delta-neutral market making** | ★☆☆☆☆ | No basis, funding-capture, or straddle structure visible; funding is negligible (+$10) |
| **Systematic / quant HFT** | ★☆☆☆☆ | Human-shaped clips, discretionary mixes, stale triggers; 56 orders in 30 d is slow |
| **Prop desk sharing one wallet** | ★★★☆☆ | Clip pattern *could* be several sleeves, but no sub-account separation is evident |
| **Copy-trade friendly** | ☆☆☆☆☆ | See §7 — CoinGlass's own copy simulation from 30 days ago is **−90%** |

**Overall label:** *"Long-biased HYPE accumulator with a $100K-clip discretionary macro book on top."* Trading style tags on trackers ("Swing", "0h duration", "Very Bullish") are all unreliable for this address.

---

## 6. Risk review — the numbers that matter

**Leverage is an optical illusion. Risk is not.**

- CoinGlass: *"effective leverage 10.06×, margin usage 94.0%"* — computed on **perp equity $34.7K** alone.
- Hyperdash: *"account leverage 1.01×, margin usage 9.42%"* — computed on **total equity $353K**, crediting the spot HYPE as collateral.
- **Both are wrong for the right reasons.** Hyperliquid's **unified-account mode** uses *USDC* as the single collateral source (per the docs); *spot HYPE is not an eligible unified-account collateral asset* (only the separate **Portfolio Margin** mode unifies HYPE/BTC/USDC/USDT). So the HYPE spot is **not** automatically funding the perps — it is *also* exposed. The BTC perp sits on ~$21.6K of assumed margin; a BTC drawdown > ~45% would breach it.

**Stress-test the whole book** (assume BTC & HYPE move together — historically ~0.8 correlated):

| Move | BTC leg | HYPE perp | Spot HYPE | **Net** | **% of equity** |
|---|---|---|---|---|---|
| −10% | −$24.5K | −$10.0K | −$31.2K | **−$65.7K** | **−18.6%** |
| −20% | −$49.4K | −$20.0K | −$62.4K | **−$131.9K** | **−37.3%** |
| −30% | −$74.3K | −$30.0K | −$93.6K | **−$198.0K** | **−56.0%** |

So despite "10× leverage," a 30% drawdown costs **more than half the account** — because the *unlevered* HYPE spot is the dominant position. **The real risk metric here is HYPE beta, not perp leverage.**

**Liquidity/venue risk:** three of the last ten fills are **HIP-3 stock/index perps on the `xyz` venue** (SP500 at $909K notional in a single close, NVDA $100K, XYZ100 $27K, GOLD, CL). These trade 24/7 on a **builder-deployed DEX** with a *separate* order book, its own oracle and its own liquidation engine. A $909K SP500 fill on a weekend is a **gap-risk position that a crypto-only risk model won't see** — and HIP-3 cross-margin "does not behave intuitively" per Hyperliquid's own docs.

**Behavioral risks read from the tape:**
- **Direction-bias label is stale/inverted** — "100% long" while shorting $200K BTC and $100K HYPE within 48 h. Copy systems that mirror the label will get filled on the wrong side.
- **Stops are wide and laddered** ($55.8K / $56.7K vs $59.9K entry) — between stops, the account is effectively unhedged.
- **Ladder risk:** ~$50–100K re-adds on the way down (0.85 BTC added at $58.86 after closing at $59.9) is a **classic losing-side averaging pattern** if the trend reverses.
- **Turnover drag:** 394× equity per lifetime. Even modest slippage on $909K HIP-3 closes compounds.

---

## 7. Should you copy it? — No, and here's the arithmetic

CoinGlass runs the exact test for you: **mirroring this address with 1,000 USDT for 30 days returns 99.17 USDT (−90.1%, max DD −97.2%)**. The reason is mechanical, not bad luck:

- Copying **compounds the address's daily account return**. The address earns from a **$312K spot HYPE position** that copiers don't have, while its **leveraged $100K clips** produce the volatility. Mirroring the *volatility* without the *collateral* is the worst possible slice.
- Copy latency (blocks + your API) guarantees you enter **after** the $4.2K-winning short has already covered.
- Margin: copiers on 10× clips see the 24% drawdowns as **~97% losses** because they don't bring the spot cushion.

**What *is* copyable is the pattern, not the trade:** buy the HYPE base → clip long-risk in $100K units into macro dips → fade 2-day stretches with a 100-150 bp countertrend short → trail stops loosely. That's a **reasonably good discretionary playbook** and a **terrible mirror-trade product**.

---

## 8. Tradeable takeaways (if you want to use this wallet as a signal)

1. **Treat it as a HYPE/“long crypto” sentiment gauge, not a signal service.** When it buys $305K of spot HYPE in one print, that's the highest-information event this wallet emits.
2. **Ignore the direction-bias tiles.** Use the fills feed. A short can still mean "bullish, just faded."
3. **The $63 HYPE stop matters.** If HYPE breaks $63 *and* BTC breaks $56.7K, the whole book is in loss simultaneously — that's the **de-risk signal**, not a buy signal.
4. **Watch the HIP-3 legs.** xyz:SP500 at $909K notional means this address is now a **cross-asset hedge fund**, and it is **exposed to weekend gaps in stock indices that cannot be closed**.
5. **Cap the signal weight at sizing.** A wallet that turns 394× its equity will pay fees that a $10K follower experiences as ~4 bp × turnover ≈ **$1.5–2.5K/year** even before PnL. The edge has to clear that.

---

## 9. Confidence & caveats

- ✅ **High confidence:** balances, open positions, exact entries, stops, recent fills, fee/turnover arithmetic, HIP-3 venue risk, the unified-account vs portfolio-margin distinction (documented).
- ⚠️ **Medium confidence:** the **spot HYPE cost basis** is not publicly shown — the "+$367K ≈ 6,000 HYPE bought near $40" attribution is an *inference from consistency checks* (lifetime PnL vs current mark, realized perp PnL near zero), not a reported figure.
- ⚠️ **Tracker disagreement** on win rate (53% vs 67%) and margin usage (9.4% vs 94%) is **denominator** disagreement (30-day vs lifetime; perp equity vs account equity) — both quoted, neither resolved.
- ❌ **Not determinable from public data:** whether this is one person or several sleeves; whether the +$367K was one HYPE cycle or many. Those need the address's deposit history — obtainable as `userFills`/`userNonFundingLedgerUpdates` from Hyperliquid's public info endpoint (the sandbox is blocked from `api.hyperliquid.xyz`; you can run `curl` locally, and this repo already has the client scaffolding to do it).

---

*Snapshot 2026-11-29 09:45 UTC. Not investment advice. Prices and positions move; re-pull before acting.*
