import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song, SongCategory, WorkType } from '../shared/types';
import { normalizeQuery } from '../shared/search';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');

interface StrictWorkRule {
  artists: string[]; // Normalized artist substrings that MUST match
  titles: string[]; // Exact normalized title (before parentheses) OR exact match
  workTitleZh: string;
  workTitleJa?: string | null;
  workType: Exclude<WorkType, null>;
  addCategory?: SongCategory;
}

const NOISE_VERSION_RE = /(伴奏版|演奏版|鋼琴演奏|piano\s*echoes|orchestra\s*ver)/i;

// 100% strictly verified Artist + Title -> Work mappings (NO loose substring matching!)
const STRICT_JA_WORKS: StrictWorkRule[] = [
  { artists: ['高橋洋子'], titles: ['残酷な天使のテーゼ'], workTitleZh: '新世紀福音戰士', workTitleJa: '新世紀エヴァンゲリオン', workType: 'anime' },
  { artists: ['宇多田ヒカル'], titles: ['One Last Kiss'], workTitleZh: '新·福音戰士劇場版', workTitleJa: 'シン・エヴァンゲリオン劇場版', workType: 'movie' },
  { artists: ['LiSA'], titles: ['紅蓮華'], workTitleZh: '鬼滅之刃', workTitleJa: '鬼滅の刃', workType: 'anime' },
  { artists: ['LiSA'], titles: ['炎'], workTitleZh: '鬼滅之刃 無限列車篇', workTitleJa: '劇場版 鬼滅の刃 無限列車編', workType: 'movie' },
  { artists: ['Aimer'], titles: ['残響散歌'], workTitleZh: '鬼滅之刃', workTitleJa: '鬼滅の刃', workType: 'anime' },
  { artists: ['MAN WITH A MISSION', 'milet'], titles: ['絆ノ奇跡'], workTitleZh: '鬼滅之刃 刀匠村篇', workTitleJa: '鬼滅の刃 刀鍛冶の里編', workType: 'anime' },
  { artists: ['MY FIRST STORY', 'HYDE'], titles: ['夢幻'], workTitleZh: '鬼滅之刃 柱訓練篇', workTitleJa: '鬼滅の刃 柱稽古編', workType: 'anime' },
  { artists: ['YOASOBI'], titles: ['アイドル'], workTitleZh: '我推的孩子', workTitleJa: '【推しの子】', workType: 'anime' },
  { artists: ['YOASOBI'], titles: ['勇者'], workTitleZh: '葬送的芙莉蓮', workTitleJa: '葬送のフリーレン', workType: 'anime' },
  { artists: ['ヨルシカ'], titles: ['晴る'], workTitleZh: '葬送的芙莉蓮', workTitleJa: '葬送のフリーレン', workType: 'anime' },
  { artists: ['milet'], titles: ['Anytime Anywhere'], workTitleZh: '葬送的芙莉蓮', workTitleJa: '葬送のフリーレン', workType: 'anime' },
  { artists: ['Eve'], titles: ['廻廻奇譚'], workTitleZh: '咒術迴戰', workTitleJa: '呪術廻戦', workType: 'anime' },
  { artists: ['キタニタツヤ'], titles: ['青のすみか'], workTitleZh: '咒術迴戰', workTitleJa: '呪術廻戦', workType: 'anime' },
  { artists: ['King Gnu'], titles: ['SPECIALZ'], workTitleZh: '咒術迴戰', workTitleJa: '呪術廻戦', workType: 'anime' },
  { artists: ['羊文学'], titles: ['more than words'], workTitleZh: '咒術迴戰', workTitleJa: '呪術廻戦', workType: 'anime' },
  { artists: ['King Gnu'], titles: ['一途', '逆夢'], workTitleZh: '劇場版 咒術迴戰 0', workTitleJa: '劇場版 呪術廻戦 0', workType: 'movie' },
  { artists: ['米津玄師'], titles: ['KICK BACK'], workTitleZh: '鏈鋸人', workTitleJa: 'チェンソーマン', workType: 'anime' },
  { artists: ['ano'], titles: ['ちゅ、多様性。'], workTitleZh: '鏈鋸人', workTitleJa: 'チェンソーマン', workType: 'anime' },
  { artists: ['ずっと真夜中でいいのに。'], titles: ['残機'], workTitleZh: '鏈鋸人', workTitleJa: 'チェンソーマン', workType: 'anime' },
  { artists: ['Creepy Nuts'], titles: ['Bling-Bang-Bang-Born'], workTitleZh: '肌肉魔法使-MASHLE-', workTitleJa: 'マッシュル-MASHLE-', workType: 'anime' },
  { artists: ['Creepy Nuts'], titles: ['オトノケ'], workTitleZh: '膽大黨', workTitleJa: 'ダンダダン', workType: 'anime' },
  { artists: ['ずっと真夜中でいいのに。'], titles: ['TAIDADA'], workTitleZh: '膽大黨', workTitleJa: 'ダンダダン', workType: 'anime' },
  { artists: ['Official髭男dism'], titles: ['ミックスナッツ'], workTitleZh: '間諜家家酒', workTitleJa: 'SPY×FAMILY', workType: 'anime' },
  { artists: ['星野源'], titles: ['喜劇'], workTitleZh: '間諜家家酒', workTitleJa: 'SPY×FAMILY', workType: 'anime' },
  { artists: ['BUMP OF CHICKEN'], titles: ['SOUVENIR'], workTitleZh: '間諜家家酒', workTitleJa: 'SPY×FAMILY', workType: 'anime' },
  { artists: ['yama'], titles: ['色彩'], workTitleZh: '間諜家家酒', workTitleJa: 'SPY×FAMILY', workType: 'anime' },
  { artists: ['Ado'], titles: ['新時代', '私は最強', '逆光', '風のゆくえ'], workTitleZh: '航海王劇場版：紅髮歌姬', workTitleJa: 'ONE PIECE FILM RED', workType: 'movie' },
  { artists: ['Linked Horizon'], titles: ['紅蓮の弓矢'], workTitleZh: '進擊的巨人', workTitleJa: '進撃の巨人', workType: 'anime' },
  { artists: ['SiM'], titles: ['The Rumbling'], workTitleZh: '進擊的巨人', workTitleJa: '進撃の巨人', workType: 'anime' },
  { artists: ['RADWIMPS'], titles: ['前前前世', 'スパークル', 'なんでもないや', '夢灯籠'], workTitleZh: '你的名字。', workTitleJa: '君の名は。', workType: 'movie' },
  { artists: ['RADWIMPS'], titles: ['すずめ'], workTitleZh: '鈴芽之旅', workTitleJa: 'すずめの戸締まり', workType: 'movie' },
  { artists: ['米津玄師', 'DAOKO'], titles: ['打上花火'], workTitleZh: '煙花', workTitleJa: '打ち上げ花火、下から見るか? 横から見るか?', workType: 'movie' },
  { artists: ['WANDS'], titles: ['世界が終るまでは…', '世界が終るまでは'], workTitleZh: '灌籃高手', workTitleJa: 'スラムダンク', workType: 'anime' },
  { artists: ['BAAD'], titles: ['君が好きだと叫びたい'], workTitleZh: '灌籃高手', workTitleJa: 'スラムダンク', workType: 'anime' },
  { artists: ['10-FEET'], titles: ['第ゼロ感'], workTitleZh: '灌籃高手 THE FIRST SLAM DUNK', workTitleJa: 'THE FIRST SLAM DUNK', workType: 'movie' },
  { artists: ['和田光司', '流田Project'], titles: ['Butter-Fly'], workTitleZh: '數碼寶貝大冒險', workTitleJa: 'デジモンアドベンチャー', workType: 'anime' },
  { artists: ['fripSide'], titles: ['only my railgun'], workTitleZh: '科學超電磁砲', workTitleJa: 'とある科学の超電磁砲', workType: 'anime' },
  { artists: ['supercell'], titles: ['君の知らない物語'], workTitleZh: '化物語', workTitleJa: '化物語', workType: 'anime' },
  { artists: ['ClariS'], titles: ['コネクト'], workTitleZh: '魔法少女小圓', workTitleJa: '魔法少女まどか☆マギカ', workType: 'anime' },
  { artists: ['LiSA'], titles: ['crossing field'], workTitleZh: '刀劍神域', workTitleJa: 'ソードアート・オンライン', workType: 'anime' },
  { artists: ['ReoNa'], titles: ['ANIMA'], workTitleZh: '刀劍神域 Alicization', workTitleJa: 'ソードアート・オンライン', workType: 'anime' },
  { artists: ['YUI'], titles: ['again'], workTitleZh: '鋼之鍊金術師 BROTHERHOOD', workTitleJa: '鋼の錬金術師 FULLMETAL ALCHEMIST', workType: 'anime' },
  { artists: ['緑黄色社会'], titles: ['花になって'], workTitleZh: '藥師少女的獨語', workTitleJa: '薬屋のひとりごと', workType: 'anime' },
  { artists: ['Uru'], titles: ['アンビバレント'], workTitleZh: '藥師少女的獨語', workTitleJa: '薬屋のひとりごと', workType: 'anime' },
  { artists: ['結束バンド'], titles: ['青春コンプレックス', '星座になれたら', 'ギターと孤独と蒼い惑星', 'あのバンド', '忘れてやらない'], workTitleZh: '孤獨搖滾！', workTitleJa: 'ぼっち・ざ・ろっく!', workType: 'anime' },
  { artists: ['トゲナシトゲアリ'], titles: ['雑踏、僕らの街', '空の箱', '誰にもなれない私だから'], workTitleZh: 'GIRLS BAND CRY 少女樂團吶喊吧', workTitleJa: 'ガールズバンドクライ', workType: 'anime' },
  { artists: ['MyGO!!!!!'], titles: ['迷星叫', '壱雫空', '春日影', '碧天伴走'], workTitleZh: "BanG Dream! It's MyGO!!!!!", workTitleJa: "BanG Dream! It's MyGO!!!!!", workType: 'anime' },
  { artists: ['SPYAIR'], titles: ['イマジネーション', 'オレンジ'], workTitleZh: '排球少年！！', workTitleJa: 'ハイキュー!!', workType: 'anime' },
  { artists: ['BURNOUT SYNDROMES'], titles: ['FLY HIGH!!', 'ヒカリアレ'], workTitleZh: '排球少年！！', workTitleJa: 'ハイキュー!!', workType: 'anime' },
  { artists: ['米津玄師'], titles: ['ピースサイン'], workTitleZh: '我的英雄學院', workTitleJa: '僕のヒーローアカデミア', workType: 'anime' },
  { artists: ['Mrs. GREEN APPLE'], titles: ['インフェルノ'], workTitleZh: '炎炎消防隊', workTitleJa: '炎炎ノ消防隊', workType: 'anime' },
  { artists: ['Mrs. GREEN APPLE'], titles: ['ライラック'], workTitleZh: '失憶投捕', workTitleJa: '忘却バッテリー', workType: 'anime' },
  { artists: ['YOASOBI'], titles: ['祝福'], workTitleZh: '機動戰士鋼彈 水星的魔女', workTitleJa: '機動戦士ガンダム 水星の魔女', workType: 'anime' },
  { artists: ['倉木麻衣'], titles: ['Secret of my heart'], workTitleZh: '名偵探柯南', workTitleJa: '名探偵コナン', workType: 'anime' },
  { artists: ['小松未歩'], titles: ['謎'], workTitleZh: '名偵探柯南', workTitleJa: '名探偵コナン', workType: 'anime' },
  { artists: ['いきものがかり'], titles: ['ブルーバード'], workTitleZh: '火影忍者疾風傳', workTitleJa: 'NARUTO -ナルト- 疾風伝', workType: 'anime' },
  { artists: ['KANA-BOON'], titles: ['シルエット'], workTitleZh: '火影忍者疾風傳', workTitleJa: 'NARUTO -ナルト- 疾風伝', workType: 'anime' },
  { artists: ['FLOW'], titles: ['GO!!!', 'Sign'], workTitleZh: '火影忍者', workTitleJa: 'NARUTO -ナルト-', workType: 'anime' },
  { artists: ['DOES'], titles: ['曇天'], workTitleZh: '銀魂', workTitleJa: '銀魂', workType: 'anime' },
  { artists: ['SPYAIR'], titles: ['サムライハート'], workTitleZh: '銀魂', workTitleJa: '銀魂', workType: 'anime' },
  { artists: ['米津玄師'], titles: ['地球儀'], workTitleZh: '蒼鷺與少年', workTitleJa: '君たちはどう生きるか', workType: 'movie' },
  { artists: ['木村弓', '木村 弓'], titles: ['いつも何度でも'], workTitleZh: '神隱少女', workTitleJa: '千と千尋の神隠し', workType: 'movie' },
  { artists: ['Official髭男dism'], titles: ['Cry Baby'], workTitleZh: '東京復仇者', workTitleJa: '東京リベンジャーズ', workType: 'anime' },
  { artists: ['UNISON SQUARE GARDEN'], titles: ['シュガーソングとビターステップ'], workTitleZh: '血界戰線', workTitleJa: '血界戦線', workType: 'anime' },
  { artists: ["μ's"], titles: ['Snow halation'], workTitleZh: 'Love Live!', workTitleJa: 'ラブライブ!', workType: 'anime' },
  { artists: ['涼宮ハルヒ'], titles: ['God knows...'], workTitleZh: '涼宮春日的憂鬱', workTitleJa: '涼宮ハルヒの憂鬱', workType: 'anime' },
  { artists: ['ZONE'], titles: ['secret base'], workTitleZh: '我們仍未知道那天所看見的花名。', workTitleJa: 'あの日見た花の名前を僕達はまだ知らない。', workType: 'anime' },
  { artists: ['Goose house'], titles: ['光るなら'], workTitleZh: '四月是你的謊言', workTitleJa: '四月は君の嘘', workType: 'anime' },
  { artists: ['さユり'], titles: ['花の塔'], workTitleZh: '莉可麗絲 Lycoris Recoil', workTitleJa: 'リコリス・リコイル', workType: 'anime' },
  { artists: ['美波'], titles: ['カワキヲアメク'], workTitleZh: '家有女友', workTitleJa: 'ドメスティックな彼女', workType: 'anime' },
  { artists: ['amazarashi'], titles: ['境界線'], workTitleZh: '86―不存在的戰區―', workTitleJa: '86-エイティシックス-', workType: 'anime' },
  { artists: ['SawanoHiroyuki[nZk]'], titles: ['Avid'], workTitleZh: '86―不存在的戰區―', workTitleJa: '86-エイティシックス-', workType: 'anime' },
  { artists: ['SawanoHiroyuki[nZk]'], titles: ['aLIEz'], workTitleZh: 'ALDNOAH.ZERO', workTitleJa: 'アルドノア・ゼロ', workType: 'anime' },
  { artists: ['Aimer'], titles: ['Brave Shine'], workTitleZh: 'Fate/stay night [UBW]', workTitleJa: 'Fate/stay night [UBW]', workType: 'anime' },
  { artists: ['EGOIST'], titles: ['Departures'], workTitleZh: '罪惡王冠', workTitleJa: 'ギルティクラウン', workType: 'anime' },
  { artists: ['supercell'], titles: ['My Dearest'], workTitleZh: '罪惡王冠', workTitleJa: 'ギルティクラウン', workType: 'anime' },
  { artists: ['女王蜂'], titles: ['火炎'], workTitleZh: '多羅羅', workTitleJa: 'どろろ', workType: 'anime' },
  { artists: ['MYTH & ROID'], titles: ['Paradisus-Paradoxum'], workTitleZh: 'Re:從零開始的異世界生活', workTitleJa: 'Re:ゼロから始める異世界生活', workType: 'anime' },
  { artists: ['MYTH & ROID'], titles: ['VORACITY'], workTitleZh: 'OVERLORD 不死者之王', workTitleJa: 'オーバーロード', workType: 'anime' },
  { artists: ['Vaundy'], titles: ['裸の勇者'], workTitleZh: '國王排名', workTitleJa: '王様ランキング', workType: 'anime' },
  { artists: ['ナナヲアカリ'], titles: ['チューリングラブ'], workTitleZh: '理科生墜入情網，故嘗試證明。', workTitleJa: '理系が恋に落ちたので証明してみた。', workType: 'anime' },
  { artists: ['秦 基博'], titles: ['ひまわりの約束'], workTitleZh: 'STAND BY ME 哆啦A夢', workTitleJa: 'STAND BY ME ドラえもん', workType: 'movie' },
  // J-Drama & Movie
  { artists: ['米津玄師'], titles: ['Lemon'], workTitleZh: '法醫女王 Unnatural', workTitleJa: 'アンナチュラル', workType: 'drama' },
  { artists: ['米津玄師'], titles: ['感電'], workTitleZh: 'MIU404', workTitleJa: 'MIU404', workType: 'drama' },
  { artists: ['宇多田ヒカル'], titles: ['First Love'], workTitleZh: 'First Love 初戀', workTitleJa: 'First Love 初恋', workType: 'drama' },
  { artists: ['宇多田ヒカル'], titles: ['Prisoner Of Love'], workTitleZh: 'Last Friends 最後的朋友', workTitleJa: 'ラスト・フレンズ', workType: 'drama' },
  { artists: ['星野源'], titles: ['恋'], workTitleZh: '月薪嬌妻（逃避雖可恥但有用）', workTitleJa: '逃げるは恥だが役に立つ', workType: 'drama' },
  { artists: ['Official髭男dism'], titles: ['Subtitle'], workTitleZh: 'silent 靜雪', workTitleJa: 'silent', workType: 'drama' },
  { artists: ['Official髭男dism'], titles: ['Pretender'], workTitleZh: '信用詐欺師JP', workTitleJa: 'コンフィデンスマンJP', workType: 'movie' },
  { artists: ['Official髭男dism'], titles: ['I LOVE...'], workTitleZh: '戀愛可以持續到天長地久', workTitleJa: '恋はつづくよどこまでも', workType: 'drama' },
  { artists: ['小田和正', '小田 和正'], titles: ['ラブ・ストーリーは突然に'], workTitleZh: '東京愛情故事', workTitleJa: '東京ラブストーリー', workType: 'drama' },
  { artists: ['久保田利伸'], titles: ['LA・LA・LA LOVE SONG', 'La La La Love Song'], workTitleZh: '長假', workTitleJa: 'ロングバケーション', workType: 'drama' },
  { artists: ['Mr.Children'], titles: ['HANABI'], workTitleZh: '空中急診英雄 Code Blue', workTitleJa: 'コード・ブルー', workType: 'drama' },
  { artists: ['嵐'], titles: ['Love so sweet'], workTitleZh: '花樣男子（流星花園）', workTitleJa: '花より男子', workType: 'drama' },
  { artists: ['桑田佳祐'], titles: ['明日晴れるかな'], workTitleZh: '求婚大作戰', workTitleJa: 'プロポーズ大作戦', workType: 'drama' },
  { artists: ['MISIA'], titles: ['Everything'], workTitleZh: '大和拜金女', workTitleJa: 'やまとなでしこ', workType: 'drama' },
  { artists: ['King Gnu'], titles: ['白日'], workTitleZh: 'Innocence 冤罪律師', workTitleJa: 'イノセンス 冤罪弁護士', workType: 'drama' },
  { artists: ['back number'], titles: ['クリスマスソング', 'Christmas Song'], workTitleZh: '朝5晚9～俊俏和尚愛上我～', workTitleJa: '5→9〜私に恋したお坊さん〜', workType: 'drama' },
  { artists: ['中島美嘉'], titles: ['雪の華'], workTitleZh: '雪之華', workTitleJa: '雪の華', workType: 'movie' },
  { artists: ['平井堅'], titles: ['瞳をとじて', '輕閉雙眼'], workTitleZh: '在世界中心呼喊愛情', workTitleJa: '世界の中心で、愛をさけぶ', workType: 'movie' },
  { artists: ['Omoinotake'], titles: ['幾億光年'], workTitleZh: 'Eye Love You', workTitleJa: 'Eye Love You', workType: 'drama' },
  { artists: ['DREAMS COME TRUE'], titles: ['LOVE LOVE LOVE'], workTitleZh: '跟我說愛我', workTitleJa: '愛していると言ってくれ', workType: 'drama' },
  { artists: ['ZARD'], titles: ['負けないで'], workTitleZh: '白鳥麗子', workTitleJa: '白鳥麗子でございます!', workType: 'drama' },
  { artists: ['スピッツ'], titles: ['空も飛べるはず'], workTitleZh: '白線流', workTitleJa: '白線流し', workType: 'drama' },
];

const STRICT_YUE_WORKS: StrictWorkRule[] = [
  { artists: ['張國榮'], titles: ['追', '今生今世'], workTitleZh: '金枝玉葉', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['張國榮', '羅文'], titles: ['當年情'], workTitleZh: '英雄本色', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['梅艷芳'], titles: ['夕陽之歌'], workTitleZh: '英雄本色 III', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['張國榮'], titles: ['倩女幽魂'], workTitleZh: '倩女幽魂', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['劉德華'], titles: ['無間道'], workTitleZh: '無間道', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['鄭伊健'], titles: ['友情歲月'], workTitleZh: '古惑仔之人在江湖', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['陳奕迅', '張智霖'], titles: ['歲月如歌'], workTitleZh: '衝上雲霄', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['吳若希'], titles: ['越難越愛'], workTitleZh: '使徒行者', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['林峯'], titles: ['愛在記憶中找你'], workTitleZh: '歲月風雲', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['林峯', '古天樂'], titles: ['天命最高'], workTitleZh: '尋秦記', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['張智霖'], titles: ['祝君好'], workTitleZh: '十月初五的月光', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['陳百強'], titles: ['一生何求'], workTitleZh: '義不容情', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['羅文'], titles: ['鐵血丹心', '世間始終你好', '滿江紅'], workTitleZh: '射鵰英雄傳', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['許冠傑'], titles: ['滄海一聲笑'], workTitleZh: '笑傲江湖', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['林子祥'], titles: ['男兒當自強'], workTitleZh: '黃飛鴻', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['鄭秀文'], titles: ['終身美麗'], workTitleZh: '瘦身男女', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['ToNick'], titles: ['長相廝守'], workTitleZh: '救殭清道夫', workType: 'movie', addCategory: 'canto_ost' },
  { artists: ['古巨基'], titles: ['義海豪情'], workTitleZh: '巾幗梟雄之義海豪情', workType: 'drama', addCategory: 'canto_ost' },
  { artists: ['周華健'], titles: ['難唸的經'], workTitleZh: '天龍八部', workType: 'drama', addCategory: 'canto_ost' },
];

const STRICT_ZH_WORKS: StrictWorkRule[] = [
  { artists: ['動力火車'], titles: ['當'], workTitleZh: '還珠格格', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['庾澄慶'], titles: ['情非得已'], workTitleZh: '流星花園', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['戴佩妮'], titles: ['你要的愛'], workTitleZh: '流星花園', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['孫燕姿'], titles: ['遇見'], workTitleZh: '向左走向右走', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['八三夭'], titles: ['想見你想見你想見你'], workTitleZh: '想見你', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['伍佰 & China Blue'], titles: ['Last Dance'], workTitleZh: '想見你', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['胡夏'], titles: ['那些年'], workTitleZh: '那些年，我們一起追的女孩', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['田馥甄'], titles: ['小幸運'], workTitleZh: '我的少女時代', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['盧廣仲'], titles: ['刻在我心底的名字'], workTitleZh: '刻在你心底的名字', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['盧廣仲'], titles: ['魚仔'], workTitleZh: '花甲男孩轉大人', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['韋禮安'], titles: ['如果可以'], workTitleZh: '月老', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['韋禮安'], titles: ['還是會'], workTitleZh: '我可能不會愛你', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['告五人'], titles: ['好不容易'], workTitleZh: '華燈初上', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['A-Lin'], titles: ['有一種悲傷'], workTitleZh: '比悲傷更悲傷的故事', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['毛不易'], titles: ['不染'], workTitleZh: '香蜜沉沉燼如霜', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['周深'], titles: ['大魚'], workTitleZh: '大魚海棠', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['周興哲'], titles: ['以後別做朋友'], workTitleZh: '16 個夏天', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['丁噹'], titles: ['手掌心'], workTitleZh: '蘭陵王', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['丁噹'], titles: ['我愛他'], workTitleZh: '下一站，幸福', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['梁靜茹'], titles: ['沒有如果'], workTitleZh: '敗犬女王', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['楊丞琳'], titles: ['曖昧'], workTitleZh: '惡魔在身邊', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['5566'], titles: ['我難過'], workTitleZh: 'MVP 情人', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['F.I.R. 飛兒樂團'], titles: ['Lydia', '我們的愛'], workTitleZh: '鬥魚', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['張韶涵'], titles: ['遺失的美好'], workTitleZh: '海豚灣戀人', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['S.H.E'], titles: ['怎麼辦'], workTitleZh: '花樣少年少女', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['周杰倫'], titles: ['不能說的秘密'], workTitleZh: '不能說的秘密', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['周杰倫'], titles: ['菊花台'], workTitleZh: '滿城盡帶黃金甲', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['周杰倫'], titles: ['霍元甲'], workTitleZh: '霍元甲', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['G.E.M. 鄧紫棋'], titles: ['光年之外'], workTitleZh: '星際過客', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['陳粒'], titles: ['當我在這裡'], workTitleZh: '我在故宮修文物', workType: 'movie', addCategory: 'mando_ost' },
  { artists: ['胡夏'], titles: ['偏愛人間煙火'], workTitleZh: '長相思', workType: 'drama', addCategory: 'mando_ost' },
  { artists: ['胡夏'], titles: ['我們的愛沒有錯'], workTitleZh: '泡沫之夏', workType: 'drama', addCategory: 'mando_ost' },
];

function stripParen(title: string): string {
  return title
    .replace(/\s*[\(\[（《「].*$/g, '')
    .replace(/\s*[-–—]\s*(?:From|Be a flower|Spinning Globe|Peace Sign|Naked Style|TV ver|Movie ver|Anime ver|English ver|Last Episode).*$/i, '')
    .trim();
}

function matchesRule(song: Song, rule: StrictWorkRule): boolean {
  const normArtist = normalizeQuery(song.artistJa);
  const artistOk = rule.artists.some((a) => {
    const na = normalizeQuery(a);
    return normArtist === na || normArtist.includes(na);
  });
  if (!artistOk) return false;

  const baseTitle = normalizeQuery(stripParen(song.titleJa));
  const fullTitle = normalizeQuery(song.titleJa);
  return rule.titles.some((t) => {
    const nt = normalizeQuery(t);
    return baseTitle === nt || fullTitle === nt;
  });
}

async function auditFile(filename: string, rules: StrictWorkRule[]) {
  const filePath = path.join(DATA_DIR, filename);
  const songs = JSON.parse(await fs.readFile(filePath, 'utf-8')) as Song[];

  let cleared = 0;
  let keptOrFixed = 0;
  let removedNoise = 0;

  const cleaned: Song[] = [];
  for (const s of songs) {
    // Keep already-curated workOnly tracks untouched
    if (s.workOnly) {
      cleaned.push(s);
      continue;
    }

    // Remove instrumental / piano-echoes noise that slipped in
    if (NOISE_VERSION_RE.test(s.titleJa) || NOISE_VERSION_RE.test(s.artistJa)) {
      removedNoise += 1;
      continue;
    }

    const hadWork = Boolean(s.workTitleZh);
    const matched = rules.find((r) => matchesRule(s, r));

    if (matched) {
      s.workTitleZh = matched.workTitleZh;
      s.workTitleJa = matched.workTitleJa ?? s.workTitleJa ?? null;
      s.workType = matched.workType;
      if (matched.addCategory && !s.categories.includes(matched.addCategory)) {
        s.categories.push(matched.addCategory);
      }
      keptOrFixed += 1;
    } else if (hadWork) {
      s.workTitleZh = null;
      s.workTitleJa = null;
      s.workType = null;
      s.categories = s.categories.filter((c) => c !== 'canto_ost' && c !== 'mando_ost');
      if (s.categories.length === 0) {
        s.categories.push(s.language === 'yue' ? 'canto_ktv' : s.language === 'zh' ? 'mando_ktv' : 'jpop');
      }
      cleared += 1;
    }
    cleaned.push(s);
  }

  await fs.writeFile(filePath, JSON.stringify(cleaned), 'utf-8');
  console.log(
    `${filename}: verified ${keptOrFixed} strict works, cleared ${cleared} false matches, removed ${removedNoise} instrumental/cover noise (remaining ${cleaned.length}).`
  );
}

async function main() {
  await auditFile('songs-ja.json', STRICT_JA_WORKS);
  await auditFile('songs-yue.json', STRICT_YUE_WORKS);
  await auditFile('songs-zh.json', STRICT_ZH_WORKS);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
