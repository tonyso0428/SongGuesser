import fs from 'node:fs/promises';
import path from 'node:path';
import type { Song } from '../shared/types';

// Exact Romaji readings for iconic kanji-titled songs (1990+)
const EXACT_ROMAJI_MAP: Array<[string, string]> = [
  ['残酷な天使のテーゼ', 'zankoku na tenshi no teeze'],
  ['紅蓮華', 'gurenge'],
  ['炎', 'homura'],
  ['残響散歌', 'zankyosanka zankyou sanka'],
  ['勇者', 'yuusha yusha'],
  ['晴る', 'haru'],
  ['廻廻奇譚', 'kaikai kitan'],
  ['青のすみか', 'ao no sumika'],
  ['一途', 'ichizu'],
  ['喜劇', 'kigeki'],
  ['新時代', 'shinjidai shin jidai'],
  ['紅蓮の弓矢', 'guren no yumiya'],
  ['前前前世', 'zenzenzense'],
  ['打上花火', 'uchiage hanabi'],
  ['世界が終るまでは', 'sekai ga owaru made wa'],
  ['君が好きだと叫びたい', 'kimi ga suki da to sakebitai'],
  ['第ゼロ感', 'dai zero kan'],
  ['君の知らない物語', 'kimi no shiranai monogatari'],
  ['花になって', 'hana ni natte'],
  ['青春コンプレックス', 'seishun konpurekkusu complex'],
  ['祝福', 'shukufuku'],
  ['謎', 'nazo'],
  ['曇天', 'donten'],
  ['地球儀', 'chikyuugi chikyugi'],
  ['光るなら', 'hikaru nara'],
  ['恋', 'koi'],
  ['明日晴れるかな', 'ashita hareru kana'],
  ['感電', 'kanden'],
  ['白日', 'hakujitsu'],
  ['雪の華', 'yuki no hana'],
  ['瞳をとじて', 'hitomi wo tojite'],
  ['家族になろうよ', 'kazoku ni narou yo'],
  ['幾億光年', 'ikuoku kounen'],
  ['千本桜', 'senbonzakura'],
  ['神っぽいな', 'kamippoina'],
  ['東京テディベア', 'tokyo tedybea teddy bear'],
  ['強風オールバック', 'kyoufuu all back'],
  ['美少女無罪', 'bishoujo muzai pirates'],
  ['粛聖', 'shukusei loli kami requiem'],
  ['踊', 'odo'],
  ['唱', 'show shou'],
  ['夜に駆ける', 'yoru ni kakeru'],
  ['群青', 'gunjou gunjo'],
  ['怪物', 'kaibutsu'],
  ['死ぬのがいいわ', 'shinunoga e wa'],
  ['群青日和', 'gunjou biyori'],
  ['今夜はブギー', 'konya wa boogie back'],
  ['接吻', 'seppun'],
  ['逆夢', 'sakayume'],
  ['水平線', 'suiheisen'],
  ['高嶺の花子さん', 'takane no hanakosan'],
  ['怪獣の花唄', 'kaiju no hanauta'],
  ['踊り子', 'odoriko'],
  ['不可幸力', 'fukakouryoku'],
  ['東京フラッシュ', 'tokyo flash'],
  ['春を告げる', 'haru wo tsugeru'],
  ['魔法の絨毯', 'mahou no juutan'],
  ['猫', 'neko'],
  ['虹', 'niji'],
  ['さよならエレジー', 'sayonara erejii elegy'],
  ['新宝島', 'shinta karajima shin takarajima'],
  ['天体観測', 'tentai kansoku'],
  ['若者のすべて', 'wakamono no subete'],
  ['小さな恋のうた', 'chiisana koi no uta'],
  ['夏祭り', 'natsumatsuri'],
  ['青い栞', 'aoi shiori'],
  ['紅', 'kurenai'],
  ['夜明けと蛍', 'yoake to hotaru'],
  ['心拍数', 'shinpakusuu'],
  ['深海少女', 'shinkai shoujo'],
  ['脳漿炸裂ガール', 'noushou sakuretsu girl'],
  ['六兆年と一夜物語', 'rokuchounen to ichiya monogatari'],
  ['砂の惑星', 'suna no wakusei'],
  ['春泥棒', 'harudorobou'],
  ['ただ君に晴れ', 'tada kimi ni hare'],
  ['だから僕は音楽を辞めた', 'dakara boku wa ongaku wo yameta'],
  ['秒針を噛む', 'byoushin wo kamu'],
  ['残機', 'zanki'],
  ['お勉強しといてよ', 'obenkyou shitoite yo'],
  ['晩餐歌', 'bansanka'],
  ['丸の内サディスティック', 'marunouchi sadistic'],
  ['歌舞伎町の女王', 'kabukichou no joou'],
  ['罪と罰', 'tsumi to batsu'],
  ['恋音と雨空', 'koioto to amazora'],
  ['奏', 'kanade'],
  ['点描の唄', 'tenbyou no uta'],
  ['青と夏', 'ao to natsu'],
  ['僕のこと', 'boku no koto'],
  ['春愁', 'shunshuu'],
  ['宿命', 'shukumei'],
  ['馬と鹿', 'uma to shika'],
  ['アイネクライネ', 'eine kleine'],
  ['春雷', 'shunrai'],
  ['灰色と青', 'haiiro to ao'],
  ['海の幽霊', 'umi no yuurei'],
  ['さよーならまたいつか', 'sayonara mata itsuka'],
  ['毎日', 'mainichi'],
  ['愛をこめて花束を', 'ai wo komete hanataba wo'],
  ['楓', 'kaede'],
  ['空も飛べるはず', 'sora mo toberu hazu'],
  ['涙そうそう', 'nada sousou'],
  ['島唄', 'shimauta'],
  ['世界の終わり', 'sekai no owari'],
  ['星座になれたら', 'seiza ni naretara'],
  ['ギターと孤独と蒼い惑星', 'guitar to kodoku to aoi hoshi'],
  ['あのバンド', 'ano band'],
  ['忘れてやらない', 'wasurete yaranai'],
];

async function main() {
  const songsPath = path.resolve(process.cwd(), 'public', 'data', 'songs.json');
  const raw = await fs.readFile(songsPath, 'utf-8');
  const songs = JSON.parse(raw) as Song[];

  let enriched = 0;
  for (const song of songs) {
    for (const [jpFragment, romaji] of EXACT_ROMAJI_MAP) {
      if (song.titleJa.includes(jpFragment)) {
        if (!song.titleRomaji.toLowerCase().includes(romaji.split(' ')[0])) {
          song.titleRomaji = `${romaji} ${song.titleRomaji}`.trim();
          enriched += 1;
        }
        break;
      }
    }
  }

  await fs.writeFile(songsPath, JSON.stringify(songs), 'utf-8');
  console.log(`Enriched Romaji on ${enriched} songs (total ${songs.length}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
