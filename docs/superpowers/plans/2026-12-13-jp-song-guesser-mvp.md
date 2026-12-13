# 日語歌猜歌網站（繁體中文版）MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Traditional Chinese (`zh-Hant`) Japanese song guessing web app (1990+ catalog of 1,000–2,000+ songs) with Single-Player (`經典十題`, `每日挑戰`) and Real-Time Online Multiplayer (`線上對戰`) deployed on Cloudflare Workers + Durable Objects.

**Architecture:** A single TypeScript repository using Vite + React for the frontend (served via Cloudflare Workers Static Assets) and a Cloudflare Worker (`worker/index.ts`) hosting two backend capabilities: a SQLite-backed Durable Object (`RoomDO`) managing authoritative WebSocket multiplayer rooms, and a cached `/api/preview/:itunesTrackId` proxy refreshing expired Apple Music / iTunes 30s preview URLs. An offline Node/TS ingestion script populates `public/data/songs.json` from curated Japanese seed lists and the iTunes Search API.

**Architecture Diagram:**

```mermaid
graph TD
    subgraph "Offline Data Pipeline"
        S[scripts/seeds/*] --> B[scripts/build-catalog.ts]
        IT[iTunes Search API jp/tw] --> B
        B --> J[public/data/songs.json]
    end

    subgraph "Browser Client (Vite + React)"
        J --> U[useCatalog + SearchIndex]
        U --> SP[SinglePlayer Engine]
        U --> MP[useMultiplayerRoom WS]
        SP --> A[AudioController]
        MP --> A
    end

    subgraph "Cloudflare Worker"
        A -- "on audio error" --> PX["GET /api/preview/:trackId"]
        PX --> CF[(CF Cache API 6h)]
        PX --> IL[iTunes Lookup API]
        MP -- "WebSocket" --> DO[RoomDO / RoomEngine]
    end
```

**Tech Stack:** TypeScript, React 19, Vite, `@cloudflare/vite-plugin`, Cloudflare Workers & Durable Objects (SQLite-backed), Vitest, `wanakana` (Romaji/Kana conversion), Apple Music / iTunes public 30s preview streams.

**Spec:** [2026-12-13-jp-song-guesser-design.md](file:///c:/Users/12067/Documents/SongGuesser/docs/superpowers/specs/2026-12-13-jp-song-guesser-design.md)

## Global Constraints

- **UI Language:** All user-facing copy, labels, errors, and work titles MUST be natural Traditional Chinese (`<html lang="zh-Hant">`).
- **Year Floor:** Every song in the catalog MUST have `year >= 1990`. Zero pre-1990 songs.
- **Catalog Scope:** 1,000–2,000+ verified songs across all 7 categories (`jpop`, `anime`, `drama`, `band`, `vocaloid`, `vtuber_utaite`, `citypop`) and 30+ Artist Packs (each artist ≥ 15 songs).
- **Audio Source:** Strictly public Apple Music / iTunes 30s preview URLs; never host copyrighted full audio files.
- **No Auth / No TV Casting:** Zero login/account system (`localStorage` / `sessionStorage` only); no Host/TV casting mode.
- **Windows Shell Note:** On this Windows environment, PowerShell blocks `npm.ps1`; always run `npm.cmd` and `npx.cmd`.

## Review Focus

1. **Insufficient filtered pool (especially `猜動畫／日劇名`):** Selecting a category with 0 tie-in works (e.g., `vocaloid` + `猜動畫／日劇名`) or a narrow year/artist filter must never crash or generate `undefined` choices; it must report exact available count and block starting until >= 4 eligible songs exist (pinned in Task 5).
2. **Duplicate work titles in `猜動畫／日劇名` choices:** Two songs from the same anime/drama (e.g., two songs from `鬼滅之刃`) must never appear as duplicate choice buttons (pinned in Task 5).
3. **Typing autocomplete normalization & canonical submission:** Romaji (`zankoku`, `yoru ni kakeru`), Simplified/Traditional Chinese (`残酷` / `殘酷`), full/half-width, and punctuation must match top-8 candidates; empty or unmatched Enter press must never submit an invalid answer (pinned in Task 2).
4. **Multiplayer late joiner + host disconnect mid-round:** A new player joining during `PLAYING` enters as `spectating` (excluded from early-reveal quorum) and auto-promotes to `active` on the next round; host disconnect transfers host immediately without stalling the round (pinned in Task 6).
5. **Stale/expired iTunes preview URL mid-game:** When `Audio` fires an error event on a stale `previewUrl`, `AudioController` transparently calls `/api/preview/:itunesTrackId` once, retries playback, and never throws an unhandled rejection (pinned in Task 4).

---

### Task 1: Project Scaffolding, Git Init, Cloudflare Workers + Vite + React + Vitest Setup

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `wrangler.jsonc`, `.gitignore`
- Create: `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles/theme.css`
- Create: `worker/index.ts`
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Consumes: none
- Produces: runnable `npm.cmd test`, `npm.cmd run build`, `npm.cmd run dev` (serving React client + Worker `/api/health` + `RoomDO` binding).

- [ ] **Step 1: Initialize git repo and create project config files**

Create `.gitignore` (ignoring `node_modules/`, `dist/`, `.wrangler/`, `.dev.vars`), `package.json` with scripts (`dev`, `build`, `test`, `build:catalog`, `deploy`) and dependencies (`react`, `react-dom`, `wanakana` + devDeps `vite`, `@vitejs/plugin-react`, `@cloudflare/vite-plugin`, `wrangler`, `typescript`, `@types/react`, `@types/react-dom`, `@cloudflare/workers-types`, `vitest`, `tsx`).
Create `wrangler.jsonc` with `name: "jp-song-guesser"`, `main: "./worker/index.ts"`, `compatibility_date: "2026-01-01"`, `assets: { not_found_handling: "single-page-application" }`, `durable_objects.bindings: [{ name: "ROOMS", class_name: "RoomDO" }]`, and `migrations: [{ tag: "v1", new_sqlite_classes: ["RoomDO"] }]`.
Create `vite.config.ts` using `@vitejs/plugin-react` and `@cloudflare/vite-plugin`.
Create `tsconfig.json` and `vitest.config.ts`.

- [ ] **Step 2: Create minimal `index.html`, `src/styles/theme.css`, `src/App.tsx`, `src/main.tsx`, and `worker/index.ts`**

`index.html`: `<html lang="zh-Hant">`, title `音感日和 · 日語金曲猜歌站`, Google Fonts `Noto Serif TC` and `Noto Sans TC`.
`src/styles/theme.css`: CSS custom properties for dark retro-vinyl theme (`--bg: #111015`, `--surface: #1c1a24`, `--surface-hover: #262331`, `--text: #f4efe6`, `--text-muted: #9e9589`, `--accent: #e84a5f`, `--gold: #f2c14e`, `--success: #3ecf8e`, `--danger: #ef4444`), responsive layout utilities, and vinyl spin keyframes.
`worker/index.ts`: exports placeholder `RoomDO` class and default `fetch` handler responding `200 { ok: true }` on `/api/health`.

- [ ] **Step 3: Install dependencies and run smoke test**

Write `tests/smoke.test.ts` verifying `1 + 1 === 2` and `worker/index.ts` exports `RoomDO` and `default.fetch`.
Run: `npm.cmd install` then `npm.cmd test` and `npm.cmd run build`.
Expected: All tests PASS and production bundle builds cleanly into `dist/`.

- [ ] **Step 4: Commit**

```powershell
git init; git add -A; git commit -m "chore: scaffold Vite React Cloudflare Workers project"
```

---

### Task 2: Shared Domain Types, Fuzzy Search Engine, Daily PRNG & Scoring

**Files:**
- Create: `shared/types.ts`, `shared/search.ts`, `shared/prng.ts`, `shared/scoring.ts`
- Test: `tests/shared/search.test.ts`, `tests/shared/prng.test.ts`, `tests/shared/scoring.test.ts`

**Interfaces:**
- Consumes: `wanakana`
- Produces:
  - `shared/types.ts`: `Song`, `SongCategory` (`'jpop' | 'anime' | 'drama' | 'band' | 'vocaloid' | 'vtuber_utaite' | 'citypop'`), `AnswerMode` (`'choice' | 'typing' | 'work'`), `ClipPosition` (`'random' | 'chorus'`), `SingleGameSettings`, `RoomSettings`, `RoundPhase` (`'LOBBY' | 'LOADING' | 'PLAYING' | 'REVEAL' | 'FINISHED'`), `PlayerStatus` (`'active' | 'spectating'`), `RoomPlayer`, `ClientMessage`, `ServerMessage`.
  - `shared/search.ts`: `normalizeQuery(input: string): string`, `buildSearchIndex(songs: Song[]): SearchIndexEntry[]`, `searchSongs(index: SearchIndexEntry[], query: string, limit?: number): Song[]`.
  - `shared/prng.ts`: `getTaipeiDateKey(date?: Date): string`, `createSeededRng(seed: string): () => number`, `pickDailySongs(songs: Song[], dateKey: string, count?: number): Song[]`.
  - `shared/scoring.ts`: `calculateSingleScore(params): number`, `calculateMultiplayerScore(elapsedMs: number, limitMs: number, isFirstCorrect: boolean): number`, `getRankTitle(correct: number, total: number): { title: string; subtitle: string }`.

- [ ] **Step 1: Write failing tests for search, PRNG, and scoring**

In `tests/shared/search.test.ts`:
- `test_matches_romaji_kana_traditional_simplified_and_aliases`: verify `zankoku`, `残酷`, `殘酷`, `EVA`, `YORU NI KAKERU`, `向夜晚奔去`, `yoasobi` all rank the target song #1.
- `test_empty_or_unmatched_query_returns_empty_array`: verify `""`, `"   "`, and `"zzzznotfound"` return `[]` (pins Review Focus #3).
- `test_limits_results_to_8_by_default`.

In `tests/shared/prng.test.ts`:
- `test_taipei_date_key_uses_utc_plus_8`: verify `2026-12-13T16:30:00Z` -> `"2026-12-14"`.
- `test_pick_daily_songs_is_deterministic_and_unique`: verify same dateKey produces identical 5 unique songs; different dateKey produces different order.

In `tests/shared/scoring.test.ts`:
- `test_multiplayer_score_range`: verify `elapsedMs=0, isFirstCorrect=true` -> `1100`; `elapsedMs=0, isFirstCorrect=false` -> `1000`; `elapsedMs=limitMs, isFirstCorrect=false` -> `500`; `elapsedMs > limitMs` -> `500` (clamped).
- `test_single_score_extension_and_mode_multipliers`: verify 6s extension applies `0.6`, 12s applies `0.35`, typing applies `1.5`, 6-choice applies `1.15`, 9-choice applies `1.3`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `shared/types.ts`, `shared/search.ts`, `shared/prng.ts`, `shared/scoring.ts`**

For `normalizeQuery`: NFKC normalize, lowercase, map common Simplified->Traditional kanji variants (compact lookup map covering high-frequency CJK pairs like 残/殘, 驱/驅, 恋/戀, 爱/愛, 梦/夢, 樱/櫻, 蓝/藍, 恶/惡, 鬼灭/鬼滅, 进击/進擊, 咒术/咒術, 葬送, etc.), strip whitespace and punctuation.
For `searchSongs`: score exact prefix match > substring match on `titleJa`/`titleZh`/`titleRomaji`/`aliases` > match on `artist*` / `workTitle*`; return top `limit` (default 8).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm.cmd test`
Expected: All shared tests PASS.

- [ ] **Step 5: Commit**

```powershell
git add shared tests/shared; git commit -m "feat: add shared types, fuzzy search, daily PRNG, and scoring"
```

---

### Task 3: Offline Japanese Song Catalog Pipeline & Curated Dataset (1,000–2,000+ Songs, 1990+)

**Files:**
- Create: `scripts/catalog-utils.ts`
- Create: `scripts/seeds/artists.ts`, `scripts/seeds/works.ts`, `scripts/seeds/special-tracks.ts`
- Create: `scripts/build-catalog.ts`
- Generate: `public/data/songs.json`, `public/data/catalog-meta.json`
- Test: `tests/scripts/catalog-utils.test.ts`

**Interfaces:**
- Consumes: `shared/types.ts`, `wanakana`
- Produces:
  - `public/data/songs.json` (`Song[]`, 1,000–2,000+ verified 1990+ songs, 0 pre-1990, all 7 categories covered, 30+ artists with ≥15 songs)
  - `public/data/catalog-meta.json` (summary stats: `totalSongs`, `generatedAt`, `categoryCounts`, `artistPacks` with ≥15 songs)

- [ ] **Step 1: Write failing tests for catalog filtering and validation utilities**

In `tests/scripts/catalog-utils.test.ts`:
- `test_excludes_pre_1990_songs`: `year: 1989` rejected, `year: 1990` kept.
- `test_excludes_instrumental_karaoke_and_live_versions`: rejects `(Instrumental)`, `-Off Vocal-`, `(Karaoke)`, `(Live)`, `(TV Size)` unless no full version exists.
- `test_deduplicates_by_normalized_title_and_artist`.
- `test_validate_catalog_enforces_constraints`: asserts `year >= 1990`, valid `previewUrl`, all 7 categories non-empty.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx.cmd vitest run tests/scripts/catalog-utils.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `scripts/catalog-utils.ts` and seed lists (`artists.ts`, `works.ts`, `special-tracks.ts`)**

Seed lists must cover:
- **50+ major Japanese artists** (each queried for up to 50 tracks on iTunes `country=jp` so 30+ easily yield ≥15 clean studio tracks after filtering): YOASOBI, 米津玄師, Ado, Official髭男dism, Mrs. GREEN APPLE, King Gnu, RADWIMPS, Vaundy, ヨルシカ, ずっと真夜中でいいのに。, LiSA, Aimer, 宇多田ヒカル, 椎名林檎, 藤井風, back number, ONE OK ROCK, あいみょん, 優里, 菅田将暉, 星野源, サカナクション, BUMP OF CHICKEN, スピッツ, Mr.Children, L'Arc-en-Ciel, ASIAN KUNG-FU GENERATION, 宇多田光, 浜崎あゆみ, 倉木麻衣, 中島美嘉, 嵐, 乃木坂46, 櫻坂46, Perfume, きゃりーぱみゅぱみゅ, Creepy Nuts, キタニタツヤ, なとり, tuki., 緑黄色社会, マカロニえんぴつ, Saucy Dog, Eve, まふまふ, そらる, すいせい (星街すいせい), 森カリオペ, 宝鐘マリン, DECO*27, ピノキオピー, 稲葉曇, Kanaria, Ayase, バルーン, キノシタ, ナユタン星人, WOWAKA, ハチ, キリンジ (KIRINJI), 土岐麻子, 藤井隆, cero, Nulbarich, Suchmos, 羊文学, 結束バンド, etc.
- **120+ curated Anime OP/ED & J-Drama/Movie theme songs** with exact Traditional Chinese `workTitleZh`, `workTitleJa`, `workType`, `titleZh`, and `aliases` (covering 鬼滅之刃, 葬送的芙莉蓮, 咒術迴戰, 進擊的巨人, 我推的孩子, 新世紀福音戰士, 灌籃高手, 名偵探柯南, 航海王, 鋼之鍊金術師, 你的名字, 鈴芽之旅, 孤獨搖滾！, 鏈鋸人, 間諜家家酒, 排球少年！！, 科學超電磁砲, 刀劍神域, 魔法少女小圓, 藥師少女的獨語, 膽大黨, 非自然死亡, First Love 初戀, 逃避雖可恥但有用, 東京愛情故事, 長假, 交響情人夢, 花樣男子, 求婚大作戰, 空中急診英雄, etc.).
- **Curated Vocaloid, VTuber/Utaite, and 1990+ Neo-City Pop tracks** with `titleZh` and `aliases`.

- [ ] **Step 4: Implement `scripts/build-catalog.ts` and run it to generate `public/data/songs.json`**

`scripts/build-catalog.ts`:
- Queries iTunes Search API (`https://itunes.apple.com/search?term=...&country=jp&media=music&entity=song&limit=50`) with polite concurrency/rate limiting (e.g. 250ms delay + retry on 429) and `country=tw` fallback.
- Merges curated `workTitleZh`/`titleZh`/`aliases`/`categories` metadata onto fetched tracks.
- Filters `year >= 1990`, excludes Instrumental/Live/Karaoke/TV Size/Remix noise, deduplicates, converts Kana to Romaji via `wanakana.toRomaji()`, trims to a high-quality balanced catalog of **1,200–2,000 songs**, writes `public/data/songs.json` and `public/data/catalog-meta.json`, and prints validation stats.
- Run: `npx.cmd vitest run tests/scripts/catalog-utils.test.ts` and `npm.cmd run build:catalog`.
- Expected: Tests PASS; `public/data/songs.json` generated with 1,000–2,000+ songs, 0 pre-1990 songs, all 7 categories populated, ≥30 artist packs with ≥15 songs.

- [ ] **Step 5: Commit**

```powershell
git add scripts tests/scripts public/data; git commit -m "feat: add Japanese song catalog pipeline and curated 1990+ dataset"
```

---

### Task 4: Audio Engine & Cloudflare Worker Preview Refresh Proxy

**Files:**
- Create: `worker/preview.ts`, `src/lib/audio.ts`
- Modify: `worker/index.ts` (wire `GET /api/preview/:trackId`)
- Test: `tests/worker/preview.test.ts`, `tests/client/audio.test.ts`

**Interfaces:**
- Consumes: `shared/types.ts`
- Produces:
  - `worker/preview.ts`: `handlePreviewLookup(trackId: string, request: Request, fetchFn?: typeof fetch): Promise<Response>`
  - `src/lib/audio.ts`: `AudioController` (`unlock()`, `preload(url)`, `playClip({ previewUrl, itunesTrackId, startOffset, durationSec, onProgress, onEnded, onError })`, `stop()`, `setMuted(bool)`, `testAudio()`).

- [ ] **Step 1: Write failing tests for preview proxy and AudioController fallback**

In `tests/worker/preview.test.ts`:
- `test_returns_400_for_non_numeric_track_id`.
- `test_fetches_jp_storefront_and_falls_back_to_tw`: mocks `fetch` returning 0 results for `country=jp` and 1 result for `country=tw`; verifies 200 JSON `{ previewUrl, artworkUrl }`.
- `test_returns_404_when_not_found_in_either_storefront`.

In `tests/client/audio.test.ts`:
- `test_refreshes_preview_url_on_audio_error_without_unhandled_rejection`: mocks `HTMLAudioElement` emitting `error` on stale URL, verifies `AudioController` calls `/api/preview/:id` once and retries with the refreshed URL (pins Review Focus #5).
- `test_stops_clip_at_configured_duration`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx.cmd vitest run tests/worker/preview.test.ts tests/client/audio.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `worker/preview.ts`, wire in `worker/index.ts`, and implement `src/lib/audio.ts`**

`handlePreviewLookup`: validates `/^\d+$/`, checks Cloudflare `caches.default` if available (6h `Cache-Control: public, max-age=21600`), calls iTunes Lookup API `jp` -> `tw`, returns `{ previewUrl, artworkUrl }`.
`AudioController`: wraps a single reusable `HTMLAudioElement` (best for iOS Safari audio unlock persistence), supports `unlock()` via tiny silent WAV data URI, `requestAnimationFrame` progress updates, timed pause at `startOffset + durationSec`, and 1-time fallback fetch to `/api/preview/:itunesTrackId` on error.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx.cmd vitest run tests/worker/preview.test.ts tests/client/audio.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add worker/preview.ts worker/index.ts src/lib/audio.ts tests/worker/preview.test.ts tests/client/audio.test.ts; git commit -m "feat: add iTunes preview refresh proxy and resilient AudioController"
```

---

### Task 5: Single-Player Game Engine (`經典十題` + `每日挑戰`) & Local Storage

**Files:**
- Create: `src/lib/singlePlayer.ts`, `src/lib/storage.ts`
- Test: `tests/client/singlePlayer.test.ts`

**Interfaces:**
- Consumes: `shared/types.ts`, `shared/prng.ts`, `shared/scoring.ts`
- Produces:
  - `src/lib/singlePlayer.ts`: `filterSongsForSettings(songs, settings)`, `generateChoices(answer, pool, optionCount, answerMode, rng)`, `createSingleSession(songs, settings, mode: 'classic' | 'daily', dateKey?)`, `extendClip(session)`, `usePowerUp(session, type)`, `submitSingleAnswer(session, selectedIdOrWork, elapsedMs)`, `advanceRound(session)`, `buildDailyShareText(session, dateKey)`.
  - `src/lib/storage.ts`: `getSavedNickname()`, `saveNickname()`, `getPersonalBest()`, `savePersonalBest()`, `getDailyCompletion(dateKey)`, `saveDailyCompletion(dateKey, record)`.

- [ ] **Step 1: Write failing tests for Single-Player Engine**

In `tests/client/singlePlayer.test.ts`:
- `test_work_mode_filters_only_songs_with_work_title_and_blocks_insufficient_pool`: selecting `vocaloid` + `work` returns 0 eligible songs and `createSingleSession` returns an error result instead of throwing (pins Review Focus #1).
- `test_work_mode_choices_have_no_duplicate_work_titles`: given 10 songs where 3 share `workTitleZh: "鬼滅之刃"`, `generateChoices` produces 4 distinct `workTitleZh` options (pins Review Focus #2).
- `test_extension_progression_3s_6s_12s_and_score_multipliers`: verifies `3 -> 6 -> 12`, max 2 extensions, and `free_extend` does not increase penalty count.
- `test_powerups_fifty_fifty_hint_and_swap`: verifies `fifty_fifty` removes half of wrong choices, typing `hint` reveals masked title + length + `titleZh`, `swap_song` replaces with unused song from pool.
- `test_daily_challenge_has_5_deterministic_songs_and_no_powerups`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx.cmd vitest run tests/client/singlePlayer.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/singlePlayer.ts` and `src/lib/storage.ts`**

Pure immutable state transitions for `SingleSession`, returning `{ ok: true, session } | { ok: false, error: string }` from `createSingleSession` when eligible pool has `< Math.max(4, optionCount)` songs (or `< 4` for typing).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx.cmd vitest run tests/client/singlePlayer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/singlePlayer.ts src/lib/storage.ts tests/client/singlePlayer.test.ts; git commit -m "feat: implement single-player game engine and local storage"
```

---

### Task 6: Multiplayer Room State Machine (`RoomEngine`) & Cloudflare Durable Object (`RoomDO`)

**Files:**
- Create: `worker/roomLogic.ts`, `worker/roomDO.ts`
- Modify: `worker/index.ts` (wire `POST /api/rooms` and `GET /api/rooms/:code/ws`)
- Test: `tests/worker/roomLogic.test.ts`

**Interfaces:**
- Consumes: `shared/types.ts`, `shared/scoring.ts`
- Produces:
  - `worker/roomLogic.ts`: `generateRoomCode()`, `RoomEngine` class (`joinPlayer`, `disconnectPlayer`, `setReady`, `updateSettings`, `startGame`, `onAlarm`, `submitAnswer`, `hostNextRound`, `returnToLobby`, `getPublicSnapshot`).
  - `worker/roomDO.ts`: `RoomDO` Durable Object handling WebSocket lifecycle, alarm scheduling (`LOADING` 2s, `PLAYING` `limitSec`, early reveal 1s grace, `REVEAL` 6s, idle room cleanup 10m), and broadcasting `ServerMessage` frames.
  - Worker routes: `POST /api/rooms` -> `{ code }`, `GET /api/rooms/:code/ws` -> WebSocket upgrade.

- [ ] **Step 1: Write failing tests for `RoomEngine`**

In `tests/worker/roomLogic.test.ts`:
- `test_room_code_excludes_ambiguous_chars`: 100 generated codes match `/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/`.
- `test_speed_scoring_and_first_correct_bonus`: Player A answers at 2s (`+1100` / ~`1033`), Player B answers at 10s (`~667`, still scores), Player C answers wrong (`0`).
- `test_late_joiner_spectates_then_activates_next_round`: Player C joins during `PLAYING` -> `status === 'spectating'`; when Players A & B finish, early-reveal triggers without waiting for C; on next `LOADING`, C becomes `active` (pins Review Focus #4).
- `test_host_disconnect_transfers_host_immediately`: Host leaves during `PLAYING` -> next connected player becomes `hostId` and round continues cleanly (pins Review Focus #4).
- `test_player_reconnect_restores_score_and_seat`.
- `test_max_12_players_enforced`.
- `test_multiple_choice_one_attempt_vs_typing_unlimited_retries`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx.cmd vitest run tests/worker/roomLogic.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `worker/roomLogic.ts`, `worker/roomDO.ts`, and wire routes in `worker/index.ts`**

`RoomDO` loads the song pool metadata (passed on `startGame` as filtered round deck IDs/metadata from the host or loaded from `ASSETS.fetch('/data/songs.json')` inside the Worker — **prefer fetching `/data/songs.json` from `env.ASSETS` inside `RoomDO` so the host client NEVER sees the answer deck in advance!**).
Store minimal state in memory + SQLite/storage if needed, schedule phase transitions via `ctx.storage.setAlarm(nextAlarmAt)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx.cmd vitest run tests/worker/roomLogic.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add worker/roomLogic.ts worker/roomDO.ts worker/index.ts tests/worker/roomLogic.test.ts; git commit -m "feat: implement authoritative multiplayer RoomEngine and Durable Object"
```

---

### Task 7: Frontend UI — Home Setup, Vinyl Player, Single-Player Gameplay & Summary

**Files:**
- Create: `src/hooks/useCatalog.ts`
- Create: `src/components/VinylPlayer.tsx`, `src/components/AutocompleteInput.tsx`, `src/components/AudioTestModal.tsx`
- Create: `src/components/HomeSetup.tsx`, `src/components/SingleGameView.tsx`, `src/components/SingleSummaryView.tsx`
- Modify: `src/App.tsx`, `src/styles/theme.css`

**Interfaces:**
- Consumes: `shared/types.ts`, `shared/search.ts`, `src/lib/audio.ts`, `src/lib/singlePlayer.ts`, `src/lib/storage.ts`
- Produces: Complete playable Single-Player web app (`經典十題` + `每日挑戰`) with Traditional Chinese UI, dark retro-vinyl styling, smart autocomplete typing, and audio diagnostics.

- [ ] **Step 1: Implement `src/hooks/useCatalog.ts` and core shared UI components (`VinylPlayer`, `AutocompleteInput`, `AudioTestModal`)**

- `VinylPlayer`: spinning vinyl SVG with golden SVG circular progress ring, equalizer animation while playing, album art reveal inside label, keyboard shortcuts (`Space` replay, `E` extend).
- `AutocompleteInput`: displays top 8 fuzzy matches with Japanese title + Traditional Chinese subtitle + artist; Up/Down/Enter submits canonical `songId`; clicking a candidate submits immediately.
- `AudioTestModal`: tests browser audio playback + live `/api/preview/:id` health check.

- [ ] **Step 2: Implement `HomeSetup.tsx`, `SingleGameView.tsx`, and `SingleSummaryView.tsx`**

- `HomeSetup`: Songla-inspired 2-column dark layout (mobile 1-column): Mode cards (`經典十題`, `每日挑戰`, `線上對戰`), Scope tabs (`依分類` 7 checkboxes + `依歌手` searchable 30+ artist pills), Year 1990–2026 range controls, Answer mode (`選擇題` / `智能補全打字` / `猜動畫・日劇名` with live eligible song count badge), Difficulty controls, and footer (`測試聲音`, `怎麼玩`).
- `SingleGameView`: progress bar `第 X / 10 題`, score & combo display, `VinylPlayer`, choice grid (`1–9` hotkeys) OR `AutocompleteInput`, 3 power-up buttons, reveal card with bilingual title/artist/work + Apple Music link + `下一首 →`.
- `SingleSummaryView`: rank title, total score + personal best badge, Emoji result bar, stats (`答對數`, `最高連擊`, `平均秒數`), copy share text button, full song replay review list.

- [ ] **Step 3: Wire `src/App.tsx` and verify build + tests**

Run: `npm.cmd test` and `npm.cmd run build`
Expected: All tests PASS and build succeeds with zero TypeScript errors.

- [ ] **Step 4: Commit**

```powershell
git add src; git commit -m "feat: build home setup, vinyl player, and single-player UI"
```

---

### Task 8: Frontend UI — Multiplayer Lobby, Synced Battle Arena & End-to-End Verification

**Files:**
- Create: `src/hooks/useMultiplayerRoom.ts`
- Create: `src/components/MultiplayerLobby.tsx`, `src/components/MultiplayerGameView.tsx`
- Modify: `src/App.tsx`, `src/components/HomeSetup.tsx`, `src/styles/theme.css`

**Interfaces:**
- Consumes: `shared/types.ts`, `src/lib/audio.ts`, `src/components/VinylPlayer.tsx`, `src/components/AutocompleteInput.tsx`
- Produces: Complete end-to-end Online Multiplayer (`線上對戰`) UI with invite links (`/?room=XXXX`), audio unlock on Ready, synchronized playback, live leaderboard, and Top-3 podium.

- [ ] **Step 1: Implement `src/hooks/useMultiplayerRoom.ts`**

Manages `POST /api/rooms`, WebSocket connection to `/api/rooms/:code/ws` with `sessionStorage` `playerId` auto-reconnect, server clock offset estimation (`serverNow - Date.now()`), audio preloading on `LOADING`, and synchronized playback trigger on `PLAYING`.

- [ ] **Step 2: Implement `MultiplayerLobby.tsx` and `MultiplayerGameView.tsx`, wire into `src/App.tsx`**

- `MultiplayerLobby`: displays 4-char room code, one-click copy invite URL (`/?room=XXXX`), player list with host crown & Ready status, prominent `準備完成（解鎖音效）` button calling `audio.unlock()`, and host-only game settings panel.
- `MultiplayerGameView`:
  - `LOADING`: "下一首載入中..." countdown.
  - `PLAYING`: synced `VinylPlayer`, countdown bar, `選擇題` or `AutocompleteInput` (or spectator banner `本題觀戰中，下一題將自動加入搶答` for mid-match late joiners), live answered count badge (`3 / 4 人已作答`).
  - `REVEAL`: bilingual song card, per-player answer times & points earned (`⚡ 搶答第一 +1,050`), live sorted leaderboard, host `下一題 →` button.
  - `FINISHED`: Top-3 podium, full scoreboard, full song replay review list, host `回到大廳再玩一局` button.

- [ ] **Step 3: Run full unit test suite and production build**

Run: `npm.cmd test` and `npm.cmd run build`
Expected: 100% tests PASS, zero TypeScript or Vite build errors.

- [ ] **Step 4: Run live browser verification (Single-Player + 2-Client Multiplayer Sync)**

Start local dev server (`npm.cmd run dev`) and verify in browser:
1. Home page loads in Traditional Chinese with 1,000–2,000+ songs across all 7 categories and 30+ artist packs.
2. Single-player `經典十題` works in `選擇題`, `打字` (Romaji + Traditional Chinese autocomplete), and `猜動畫／日劇名` modes, and audio plays without console errors.
3. Multiplayer: Tab 1 creates a room, Tab 2 joins via `/?room=XXXX`, both click Ready, host starts match, both receive synced round, Tab 1 answers faster and gets higher score than Tab 2, reveal & podium render cleanly.

- [ ] **Step 5: Commit**

```powershell
git add src; git commit -m "feat: add multiplayer lobby, synced battle arena, and E2E verification"
```
