<div align="center">

<img src="public/favicon.svg" width="84" alt="SongGuesser icon" />

# SongGuesser · 音感日和

**多语金曲猜歌网站：30,898 首四语曲库、双维度正态分布难度引擎与实时多人联机对战。**

内置日语・粤语・华语・英文四大分片曲库、正交“歌手阔度 × 曲目深度”高斯难度模型、
动态题池防重复冷却算法，以及基于 Cloudflare Durable Objects 的零成本在线对战房间。

[![在线游玩](https://img.shields.io/badge/在线游玩-Cloudflare%20Workers-10b981?logo=cloudflare&logoColor=white)](https://jp-song-guesser.japansongguess.workers.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![曲库规模](https://img.shields.io/badge/曲库-30%2C898%20首-f59e0b)](public/data/catalog-index.json)
[![测试](https://img.shields.io/badge/Vitest-66%20项通过-10b981?logo=vitest&logoColor=white)](tests)

[快速开始](#快速开始) · [核心机制](#核心机制) · [架构分层](#架构分层) · [部署到 Cloudflare](#部署到-cloudflare-workers) · [文档索引](#文档索引) · [English](README.md) · [繁體中文](README.zh-HK.md) · **简体中文**

</div>

---

**音感日和（SongGuesser）** 是一款使用 React 19、Vite 与 Cloudflare Workers + Durable Objects 构建的多语种猜歌网站（界面语言为繁体中文 `zh-Hant`）。全部音频均直接串流自 Apple Music / iTunes 官方公开 30 秒试听链接（不托管任何完整版权音频），支持单人挑战、每日全球同步挑战以及和好友联机抢答的实时对战房间。

- **30,898 首去重四语分片曲库。** 按所选语系按需加载 JSON 分片：英文（`10,943` 首，1970+）、华语（`7,084` 首，1980+）、日语（`6,572` 首，1990+）、粤语（`6,299` 首，1975+）。支持多语系复选大乱斗并自动平衡各语系与各分类抽题权重。
- **“歌手阔度 × 曲目深度”双维度正态分布难度系统。** 将难度拆分为两个独立的 `0–100` 数值维度：**歌手阔度（Breadth）** 控制解锁最知名歌手的数量，并以高斯钟形曲线集中于顶尖巨星（同时消除老牌歌手曲量膨胀偏差）；**曲目深度（Depth）** 控制每位歌手从第 1 首成名代表作到全专辑冷门 B-side 的解锁范围。主界面提供 **🌟 简单 · 🎯 普通 · 🔥 困难（均衡／广度专精／深度专精） · ⚡ 极限 · 💀 地狱** 五阶快选，展开自定义抽屉可独立调节 `0–100` 连续滑块。
- **Cloudflare Durable Objects 实时多人联机。** 一键生成 4 位房号与邀请链接，支持最多 12 人同时听歌抢答、按手速计分与首答加成、作答后锁定答案并在揭晓画面统一公布对错，以及中途加入自动观战。
- **伪随机与动态题池防重复冷却。** 单人（`localStorage`）与多人房间（Durable Object 持久化存储）均维护单调递增已播记录，根据当前题池规模自动缩放冷却窗口 `min(800, floor(N * 0.65))`，切换主题、语系或歌手时不会清空历史冷却记录。
- **多样玩法与细致交互。** 支持选择题（4/6/9 选 1）、手打歌名（支持日语罗马音与中英文别名补全）、“猜动漫／剧名／电影”（含专属 `workOnly` 影视配乐 OST）、`0.5 秒（×2 积分）` / `1 秒（×1.5 积分）` 极限前奏模式、多选指定歌手（仅该歌手选项或全库干扰）、同语系同声线智能干扰选项，以及持久化全局音量调节与黑胶深浅主题切换。

---

## 快速开始

```bash
git clone https://github.com/tonyso0428/SongGuesser.git
cd SongGuesser
npm install
npm test              # 运行 12 个测试文件（66 项单元与集成测试）
npm run build         # 运行 tsc --noEmit && vite build
npm run dev           # 启动本地 Vite + Cloudflare Worker 开发服务器
```

> **Windows PowerShell 提示**：若 PowerShell 执行策略拦截 `.ps1` 脚本，请改用 `npm.cmd` 和 `npx.cmd`。

## 核心机制

### 共享核心引擎（`shared/`）

| 模块 | 职责说明 |
| :--- | :--- |
| [`difficulty.ts`](shared/difficulty.ts) | 双维度正态分布核心纯函数：计算歌手阔度闸门 $K(B, M)$、曲目深度闸门 $L(D, N_a)$、高斯钟形权重与高难度长尾偏移、指定歌手模式阔度豁免、猜作品模式保底，以及极端 `(0, 0)` 参数下自动放宽干扰选项池。 |
| [`cooldown.ts`](shared/cooldown.ts) | 单调播放日志（上限 2,000 首）投影至当前题池，按 `未播过 → 已过冷却 → 冷却中 LRU` 三层抽题，冷却窗口随题池大小动态缩放 `min(800, floor(N * 0.65))`。 |
| [`distractors.ts`](shared/distractors.ts) | Efraimidis-Spirakis 无放回加权抽样（`weightedShuffleSongs`）、语系与分类双层平衡，以及五阶同语系・同声线・同分类智能干扰选项排序。 |
| [`scoring.ts`](shared/scoring.ts) | 单人连击与多人抢答速度计分公式，支持 `0.5s`（×2.0）、`1s`（×1.5）、`3s`（×1.0）片段时长倍率。 |
| [`search.ts`](shared/search.ts) | 跨语系检索索引，集成 `wanakana` 日语假名／罗马音归一化与中文歌手别名匹配。 |

### 曲库构建与离线校准（`scripts/`）

| 脚本 | 职责说明 |
| :--- | :--- |
| [`harvest-popularity-all.ts`](scripts/harvest-popularity-all.ts) | 三源人气补全管线：整合四语手选神曲榜（`scripts/seeds/megahits-*.ts`）、Apple Music 官方 RSS Top 100（`us/tw/hk/jp`）与 Storefront 历史人气检索（`attribute=artistTerm`）。 |
| [`deep-sweep-superstars.ts`](scripts/deep-sweep-superstars.ts) | 对 122 位高人气巨星进行全专辑扫描，并通过 [`catalog-utils.ts`](scripts/catalog-utils.ts) 执行四阶段多版本／翻唱／`THE FIRST TAKE`／`(Mixed)` 去重清洗。 |
| [`calibrate-breadth-depth.ts`](scripts/calibrate-breadth-depth.ts) | 零网络离线校准脚本：计算语系内 `artistRank`、歌手内 `songRank`、联名合唱神曲知名度继承与向后兼容 `difficulty (1\|2\|3)`，同时保持既有 `song.id` 稳定不变。 |

## 架构分层

```text
public/data/                四语分片 JSON 曲库（30,898 首）与 catalog-index.json
shared/                     前端与 Cloudflare Worker 共享的同构 TypeScript 核心
  types.ts                  Song、RoomSettings、SingleGameSettings 与 DifficultyPreset 类型定义
  difficulty.ts             双维度阔度 × 深度高斯筛选、加权与干扰池自动放宽引擎
  cooldown.ts               动态题池防重复冷却抽题
  distractors.ts            加权洗牌、多语／分类平衡与智能干扰排序
  prng.ts / scoring.ts      种子伪随机数生成器（每日／房间）与计分系统
  search.ts                 多语歌名／罗马音／中文别名搜索索引
src/                        React 19 Vinyl Studio 黑胶工作室前端（深浅主题、内联 SVG 国旗）
  components/               HomeSetup、QuickPlayPresets、CustomRulesDrawer、MultiplayerLobby、对局页面
  hooks/                    按语系懒加载曲库（useCatalog）与多人 WebSocket 客户端（useMultiplayerRoom）
  lib/                      单人游戏状态机、试听音频控制器与 localStorage 持久化
worker/                     Cloudflare Worker + SQLite Durable Object 后端
  index.ts                  API 路由（/api/rooms、/api/preview）与静态资源托管
  roomDO.ts                 WebSocket Durable Object，持久化保存房间冷却历史
  roomLogic.ts              多人房间权威状态机（LOBBY -> LOADING -> PLAYING -> REVEAL -> FINISHED）
  preview.ts                按 itunesTrackId 自动刷新最新试听地址与缓存
scripts/                    支持断点续传的曲库构建脚本、作品 OST 审计与离线双轴校准
tests/                      Vitest 单元与集成测试套件（12 文件、66 项测试）
```

## 部署到 Cloudflare Workers

本项目可直接免费部署至 Cloudflare Workers（静态资源 + SQLite Durable Object `RoomDO`）：

1. 登录 Cloudflare 账号：
   ```bash
   npx wrangler login
   ```
2. 构建并部署：
   ```bash
   npm run build
   npx wrangler deploy
   ```

部署配置位于 [`wrangler.jsonc`](wrangler.jsonc)，通过 `@cloudflare/vite-plugin` 自动打包前端与 Worker，无需额外数据库或密钥。

## 文档索引

- [阔度 × 深度双维度正态分布难度系统计划](docs/superpowers/plans/2026-12-24-breadth-depth-difficulty-system.md)
- [四语神曲收录与真实人气重校准计划](docs/superpowers/plans/2026-12-24-four-lang-megahits-and-popularity-overhaul.md)
- [伪随机与动态冷却池计划](docs/superpowers/plans/2026-12-19-pseudo-random-dynamic-cooldown.md)
- [Vinyl Studio UI v3 设计规格](docs/superpowers/specs/2026-12-19-ui-redesign-design.md)

## 音源与免责声明

- 所有歌曲元数据、专辑封面与 30 秒试听音频均来自 Apple Music / iTunes 公开搜索 API 并直接串流官方试听 CDN，本仓库不存储或分发任何完整版权音频文件。
- 歌手与曲目知名度排名（`artistRank` / `songRank`）为结合公开榜单与精选歌单计算的猜歌游戏难度权重，仅用于游戏体验平衡。
