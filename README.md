# Token Radar

![Token Radar](https://make.fun/badge/token-radar-01.svg)
![Rank](https://make.fun/badge/token-radar-01/tao880511/token-launch-radar/rank.svg)
![Reward](https://make.fun/badge/token-radar-01/tao880511/token-launch-radar/reward.svg)

A token launch radar for the [make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01): it ranks pre-token protocols by an implied value — what a token would be worth if the protocol launched one today — and gives every protocol a farm plan.

## What it does

- Reads the sealed DefiLlama snapshot (`/input/snapshot.json`, 758 protocols as of 2026-11-14).
- Covers the whole 40-protocol watchlist, plus every other pre-token protocol below the $50M floor that passes the watchlist's own rule against wrapped, staked and bridged products — 178 rows in all.
- Values each protocol with the **radar-2** model, calibrated on the snapshot itself: each category's base multiple is the median market-cap-over-TVL of its listed peers, shrunk toward the market median and clamped, then moved by seven-day growth, age with no token, and chain breadth. No protocol name is special-cased.
- Writes `board.json` (ranks, implied values, farm plans), a static offline dashboard, three screenshots, and `dossier.json`.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to the kit>/input/snapshot.json
```

Node 22.18 or later, standard library only, no dependencies. The program is deterministic: two runs write byte-identical output.

## The model (radar-2)

```
implied = round( tvl_usd x category multiple
  x (1 + clamp(change_7d, -60, 120) / 100 x 0.5)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4)
  x (1 + min(chains - 1, 4) x 0.02) )
```

The category multiple is the median market-cap-over-TVL of the listed protocols in the same category, shrunk toward the whole market's median (0.2138 across 128 listed protocols) with a prior of 3, clamped to 0.02–2.00. A category with no listed peers uses the market median. Age is the time since DefiLlama first listed the protocol; unknown age uses 365 days.

Implied value is an estimate, not a price, and not a prediction that a token launches. Farm plans are steps for a position worth holding on its own merits; no airdrop is promised.

## Layout

- `main.ts` — the entry program (root).
- `lib/model.ts` — the radar-2 model, the board builder, and the farm plans.
- `dashboard/` — the offline page: `index.html`, `app.css`, `app.js`. It reads `data.js` beside it and needs no network.
- `screenshots/` — the board, a protocol's detail view, and a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit.
- `.makefun/owner.json` — the claim file naming the payout wallet.
