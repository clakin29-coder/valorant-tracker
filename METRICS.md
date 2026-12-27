# VALPULSE – Metric & Analysis Formula Documentation

All metrics and analytics in VALPULSE are implemented as deterministic pure functions in `packages/shared/src/analytics/` and covered by Vitest unit tests.

---

## 1. Core Combat Metrics (`metrics.ts`)

| Metric | Formula | Edge Cases |
| :--- | :--- | :--- |
| **Winrate (%)** | $\frac{\text{Wins}}{\text{Wins} + \text{Losses}} \times 100$ | Draws excluded from denominator when decided games exist; returns `null` if 0 matches. |
| **K/D** | $\frac{\text{Kills}}{\max(1, \text{Deaths})}$ | Rounded to 2 decimals. |
| **KDA** | $\frac{\text{Kills} + \text{Assists}}{\max(1, \text{Deaths})}$ | Rounded to 2 decimals. |
| **ACS** | $\frac{\sum \text{Score}}{\sum \text{RoundsPlayed}}$ | Round-weighted across multiple matches; `0` if 0 rounds. |
| **ADR** | $\frac{\sum \text{DamageDealt}}{\sum \text{RoundsPlayed}}$ | Round-weighted across multiple matches; `0` if 0 rounds. |
| **Headshot % (HS%)** | $\frac{\text{Headshots}}{\text{Headshots} + \text{Bodyshots} + \text{Legshots}} \times 100$ | Returns `null` if total hits = `0`. |
| **KAST (%)** | $\frac{\text{KAST Rounds}}{\text{Total Rounds}} \times 100$ | A round counts if the player achieved at least one of: **K**ill, **A**ssist (listed in `kill.assistants`), **S**urvived (0 deaths in round), or **T**raded (a teammate killed the player's killer in the same round within `5,000 ms`). |

---

## 2. Trends Over Time (`analysis.ts` → `computeTrendAnalysis`)

- Matches are sorted chronologically (`started_at` ascending).
- **Recent Window:** last $N$ matches (default $N = 20$).
- **Previous Window:** up to $N$ matches immediately preceding the recent window.
- **Minimum Sample Guard:** Deltas (`recent - previous`) are only calculated and shown when **both** windows have at least `minSampleMatches` (configurable, default `5`). Otherwise `hasEnoughData = false` and the UI displays an insufficient-sample notice.
- **Rolling Series:** Each match includes a 5-match rolling average for ACS and Winrate.

---

## 3. Strengths & Weaknesses (`analysis.ts` → `computeStrengthsAndWeaknesses`)

- Each Agent and Map is compared against the player's own overall baseline in the active filter.
- **Minimum Sample Guard:** If `matchesPlayed < minSampleMatches` (default `5`), the classification is strictly `insufficient_sample` (no claim made).
- When `matchesPlayed >= minSampleMatches`:
  - **Strength:** Winrate delta $\ge +5.0\text{ pp}$, OR non-negative Winrate delta with ACS delta $\ge +15$ or K/D delta $\ge +0.15$.
  - **Weakness:** Winrate delta $\le -5.0\text{ pp}$, OR non-positive Winrate delta with ACS delta $\le -15$ or K/D delta $\le -0.15$.
  - **Neutral:** All other sufficient-sample entries.

---

## 4. Round Analysis (`analysis.ts` → `computeRoundAnalysis`)

### First Bloods & First Deaths
- For every round with at least one kill, kills are sorted by `time_in_round_ms` ascending.
- The first kill's `killer_puuid` earns a **First Blood (FB)**; its `victim_puuid` receives a **First Death (FD)**.
- **FB / FD Rate:** $\frac{\text{FB or FD}}{\text{Total Rounds}} \times 100$.
- **Round Winrate after FB / FD:** Share of FB (or FD) rounds won by the player's team (guarded by `minSampleRounds`, default `10`).

### Clutches (`1vX`)
- Replays each round's kills in chronological order while tracking the alive sets of both teams.
- At the exact kill where the player becomes the **last surviving member of their team** (`aliveTeam.size === 1`) with $X \in \{1..5\}$ enemies still alive (`aliveEnemies.size >= 1`), one `1vX` attempt is recorded.
- Counted as a **Clutch Win** if the player's team wins the round (by elimination, detonation, defuse, or time).

### Economy Categories (Transparent & Configurable)
All thresholds are configurable in **Settings** and displayed directly in the UI:
1. **Pistol Rounds:** Round index `0` and `12` in Standard modes (Competitive, Unrated, Premier), or `0` and `4` in Swiftplay.
2. **Eco Rounds:** Non-pistol rounds where the player's team average `loadout_value` $\le \text{ecoMaxCredits}$ (default `1,999` credits).
3. **Half / Force Buy:** Non-pistol rounds strictly between `ecoMaxCredits` and `fullBuyMinCredits` (default `2,000`–`3,899` credits).
4. **Full Buy Rounds:** Non-pistol rounds where the player's team average `loadout_value` $\ge \text{fullBuyMinCredits}$ (default `3,900` credits).

---

## 5. Tilt Check (`analysis.ts` → `computeTiltCheck`)

> **Important:** Tilt Check strictly reports observed statistical correlations in stored matches and never asserts causation.

- **After Loss Streak:** Buckets each match by the number of consecutive losses immediately *preceding* it (`0`, `1`, `2`, `3+`). A win resets the streak to `0`.
- **Time of Day:** Groups matches by local start hour into `Morning (06:00–11:59)`, `Afternoon (12:00–17:59)`, `Evening (18:00–23:59)`, and `Late Night (00:00–05:59)`.
- **Session Position:** A new session starts whenever the gap between the previous match's end (`started_at + game_length_ms`) and the next match's `started_at` exceeds `sessionGapMinutes` (configurable, default `45` minutes). Matches are bucketed as `Match 1`, `Match 2`, `Match 3`, and `Match 4+`.
- Buckets below `minSampleMatches` are flagged as insufficient sample.

---

## 6. Friends Comparison (`analysis.ts` → `computeSquadAndAgentCombos`)

- **Side-by-Side Metrics:** Aggregated stats computed identically for every tracked player under the active filters.
- **Squad Winrates (Duo / Trio / 4-Stack / 5-Stack):** Tracked players in each match are grouped strictly by `team_id`. Matches where friends played on *opposite teams* are excluded.
- **Agent Combinations:** Same-team tracked players' agents are sorted alphabetically (e.g., `Jett + Omen`) so order does not split identical compositions.
