# Pseudo-Random & Dynamic Pool-Scoped Song Cooldown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add seeded pseudo-random song selection with a room-wide (and single-player) non-resetting play history whose cooldown window scales dynamically with the currently selected song pool size, without ever flushing cooldown when switching topics, artists, languages, or modes.

**Architecture:** Store a single append-only, monotonically sequenced play log (`CooldownState`: `{ seq, lastPlayedSeq }`, capped at 2,000 entries) per room (persisted in `RoomDO` storage) and per browser (`localStorage` for single-player classic). On each game start, project `lastPlayedSeq` onto the *current* filtered `eligible` pool only, compute `W = computeCooldownWindow(eligible.length)`, and draw songs via a seeded Mulberry32 PRNG across 3 priority tiers (`neverPlayed` → `agedOut` → `inCooldown` LRU oldest-first) while preserving multi-language and multi-category balance.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Persistent Play History (Never Reset on Topic Switch)"
        H["CooldownState { seq, lastPlayedSeq: Record&lt;songId, seq&gt; }"]
    end

    subgraph "shared/cooldown.ts"
        E["Filtered eligible Pool (size N)"] --> P["partitionByCooldown(eligible, state)"]
        H --> P
        P --> W["W = computeCooldownWindow(N) = min(800, floor(N * 0.65))"]
        P --> T1["Tier 1: neverPlayed"]
        P --> T2["Tier 2: agedOut (rank &gt; W in pool)"]
        P --> T3["Tier 3: inCooldown (top W, sorted LRU oldest-first)"]
        T1 --> D["pickSongsWithCooldown (Seeded PRNG + Balanced Lang/Cat)"]
        T2 --> D
        T3 --> D
    end

    subgraph "Callers"
        R["worker/roomLogic.ts (RoomEngine)"] --> D
        DO["worker/roomDO.ts (ctx.storage)"] <--> R
        SP["src/lib/singlePlayer.ts (Classic only)"] --> D
        LS["src/lib/storage.ts (localStorage)"] <--> SP
    end
```

**Tech Stack:** TypeScript, Vitest, React 19, Vite, Cloudflare Workers + Durable Objects (`RoomDO`).

**Spec:** User request in conversation (`56b5eadd-bbf9-4e1d-8c7d-8212226070c1`):
1. Apply seeded pseudo-random selection so played songs in the same room do not reappear in the short term across large catalogs.
2. Cooldown pool size scales dynamically with the currently selected song pool size (large pool → large cooldown; small pool → smaller cooldown).
3. Switching topics / categories / artists / languages / modes MUST NOT reset or truncate the cooldown pool.

## Global Constraints

- UI copy strictly in Traditional Chinese (`zh-Hant`).
- On Windows PowerShell 5.1, run test and build commands with `npm.cmd test` and `npm.cmd run build`.
- `mode === 'daily'` must remain 100% globally deterministic per Taipei date key and MUST NOT be affected by cooldown history.
- Never host copyrighted full audio; no changes to audio preview mechanics.

## Review Focus

1. **Topic switching preserves cooldown**: Playing 10 songs in a large pool (`N=100`), switching to a tiny artist pool (`N=12`) for a game, and switching back to the large pool (`N=100`) must keep all 10 original large-pool songs in cooldown (tested in Task 1 & Task 2).
2. **Dynamic cooldown scaling**: `computeCooldownWindow(N)` must scale smoothly from `0` (`N <= 1`), `7` (`N=12`), `26` (`N=40`), `325` (`N=500`), to capped `800` (`N >= 1231`) (tested in Task 1).
3. **Tiny pool graceful LRU fallback**: When `eligible.length` is smaller than `targetCount + W` (e.g., `N=10, targetCount=8, W=6`), drawing must succeed without error by picking `neverPlayed` first, then `agedOut`, then the oldest `inCooldown` songs (LRU), never immediately repeating the most recently played songs (tested in Task 1).
4. **Balanced multi-language / multi-category draw under cooldown**: When songs in one language/category are in cooldown, remaining fresh songs still draw with balanced language/category quotas (tested in Task 1).
5. **Daily challenge isolation & Durable Object persistence**: Daily challenge ignores cooldown state; `RoomEngine` `exportCooldownState()` / `loadCooldownState()` survives DO reloads without losing room history (tested in Task 2 & Task 3).

---

## File Structure

| File | Responsibility |
| :--- | :--- |
| `shared/cooldown.ts` *(Create)* | Pure cooldown data structure (`CooldownState`), `computeCooldownWindow`, `recordPlayedSongs`, `partitionByCooldown`, `pickSongsWithCooldown`, `pickReplacementWithCooldown`. |
| `tests/shared/cooldown.test.ts` *(Create)* | Unit tests covering dynamic scaling, topic-switch non-reset, tiny-pool LRU fallback, balanced multi-language draw, history cap pruning. |
| `shared/types.ts` *(Modify)* | Add optional `roomPlayedCount?: number` to `RoomPublicState`. |
| `worker/roomLogic.ts` *(Modify)* | Integrate seeded room PRNG (`createSeededRng`), `CooldownState` on `RoomEngine`, record played songs on `enterLoading`, expose `loadCooldownState` / `exportCooldownState`, preserve cooldown across `returnToLobby` & `updateSettings`. |
| `worker/roomDO.ts` *(Modify)* | Hydrate and persist `CooldownState` in `this.ctx.storage` (`cooldownState` key) across DO hibernation/restarts. |
| `tests/worker/roomLogic.test.ts` *(Modify)* | Unit tests for multi-game room anti-repeat, topic-switch preservation, and `exportCooldownState` / `loadCooldownState` round-trip. |
| `src/lib/storage.ts` *(Modify)* | Persist single-player classic `CooldownState` in `localStorage` (`jp_song_guesser_cooldown_v1`). |
| `src/lib/singlePlayer.ts` *(Modify)* | Accept optional `cooldownState` and `rngSeed` in `createSingleSession` (classic mode only; daily untouched) and `usePowerUp(..., 'swap_song', cooldownState)`. |
| `src/App.tsx` *(Modify)* | Load/save single-player `CooldownState`, record played songs as rounds start/advance/swap without resetting on settings change. |
| `src/components/MultiplayerLobby.tsx` *(Modify)* | Display a subtle, non-intrusive status badge showing room played count and dynamic cooldown window for the current pool (`🎲 智慧防重複：本房已播 X 首 · 目前歌池冷卻 Y 首`). |
| `tests/client/singlePlayer.test.ts` *(Modify)* | Unit tests for classic cooldown anti-repeat, `swap_song` cooldown preference, and daily mode isolation. |

---

### Task 1: Core Dynamic Cooldown & Pseudo-Random Selection Engine (`shared/cooldown.ts`)

**Files:**
- Create: [shared/cooldown.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/cooldown.ts)
- Test: [tests/shared/cooldown.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/shared/cooldown.test.ts)

**Interfaces:**
- Consumes: `Song`, `SongCategory`, `SongLanguage` from `shared/types.ts`; `pickBalancedMultiLanguageSongs` from `shared/distractors.ts`; `createSeededRng` from `shared/prng.ts`.
- Produces:
  - `export const MAX_COOLDOWN_WINDOW = 800;`
  - `export const MAX_HISTORY_ENTRIES = 2000;`
  - `export const COOLDOWN_RATIO = 0.65;`
  - `export interface CooldownState { seq: number; lastPlayedSeq: Record<string, number>; }`
  - `export function createCooldownState(): CooldownState`
  - `export function computeCooldownWindow(poolSize: number): number`
  - `export function recordPlayedSongs(state: CooldownState, songIds: string[]): CooldownState`
  - `export function partitionByCooldown(eligible: Song[], state: CooldownState): { neverPlayed: Song[]; agedOut: Song[]; inCooldown: Song[]; cooldownWindow: number }`
  - `export function pickSongsWithCooldown(params: { eligible: Song[]; targetCount: number; scopeType: 'categories' | 'artist'; activeLangs: SongLanguage[]; categories: SongCategory[]; cooldownState: CooldownState; rng: () => number }): Song[]`
  - `export function pickReplacementWithCooldown(eligible: Song[], excludeIds: Set<string>, cooldownState: CooldownState, rng: () => number): Song | null`

- [ ] **Step 1: Write failing tests in `tests/shared/cooldown.test.ts`**

Cover all 5 core behaviors:
1. `computeCooldownWindow` scaling: `0 -> 0`, `1 -> 0`, `12 -> 7`, `40 -> 26`, `500 -> 325`, `3800 -> 800`, `10000 -> 800`.
2. Topic-switch non-reset: play 10 songs from Pool A (`N=100`), switch to Pool B (`N=12`) and play 5 songs, switch back to Pool A (`N=100`) — verify all 10 original Pool A songs remain in `inCooldown` and none are drawn in the next 10-song game.
3. Tiny-pool LRU graceful fallback: `N=10`, `W=6`, play 8 songs in Game 1 (`seq 1..8`), then draw 8 songs in Game 2 — verify the 2 `neverPlayed` songs and the 2 `agedOut` oldest songs (`seq 1, 2`) are all included, plus the 4 oldest `inCooldown` songs (`seq 3..6`), while the 2 most recently played songs (`seq 7, 8`) are excluded.
4. Multi-language balanced draw with cooldown: `ja` (20 songs) + `yue` (20 songs), mark 10 `ja` songs played, draw 10 songs — verify 5 fresh `ja` + 5 fresh `yue` songs and 0 repeats.
5. `recordPlayedSongs` caps history at `MAX_HISTORY_ENTRIES` by evicting only the globally oldest `seq` entries, and `pickReplacementWithCooldown` prefers `neverPlayed` over `inCooldown`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- tests/shared/cooldown.test.ts`
Expected: FAIL because `shared/cooldown.ts` does not exist yet.

- [ ] **Step 3: Implement `shared/cooldown.ts`**

Key algorithm details:
- `computeCooldownWindow(poolSize)`: returns `poolSize <= 1 ? 0 : Math.min(MAX_COOLDOWN_WINDOW, Math.max(1, Math.floor(poolSize * COOLDOWN_RATIO)))`.
- `recordPlayedSongs(state, songIds)`: clones `lastPlayedSeq`, increments `seq` for each `songId` in order, and if `Object.keys(lastPlayedSeq).length > MAX_HISTORY_ENTRIES`, sorts entries by `seq` ascending and drops the excess oldest entries.
- `partitionByCooldown(eligible, state)`:
  - Splits `eligible` into `neverPlayed` and `played` (where `state.lastPlayedSeq[s.id] !== undefined`).
  - Sorts `played` by `state.lastPlayedSeq[s.id]` **descending** (newest first).
  - `cooldownWindow = computeCooldownWindow(eligible.length)`.
  - `inCooldown = played.slice(0, cooldownWindow).reverse()` (so `inCooldown[0]` is the **oldest / LRU** song inside the cooldown window).
  - `agedOut = played.slice(cooldownWindow).reverse()` (oldest first).
- `pickSongsWithCooldown`:
  - Helper `drawFromTier(tier, needed)`: uses `pickBalancedMultiLanguageSongs(tier, activeLangs, categories, needed, rng)` when `scopeType === 'categories'`, or seeded Fisher-Yates shuffle when `scopeType === 'artist'`.
  - Draws from `neverPlayed` first, tops up from `agedOut` if `picked.length < targetCount`, and finally tops up strictly in LRU order from `inCooldown` (`inCooldown.slice(0, remaining)`) if still `< targetCount`.
  - Applies a final seeded Fisher-Yates shuffle to `picked` so tier boundaries aren't revealed by round order.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm.cmd test -- tests/shared/cooldown.test.ts`
Expected: PASS (all tests in `tests/shared/cooldown.test.ts` pass).

- [ ] **Step 5: Commit**

```powershell
git add shared/cooldown.ts tests/shared/cooldown.test.ts
git commit -m "feat(prng): add dynamic pool-scoped song cooldown engine"
```

---

### Task 2: Integrate Seeded PRNG & Cooldown Persistence in Multiplayer Room (`worker/roomLogic.ts` & `worker/roomDO.ts`)

**Files:**
- Modify: [shared/types.ts](file:///c:/Users/12067/Documents/SongGuesser/shared/types.ts#L213-L223)
- Modify: [worker/roomLogic.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomLogic.ts)
- Modify: [worker/roomDO.ts](file:///c:/Users/12067/Documents/SongGuesser/worker/roomDO.ts)
- Test: [tests/worker/roomLogic.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/worker/roomLogic.test.ts)

**Interfaces:**
- Consumes: `CooldownState`, `createCooldownState`, `recordPlayedSongs`, `pickSongsWithCooldown` from `shared/cooldown.ts`; `createSeededRng` from `shared/prng.ts`.
- Produces:
  - `RoomPublicState.roomPlayedCount?: number`
  - `new RoomEngine(code: string, rngSeed?: string)`
  - `engine.loadCooldownState(state: CooldownState): void`
  - `engine.exportCooldownState(): CooldownState`

- [ ] **Step 1: Write failing tests in `tests/worker/roomLogic.test.ts`**

Add 3 tests:
1. `avoids repeating played songs across consecutive games in the same room`: 30-song catalog, `questionCount: 10`, play Game 1 to `FINISHED`, `returnToLobby`, play Game 2 — assert 0 overlap between Game 1 and Game 2 song IDs, and `roomPlayedCount` increments across games.
2. `preserves room cooldown history when switching topics/artists between games`: Game 1 in `categories: ['jpop']` (30 songs, 10 rounds), switch to `scopeType: 'artist'` (8 songs, 5 rounds) for Game 2, switch back to `categories: ['jpop']` (30 songs, 10 rounds) for Game 3 — assert Game 3 has 0 overlap with Game 1's 10 songs.
3. `preserves cooldown state across exportCooldownState / loadCooldownState`: export state after Game 1, instantiate a fresh `RoomEngine` with `loadCooldownState(exported)`, start Game 2 — assert 0 overlap with Game 1.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- tests/worker/roomLogic.test.ts`
Expected: FAIL (`loadCooldownState` / `exportCooldownState` not defined, or repeats occur).

- [ ] **Step 3: Update `shared/types.ts`, `worker/roomLogic.ts`, and `worker/roomDO.ts`**

- In `shared/types.ts`: add `roomPlayedCount?: number;` to `RoomPublicState`.
- In `worker/roomLogic.ts`:
  - Add `private rngSeed: string`, `private gameCounter = 0`, `private cooldownState: CooldownState = createCooldownState()`.
  - Constructor: `constructor(code: string, rngSeed?: string)` sets `this.rngSeed = rngSeed ?? \`\${code}-\${Date.now()}-\${Math.random().toString(36).slice(2)}\``.
  - Update `shuffle<T>(arr, rng)` and `buildChoices(answer, pool, rng)` to accept `rng: () => number`.
  - In `startGame`: create `const rng = createSeededRng(\`\${this.rngSeed}-g\${++this.gameCounter}\`)`, call `pickSongsWithCooldown({ eligible, targetCount, scopeType: this.settings.scopeType, activeLangs, categories: this.settings.categories, cooldownState: this.cooldownState, rng })`, and pass `rng` to `startOffset` and `buildChoices`.
  - In `enterLoading`: record `const round = this.rounds[this.currentRoundIndex]; if (round) { this.cooldownState = recordPlayedSongs(this.cooldownState, [round.song.id]); }`.
  - Never clear `this.cooldownState` in `updateSettings` or `returnToLobby`.
  - Expose `loadCooldownState(state: CooldownState)` and `exportCooldownState(): CooldownState`.
  - Include `roomPlayedCount: Object.keys(this.cooldownState.lastPlayedSeq).length` in `getPublicSnapshot`.
- In `worker/roomDO.ts`:
  - Add `private cooldownLoaded = false` and helper `ensureCooldownLoaded(engine: RoomEngine)` that reads `await this.ctx.storage.get<CooldownState>('cooldownState')` once per DO wake-up.
  - Add helper `persistCooldown()` that writes `await this.ctx.storage.put('cooldownState', this.engine.exportCooldownState())` after `start_game`, `next_round`, and `alarm` (when phase enters `LOADING`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm.cmd test -- tests/worker/roomLogic.test.ts`
Expected: PASS (all existing + 3 new tests pass).

- [ ] **Step 5: Commit**

```powershell
git add shared/types.ts worker/roomLogic.ts worker/roomDO.ts tests/worker/roomLogic.test.ts
git commit -m "feat(multiplayer): integrate seeded PRNG and persistent room cooldown"
```

---

### Task 3: Integrate Single-Player Classic Cooldown & Lobby Status UI

**Files:**
- Modify: [src/lib/storage.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/storage.ts)
- Modify: [src/lib/singlePlayer.ts](file:///c:/Users/12067/Documents/SongGuesser/src/lib/singlePlayer.ts)
- Modify: [src/App.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/App.tsx)
- Modify: [src/components/MultiplayerLobby.tsx](file:///c:/Users/12067/Documents/SongGuesser/src/components/MultiplayerLobby.tsx)
- Test: [tests/client/singlePlayer.test.ts](file:///c:/Users/12067/Documents/SongGuesser/tests/client/singlePlayer.test.ts)

**Interfaces:**
- Consumes: `CooldownState`, `createCooldownState`, `computeCooldownWindow`, `recordPlayedSongs`, `pickSongsWithCooldown`, `pickReplacementWithCooldown` from `shared/cooldown.ts`.
- Produces:
  - `getSingleCooldownState(): CooldownState` and `saveSingleCooldownState(state: CooldownState): void` in `src/lib/storage.ts`
  - `createSingleSession(allSongs, settings, mode, dateKey?, cooldownState?, rngSeed?)` in `src/lib/singlePlayer.ts`
  - `usePowerUp(session, type, cooldownState?)` in `src/lib/singlePlayer.ts`

- [ ] **Step 1: Write failing tests in `tests/client/singlePlayer.test.ts`**

Add 3 tests:
1. `classic mode avoids repeating songs present in cooldownState while daily mode ignores cooldownState`: build 30-song catalog, mark 10 songs in `cooldownState`, start classic 10-song session → 0 overlap with those 10 songs; start daily session with the same `cooldownState` → identical 5 songs as with empty `cooldownState`.
2. `swap_song power-up prefers non-cooldown songs over recently played songs`: 15-song catalog, 10 in current session, 4 in cooldown, 1 completely fresh → `usePowerUp(session, 'swap_song', cooldownState)` picks the 1 fresh song.
3. `classic mode preserves cooldown across settings changes`: play 10 songs in `categories: ['jpop']`, record them, switch to `categories: ['anime']` and back to `['jpop']` → previous 10 `jpop` songs remain excluded.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm.cmd test -- tests/client/singlePlayer.test.ts`
Expected: FAIL because `createSingleSession` and `usePowerUp` do not accept `cooldownState` yet.

- [ ] **Step 3: Implement single-player storage, engine wiring, App hooks, and Lobby pill**

- In `src/lib/storage.ts`: add `COOLDOWN_KEY = 'jp_song_guesser_cooldown_v1'`, `getSingleCooldownState()` (safe JSON parse with fallback to `createCooldownState()`), and `saveSingleCooldownState(state)`.
- In `src/lib/singlePlayer.ts`:
  - Update `createSingleSession` signature with optional `cooldownState?: CooldownState` and `rngSeed?: string`.
  - For `mode === 'classic'`: create `const rng = createSeededRng(rngSeed ?? \`classic-\${Date.now()}-\${Math.random().toString(36).slice(2)}\`)` and call `pickSongsWithCooldown(...)` when `cooldownState` is provided (or default `createCooldownState()`).
  - For `mode === 'daily'`: keep `pickDailySongs` completely unchanged.
  - Update `usePowerUp(session, type, cooldownState?)`: for `'swap_song'`, call `pickReplacementWithCooldown(session.pool, usedIds, cooldownState ?? createCooldownState(), Math.random)`.
- In `src/App.tsx`:
  - Hold `cooldownRef` initialized from `getSingleCooldownState()`.
  - Pass `cooldownRef.current` into `createSingleSession`.
  - Whenever `singleSession` transitions to a new round (on `startSingle`, `advanceRound`, or `swap_song` in `SingleGameView` callback via a `useEffect` watching `singleSession?.mode === 'classic' ? singleSession.rounds[singleSession.currentIndex]?.song.id : null`), record that song ID with `recordPlayedSongs` and persist via `saveSingleCooldownState`. Never clear on settings changes.
- In `src/components/MultiplayerLobby.tsx`:
  - Import `computeCooldownWindow` from `../../shared/cooldown`.
  - Render a compact subtle status line near the eligible song count pill:
    `🎲 智慧防重複 · 本房已播 ${room.roomPlayedCount ?? 0} 首 · 目前歌池冷卻 ${computeCooldownWindow(eligibleCount)} 首（切換歌單不重置）`

- [ ] **Step 4: Run full test suite and production build**

Run: `npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }`
Expected: All test files pass (0 failures) and `tsc --noEmit && vite build` exits 0.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/storage.ts src/lib/singlePlayer.ts src/App.tsx src/components/MultiplayerLobby.tsx tests/client/singlePlayer.test.ts
git commit -m "feat(client): wire single-player cooldown persistence and lobby cooldown badge"
```
