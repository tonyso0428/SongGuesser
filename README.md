<div align="center">

<img src="public/favicon.svg" width="84" alt="SongGuesser icon" />

# SongGuesser · 音感日和

**Multi-language music quiz with 30,898 curated tracks, 2D Gaussian difficulty, and real-time multiplayer.**

Four sharded catalogs (Japanese, Cantonese, Mandarin & English), orthogonal Breadth × Depth
normal-distribution difficulty engine, pool-scoped non-repeating cooldown, and serverless
Cloudflare Durable Objects rooms.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Cloudflare%20Workers-10b981?logo=cloudflare&logoColor=white)](https://jp-song-guesser.japansongguess.workers.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Catalog](https://img.shields.io/badge/Catalog-30%2C898%20songs-f59e0b)](public/data/catalog-index.json)
[![Tests](https://img.shields.io/badge/Vitest-66%20passing-10b981?logo=vitest&logoColor=white)](tests)

[Quick start](#quick-start) · [How it works](#how-it-works) · [Architecture](#architecture) · [Deploy to Cloudflare](#deploy-to-cloudflare-workers) · [Documentation](#documentation) · **English** · [繁體中文](README.zh-HK.md) · [简体中文](README.zh-CN.md)

</div>

---

SongGuesser (**音感日和 · 多語金曲猜歌站**) is a Traditional Chinese (`zh-Hant`) song-guessing web app built with React 19, Vite, and Cloudflare Workers + Durable Objects. It plays official 30-second Apple Music / iTunes previews (zero self-hosted copyrighted audio) and supports solo play, synchronized daily challenges, and live WebSocket multiplayer battles with friends.

- **30,898 deduplicated tracks across 4 language shards.** Lazy-loaded JSON shards keep startup fast: English (`10,943` songs, 1970+), Mandarin (`7,084`, 1980+), Japanese (`6,572`, 1990+), and Cantonese (`6,299`, 1975+). Multi-language mixed games automatically balance quotas across selected languages and categories.
- **2D Breadth × Depth normal-distribution difficulty engine.** Instead of flat tiers, difficulty is controlled along two independent axes (`0–100`): **Breadth** (how many top-ranked artists are unlocked, weighted by a Gaussian bell curve centered on household superstars with discography-size normalization) and **Depth** (how deep into each artist's discography tracks are drawn, from #1 signature anthems to deep album cuts). Includes 5 main presets (**Easy**, **Normal**, **Hard** with **Balanced / Breadth / Depth** sub-modes, **Extreme**, **Hell**) plus continuous `0–100` custom sliders.
- **Real-time multiplayer via Cloudflare Durable Objects.** Create a 4-character room code, share an invite link, and play simultaneous timed rounds (up to 12 players) with speed-based scoring, first-correct bonus, hidden answer locks until the reveal phase, and automatic mid-game spectator join.
- **Seeded PRNG and dynamic pool-scoped cooldown.** Played tracks enter a monotonic history persisted per browser session (solo) and per Durable Object room (multiplayer). Cooldown scales dynamically (`min(800, floor(N * 0.65))`) to the active pool size without ever clearing history when switching languages, topics, or artists.
- **Multiple gameplay styles & smart distractors.** Choose multiple-choice (4/6/9 options), typing with Japanese romaji/kanji and Chinese alias autocomplete, or **Guess the Anime / Drama / Movie** mode (featuring exclusive `workOnly` OST/BGM tracks). Supports `0.5s` (×2 score) and `1s` (×1.5 score) intro challenges, multi-artist mode (`artist_only` or full-pool distractors), same-language/same-vocal-type smart distractors, and persistent global volume control.

---

## Quick start

```bash
git clone https://github.com/tonyso0428/SongGuesser.git
cd SongGuesser
npm install
npm test              # runs 12 Vitest suites (66 unit & integration tests)
npm run build         # runs tsc --noEmit && vite build
npm run dev           # starts local Vite + Cloudflare Worker dev server
```

> **Windows PowerShell note:** If PowerShell execution policy blocks `.ps1` shims, use `npm.cmd` and `npx.cmd`.

## How it works

### Core shared engine (`shared/`)

| Module | Behavior |
| :--- | :--- |
| [`difficulty.ts`](shared/difficulty.ts) | Pure 2D Breadth × Depth engine: computes convex artist/song unlock gates $K(B, M)$ and $L(D, N_a)$, Half-Normal / Shifted-Gaussian weights, discography-size normalization, artist-mode breadth bypass, work-mode minimum-work floor, and automatic distractor widening at extreme `(0, 0)` settings. |
| [`cooldown.ts`](shared/cooldown.ts) | Monotonic play-log (`MAX_HISTORY_ENTRIES = 2000`) projected onto the current eligible pool with 3-tier fallback (`neverPlayed -> agedOut -> inCooldown LRU`) and dynamic window `min(800, floor(N * 0.65))`. |
| [`distractors.ts`](shared/distractors.ts) | Efraimidis-Spirakis weighted sampling without replacement (`weightedShuffleSongs`), dual-tier language/category balancing, and 5-tier smart distractor ranking matching language, vocal type, and category. |
| [`scoring.ts`](shared/scoring.ts) | Speed-based single-player and multiplayer scoring with clip-length multipliers (`0.5s` ×2.0, `1s` ×1.5, `3s` ×1.0), combo bonuses, and first-correct speed rewards. |
| [`search.ts`](shared/search.ts) | Normalized search index supporting Traditional/Simplified Chinese aliases, Japanese kana/romaji (`wanakana`), and English artist/title matching. |

### Catalog curation & offline calibration (`scripts/`)

| Script | Behavior |
| :--- | :--- |
| [`harvest-popularity-all.ts`](scripts/harvest-popularity-all.ts) | 3-source harvester combining curated mega-hit charts (`scripts/seeds/megahits-*.ts`), Apple Music RSS Top 100 (`us/tw/hk/jp`), and storefront all-time popularity search (`attribute=artistTerm`). |
| [`deep-sweep-superstars.ts`](scripts/deep-sweep-superstars.ts) | Full-discography sweep across 122 major artists plus 4-pass multi-version, cover, and `THE FIRST TAKE` deduplication via [`catalog-utils.ts`](scripts/catalog-utils.ts). |
| [`calibrate-breadth-depth.ts`](scripts/calibrate-breadth-depth.ts) | Zero-network offline calibrator that computes per-language `artistRank`, per-artist `songRank`, collaboration superstar inheritance, and backward-compatible `difficulty (1\|2\|3)` while keeping every `song.id` stable. |

## Architecture

```text
public/data/                Sharded 4-language JSON catalogs (30,898 tracks) & catalog-index.json
shared/                     Isomorphic TypeScript core shared by React client & Cloudflare Worker
  types.ts                  Song, RoomSettings, SingleGameSettings & DifficultyPreset definitions
  difficulty.ts             2D Breadth x Depth Gaussian filter, weighting & distractor widening
  cooldown.ts               Dynamic pool-scoped non-repeating song selector
  distractors.ts            Weighted shuffle, language/category balancer & smart distractor ranker
  prng.ts / scoring.ts      Deterministic seeded PRNG (daily & room draws) & scoring formulas
  search.ts                 Multilingual romaji/kana/alias autocomplete index
src/                        React 19 Vinyl Studio frontend (dark/light theme, inline SVG flags)
  components/               HomeSetup, QuickPlayPresets, CustomRulesDrawer, MultiplayerLobby, GameViews
  hooks/                    Lazy shard loader (useCatalog) & WebSocket room client (useMultiplayerRoom)
  lib/                      Single-player engine, Web Audio / HTML5 preview player & localStorage
worker/                     Cloudflare Worker + SQLite Durable Object backend
  index.ts                  API router (/api/rooms, /api/preview) & static ASSETS fallback
  roomDO.ts                 WebSocket hibernation Durable Object with persisted room cooldown state
  roomLogic.ts              Authoritative room state machine (LOBBY -> LOADING -> PLAYING -> REVEAL -> FINISHED)
  preview.ts                Fresh Apple Music preview URL lookup & cache fallback by itunesTrackId
scripts/                    Resumable catalog harvesters, OST/work auditors & offline rank calibrator
tests/                      Vitest suite covering shared engine, single-player, Worker/DO & scripts
```

## Deploy to Cloudflare Workers

SongGuesser runs cleanly on Cloudflare Workers' free tier (Static Assets + SQLite Durable Object `RoomDO`).

1. Authenticate with Cloudflare:
   ```bash
   npx wrangler login
   ```
2. Build and deploy:
   ```bash
   npm run build
   npx wrangler deploy
   ```

Configuration lives in [`wrangler.jsonc`](wrangler.jsonc) with Vite integration via `@cloudflare/vite-plugin`. No external database, API keys, or media storage buckets are required.

## Documentation

- [2D Breadth × Depth Gaussian Difficulty Plan](docs/superpowers/plans/2026-12-24-breadth-depth-difficulty-system.md)
- [Four-Language Mega-Hits & Popularity Overhaul Plan](docs/superpowers/plans/2026-12-24-four-lang-megahits-and-popularity-overhaul.md)
- [Pseudo-Random & Dynamic Cooldown Plan](docs/superpowers/plans/2026-12-19-pseudo-random-dynamic-cooldown.md)
- [Vinyl Studio UI v3 Design Specification](docs/superpowers/specs/2026-12-19-ui-redesign-design.md)

## Audio sources and disclaimer

- All song metadata, album artwork, and 30-second audio previews are fetched directly from the public Apple Music / iTunes Search API and streamed from Apple's official preview CDN. No full-length copyrighted audio files are stored or redistributed by this repository.
- Track popularity rankings (`artistRank` / `songRank`) are heuristic game-balance values derived from public storefront ordering and curated charts for quiz gameplay.
