# VALPULSE – Private Valorant Tracker

Local full-stack web app to track, analyze, and compare your Competitive Valorant matches and those of consented friends — with a tracker-style dark UI, isolated Deathmatch lobby rank scoreboards, minimap heatmaps, and evidence-backed improvement tips.

## Features

- **Players & Sync:**
  - Add/remove your own Riot ID (`Name#Tag`) and consented friends (explicit consent confirmation required in the UI).
  - Manual & configurable automatic sync, plus incremental older Competitive match backfill via MMR/stored history.
  - Central rate-limit queue (`X-RateLimit-*` header awareness + HTTP `429` backoff) behind a swappable `MatchDataProvider` interface (`HenrikDevProvider` + offline `FixtureMatchProvider`).
  - Match deduplication by `match_id`, permanent local SQLite storage with migrations, and personal-data deletion/anonymization when a player is removed.
- **Ranked Dashboard & Match Details:**
  - Tracker-style dark layout with official Valorant agent portraits, rank icons, weapon silhouettes, role icons, and map banners cached from `valorant-api.com`.
  - Current rank, peak rank, interactive RR progression chart, Hitbox Accuracy breakdown, Roles, Top Weapons, Top Maps, Top Agents, Form strip, and day-grouped match feed.
  - Core metrics (`K/D`, `KDA`, `ACS`, `ADR`, `DDΔ`, `HS%`, `KAST`, `Winrate`) with Timeframe, Act, and Mode filters.
  - Full 10-player Match Detail scoreboard and 2-row round outcome timeline with economy & kill feed.
- **Deathmatch (Last 6) — Strictly Isolated:**
  - Dedicated **Ranked | Deathmatch (Last 6)** switcher in the Dashboard profile banner.
  - Stores only the latest 6 Deathmatches (FFA scoreboard & live lobby **Current Ranks** + **Average Rank** via 24h SQLite rank cache).
  - Completely excluded from Ranked stats, match counts, Analysis, Heatmaps, Friends Comparison, and Tips.
- **Analysis & Friends Comparison:**
  - Performance trends (recent 20 matches vs. prior window) and Agent/Map strengths & weaknesses with minimum-sample guards.
  - Side-by-side Friends Comparison plus same-team Duo/Trio/Stack and Agent Combo winrates.
  - Round Analysis: First Bloods, First Deaths, 1vX Clutches, and winrates across Pistol, Eco, Half-Buy, and Full-Buy rounds (configurable thresholds).
  - Non-causal Tilt Check (loss streaks, time of day, match position within configurable session breaks).
  - All metric formulas are documented in [METRICS.md](./METRICS.md).
- **Minimap Heatmaps:**
  - Kill & Death heatmaps projected onto official `valorant-api.com` minimaps with Agent, Side (`Attack`/`Defense`), Timeframe, Kill Position (`My Position` vs. `Victim Position`), and callout alignment overlays.
- **Tips (Rule-Based + Optional Gemini AI):**
  - Deterministic local `RuleBasedTipProvider` with centralized thresholds, minimum-sample guards, and exact metric citations.
  - Optional `GeminiTipProvider` (Google AI Studio Free Tier) triggered strictly on-demand, cached in SQLite, sending only anonymized aggregate statistics (never Riot IDs, names, tags, or PUUIDs).

## Tech Stack

- **TypeScript (strict)** monorepo (`packages/shared`, `packages/backend`, `packages/frontend`)
- **Frontend:** Vite + React
- **Backend:** Node.js + Fastify
- **Database:** SQLite (`node:sqlite` with automatic migrations)
- **Tests:** Vitest

## Project Structure

```text
packages/
├── shared/    # Shared types, pure analytics/metrics, heatmap coordinate math, rule-based tip engine
├── backend/   # Fastify API, SQLite migrations & repository, HenrikDev/Fixture providers, rate-limit queue, Gemini tips
└── frontend/  # React + Vite dark-mode UI, Valorant assets context, charts, minimap canvas
```

## Setup & `.env` Configuration

### 1. Install dependencies
```bash
npm install
```

### 2. Create `.env`
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

#### HenrikDev Valorant API Key (required for Live mode)
1. Open [https://api.henrikdev.xyz/dashboard/](https://api.henrikdev.xyz/dashboard/) and sign in with Discord.
2. Go to **API Keys** → **Generate New Key** (Basic tier: 30 requests/min).
3. Add `HENRIK_API_KEY=HDEV-...` to `.env`.
   - With `DATA_PROVIDER=auto` *(default)*, the app uses the live HenrikDev API when `HENRIK_API_KEY` is set and falls back to offline **Fixture Mode** when empty.

#### Optional: Gemini AI Tips (Free Tier)
The app works 100% without a Gemini API key (using the local rule-based tip engine). To enable on-demand AI tips:
1. Create a free API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Set in `.env`:
   ```env
   GEMINI_API_KEY=AIza...
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. Restart the backend. **No Riot IDs, names, tags, or PUUIDs are ever sent to Gemini** — only anonymized aggregated statistics.

## Running the App

### Development (Backend + Frontend)
```bash
npm run dev
```
- Frontend: `http://127.0.0.1:5173`
- Backend API: `http://127.0.0.1:3001`

### Tests, Typecheck & Production Build
```bash
npm test
npm run typecheck
npm run build
```

## Privacy & Security
- Players can only be added after confirming explicit consent in the UI.
- Removing a player deletes their profile, rank/RR history, cached tips, and exclusive matches; in shared matches with other tracked players, their name, tag, and ID are anonymized.
- `.env` and `data/*.db` are strictly git-ignored — API keys never leave the backend and are never committed to Git.
