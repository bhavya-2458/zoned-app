/**
 * Lightweight, 100% client-side, zero-API Unicode phonetic transliterator for:
 *  - Devanagari (Hindi / Marathi: U+0900–U+097F)
 *  - Gujarati (U+0A80–U+0AFF)
 *  - Gurmukhi (Punjabi: U+0A00–U+0A7F)
 *  - Korean Hangul (Revised Romanization: U+AC00–U+D7A3)
 *  - Japanese Hiragana & Katakana (Hepburn Romaji: U+3040–U+30FF)
 *  - Cyrillic (U+0400–U+04FF), Greek (U+0370–U+03FF), Arabic (U+0600–U+06FF)
 *
 * Runs instantaneously offline with zero credits, zero network calls, and zero popups.
 */

const INDIC_SCRIPT_REGEX = /[\u0900-\u097F\u0A00-\u0A7F\u0A80-\u0AFF]/;
const HANGUL_REGEX = /[\uAC00-\uD7A3]/;
const KANA_REGEX = /[\u3040-\u30FF]/;
const CJK_KANJI_REGEX = /[\u4E00-\u9FFF]/;
const EXTRA_OFFLINE_SCRIPT_REGEX = /[\u0400-\u04FF\u0370-\u03FF\u0600-\u06FF]/;

// --- DEVANAGARI (Hindi / Marathi) ---
const DEVA_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e',
};

const DEVA_CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'ऩ': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ऱ': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y',
};

const DEVA_NUKTA_BASE: Record<string, string> = {
  'क': 'q', 'ख': 'kh', 'ग': 'gh', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f', 'य': 'y',
};

const DEVA_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o', 'ॅ': 'e',
};

// --- GUJARATI ---
const GUJ_VOWELS: Record<string, string> = {
  'અ': 'a', 'આ': 'aa', 'ઇ': 'i', 'ઈ': 'ee', 'ઉ': 'u', 'ઊ': 'oo',
  'ઋ': 'ri', 'એ': 'e', 'ઐ': 'ai', 'ઓ': 'o', 'ઔ': 'au', 'ઑ': 'o', 'ઍ': 'e',
};

const GUJ_CONSONANTS: Record<string, string> = {
  'ક': 'k', 'ખ': 'kh', 'ગ': 'g', 'ઘ': 'gh', 'ઙ': 'ng',
  'ચ': 'ch', 'છ': 'chh', 'જ': 'j', 'ઝ': 'jh', 'ઞ': 'ny',
  'ટ': 't', 'ઠ': 'th', 'ડ': 'd', 'ઢ': 'dh', 'ણ': 'n',
  'ત': 't', 'થ': 'th', 'દ': 'd', 'ધ': 'dh', 'ન': 'n',
  'પ': 'p', 'ફ': 'f', 'બ': 'b', 'ભ': 'bh', 'મ': 'm',
  'ય': 'y', 'ર': 'r', 'લ': 'l', 'ળ': 'l', 'વ': 'v',
  'શ': 'sh', 'ષ': 'sh', 'સ': 's', 'હ': 'h',
};

const GUJ_MATRAS: Record<string, string> = {
  'ા': 'a', 'િ': 'i', 'ી': 'ee', 'ુ': 'u', 'ૂ': 'oo',
  'ૃ': 'ri', 'ે': 'e', 'ૈ': 'ai', 'ો': 'o', 'ૌ': 'au',
  'ૉ': 'o', 'ૅ': 'e',
};

// --- GURMUKHI (Punjabi) ---
const GUR_VOWELS: Record<string, string> = {
  'ਅ': 'a', 'ਆ': 'aa', 'ਇ': 'i', 'ਈ': 'ee', 'ਉ': 'u', 'ਊ': 'oo',
  'ਏ': 'e', 'ਐ': 'ai', 'ਓ': 'o', 'ਔ': 'au',
};

const GUR_CONSONANTS: Record<string, string> = {
  'ਕ': 'k', 'ਖ': 'kh', 'ਗ': 'g', 'ਘ': 'gh', 'ਙ': 'ng',
  'ਚ': 'ch', 'ਛ': 'chh', 'ਜ': 'j', 'ਝ': 'jh', 'ਞ': 'ny',
  'ਟ': 't', 'ਠ': 'th', 'ਡ': 'd', 'ਢ': 'dh', 'ਣ': 'n',
  'ਤ': 't', 'ਥ': 'th', 'ਦ': 'd', 'ਧ': 'dh', 'ਨ': 'n',
  'ਪ': 'p', 'ਫ': 'ph', 'ਬ': 'b', 'ਭ': 'bh', 'ਮ': 'm',
  'ਯ': 'y', 'ਰ': 'r', 'ਲ': 'l', 'ਲ਼': 'l', 'ਵ': 'v', 'ੜ': 'r',
  'ਸ਼': 'sh', 'ਸ': 's', 'ਹ': 'h',
  'ਖ਼': 'kh', 'ਗ਼': 'gh', 'ਜ਼': 'z', 'ਫ਼': 'f',
};

const GUR_NUKTA_BASE: Record<string, string> = {
  'ਸ': 'sh', 'ਖ': 'kh', 'ਗ': 'gh', 'ਜ': 'z', 'ਫ': 'f', 'ਲ': 'l',
};

const GUR_MATRAS: Record<string, string> = {
  'ਾ': 'a', 'ਿ': 'i', 'ੀ': 'ee', 'ੁ': 'u', 'ੂ': 'oo',
  'ੇ': 'e', 'ੈ': 'ai', 'ੋ': 'o', 'ੌ': 'au',
};

const HALANTS = new Set(['्', '્', '੍']);
const NUKTAS = new Set(['़', '઼', '਼']);
const NASALS = new Set(['ं', 'ँ', 'ં', 'ઁ', 'ਂ', 'ੰ']);
const VISARGAS = new Set(['ः', 'ઃ', 'ਃ']);
const ADDAK = 'ੱ';

interface ScriptSpec {
  vowels: Record<string, string>;
  consonants: Record<string, string>;
  nuktaBase?: Record<string, string>;
  matras: Record<string, string>;
  halant: string;
  nukta: string;
  nasals: Set<string>;
}

const DEVA_SPEC: ScriptSpec = {
  vowels: DEVA_VOWELS,
  consonants: DEVA_CONSONANTS,
  nuktaBase: DEVA_NUKTA_BASE,
  matras: DEVA_MATRAS,
  halant: '्',
  nukta: '़',
  nasals: new Set(['ं', 'ँ']),
};

const GUJ_SPEC: ScriptSpec = {
  vowels: GUJ_VOWELS,
  consonants: GUJ_CONSONANTS,
  matras: GUJ_MATRAS,
  halant: '્',
  nukta: '઼',
  nasals: new Set(['ં', 'ઁ']),
};

const GUR_SPEC: ScriptSpec = {
  vowels: GUR_VOWELS,
  consonants: GUR_CONSONANTS,
  nuktaBase: GUR_NUKTA_BASE,
  matras: GUR_MATRAS,
  halant: '੍',
  nukta: '਼',
  nasals: new Set(['ਂ', 'ੰ']),
};

// --- KOREAN HANGUL (Revised Romanization) ---
const HANGUL_CHO = [
  'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's',
  'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
];
const HANGUL_JUNG = [
  'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa',
  'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
];
const HANGUL_JONG = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'p', 'l', 'l', 'p', 'l',
  'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't',
];

function romanizeHangulWord(word: string): string {
  let out = '';
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const sIndex = code - 0xac00;
      const cho = Math.floor(sIndex / 588);
      const jung = Math.floor((sIndex % 588) / 28);
      const jong = sIndex % 28;
      out += HANGUL_CHO[cho] + HANGUL_JUNG[jung] + HANGUL_JONG[jong];
    } else {
      out += word[i];
    }
  }
  return out;
}

// --- JAPANESE HIRAGANA, KATAKANA & HIGH-FREQUENCY J-POP KANJI (Hepburn) ---
const KANA_DIGRAPHS: Record<string, string> = {
  'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
  'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho', 'しぇ': 'she',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo', 'じぇ': 'je',
  'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho', 'ちぇ': 'che',
  'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
  'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
  'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
  'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
  'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
  'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
  'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo', 'ふゅ': 'fyu',
  'ゔぁ': 'va', 'ゔぃ': 'vi', 'ゔぇ': 've', 'ゔぉ': 'vo', 'ゔゅ': 'vyu',
  'てぃ': 'ti', 'でぃ': 'di', 'てゅ': 'tyu', 'でゅ': 'dyu',
  'とぅ': 'tu', 'どぅ': 'du',
  'つぁ': 'tsa', 'つぃ': 'tsi', 'つぇ': 'tse', 'つぉ': 'tso',
  'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
  'くぁ': 'kwa', 'くぃ': 'kwi', 'くぇ': 'kwe', 'くぉ': 'kwo',
};

const KANA_SINGLE: Record<string, string> = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'ゐ': 'wi', 'ゑ': 'we', 'を': 'o', 'ん': 'n',
  'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
  'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゎ': 'wa',
  'ゔ': 'vu', 'ヶ': 'ka', 'ヵ': 'ka',
};

// ~430+ high-frequency J-Pop / anime / lyric Kanji compounds & single Kanji readings (longest-match first)
const JP_KANJI_DICT: Record<string, string> = {
  // Common multi-char J-Pop / lyric compounds & phrases
  'ありがとう': 'arigatou',
  '世界一': 'sekaiichi', '大丈夫': 'daijoubu', '一生懸命': 'isshoukenmei',
  '思い出': 'omoide', '夜明け': 'yoake', '夕焼け': 'yuuyake', '朝焼け': 'asayake',
  '星空': 'hoshizora', '青空': 'aozora', '夜空': 'yozora', '雨粒': 'amatsubu',
  '新宿': 'shinjuku', '渋谷': 'shibuya', '東京': 'toukyou', '終電': 'shuuden',
  '駆け抜け': 'kakenuke', '鳴り響く': 'narihibiku', '鳴り響': 'narihibi',
  '見上げ': 'miage', '見つけ': 'mitsuke', '見つめ': 'mitsume', '振り返': 'furikae',
  '走り続け': 'hashiritsuzuke', '止められない': 'tomerarenai', '止まらない': 'tomaranai',
  '愛してる': 'aishiteru', '愛している': 'aishiteiru', '大好き': 'daisuki',
  '大切': 'taisetsu', '笑顔': 'egao', '時間': 'jikan', '世界': 'sekai',
  '未来': 'mirai', '過去': 'kako', '現在': 'genzai', '記憶': 'kioku',
  '太陽': 'taiyou', '明日': 'ashita', '今日': 'kyou', '昨日': 'kinou',
  '今夜': 'konya', '今朝': 'kesa', '毎日': 'mainichi', '毎年': 'maitoshi',
  '永遠': 'eien', '奇跡': 'kiseki', '運命': 'unmei', '約束': 'yakusoku',
  '秘密': 'himitsu', '勇気': 'yuuki', '希望': 'kibou', '絶望': 'zetsubou',
  '真実': 'shinjitsu', '言葉': 'kotoba', '景色': 'keshiki', '風景': 'fuukei',
  '季節': 'kisetsu', '青春': 'seishun', '瞬間': 'shunkan', '孤独': 'kodoku',
  '幻想': 'gensou', '魔法': 'mahou', '天使': 'tenshi', '悪魔': 'akuma',
  '鼓動': 'kodou', '名前': 'namae', '理由': 'riyuu', '意味': 'imi',
  '気持ち': 'kimochi', '気分': 'kibun', '元気': 'genki', '本気': 'honki',
  '本当': 'hontou', '綺麗': 'kirei', '素敵': 'suteki', '不思議': 'fushigi',
  '一緒': 'issho', '一人': 'hitori', '二人': 'futari', '誰か': 'dareka',
  '誰も': 'daremo', '何か': 'nanika', '何も': 'nanimo', '何処': 'doko',
  '何度': 'nando', '何回': 'nankai', '全部': 'zenbu', '全て': 'subete',
  '最初': 'saisho', '最後': 'saigo', '一番': 'ichiban', '特別': 'tokubetsu',
  '普通': 'futsuu', '簡単': 'kantan', '自由': 'jiyuu', '平和': 'heiwa',
  '幸福': 'koufuku', '幸せ': 'shiawase', '悲しみ': 'kanashimi', '喜び': 'yorokobi',
  '痛み': 'itami', '温もり': 'nukumori', '優しさ': 'yasashisa', '強さ': 'tsuyosa',
  '弱さ': 'yowasa', '寂しさ': 'sabishisa', '切なさ': 'setsunasa', '恋心': 'koigokoro',
  '初恋': 'hatsukoi', '失恋': 'shitsuren', '片思い': 'kataomoi', '恋人': 'koibito',
  '友達': 'tomodachi', '仲間': 'nakama', '家族': 'kazoku', '人間': 'ningen',
  '人生': 'jinsei', '運命的': 'unmeiteki', '物語': 'monogatari', '歴史': 'rekishi',
  '現実': 'genjitsu', '理想': 'risou', '夢中': 'muchuu', '悪夢': 'akumu',
  '宇宙': 'uchuu', '地球': 'chikyuu', '銀河': 'ginga', '流星': 'ryuusei',
  '満月': 'mangetsu', '三日月': 'mikazuki', '月光': 'gekkou', '朝日': 'asahi',
  '夕日': 'yuuhi', '木漏れ日': 'komorebi', '花火': 'hanabi', '花びら': 'hanabira',
  '桜並木': 'sakuranamiki', '雪化粧': 'yukigeshou', '粉雪': 'konayuki', '雨音': 'amaoto',
  '通り雨': 'tooriame', '小雨': 'kosame', '大雨': 'ooame', '嵐': 'arashi',
  '雷': 'kaminari', '稲妻': 'inazuma', '天気': 'tenki', '気温': 'kion',
  '海岸': 'kaigan', '砂浜': 'sunahama', '水平線': 'suiheisen', '地平線': 'chiheisen',
  '交差点': 'kousaten', '信号': 'shingou', '駅前': 'ekimae', '電車': 'densha',
  '列車': 'ressha', '飛行機': 'hikouki', '自転車': 'jitensha', '階段': 'kaidan',
  '屋上': 'okujou', '教室': 'kyoushitsu', '学校': 'gakkou', '制服': 'seifuku',
  '放課後': 'houkago', '夏休み': 'natsuyasumi', '誕生日': 'tanjoubi', '記念日': 'kinenbi',
  '手紙': 'tegami', '写真': 'shashin', '映画': 'eiga', '音楽': 'ongaku',
  '歌声': 'utagoe', 'メロディ': 'merodi', '旋律': 'senritsu', '詩': 'uta',
  '宝石': 'houseki', '硝子': 'garasu', '鏡': 'kagami', '時計': 'tokei',
  '秒針': 'byoushin', '指輪': 'yubiwa', '傘': 'kasa', '靴': 'kutsu',
  '部屋': 'heya', '窓辺': 'madobe', '屋根': 'yane', '街角': 'machikado',
  '都会': 'tokai', '田舎': 'inaka', '故郷': 'furusato', '場所': 'basho',
  '居場所': 'ibasho', '行き先': 'ikisaki', '出口': 'deguchi', '入口': 'iriguchi',
  '始まり': 'hajimari', '終わり': 'owari', '続き': 'tsuzuki', '答え': 'kotae',
  '問い': 'toi', '願い': 'negai', '祈り': 'inori', '誓い': 'chikai',
  '迷い': 'mayoi', '焦り': 'aseri', '怒り': 'ikari', '誇り': 'hokori',
  '輝き': 'kagayaki', '瞬き': 'mabataki', '囁き': 'sasayaki', '叫び': 'sakebi',
  '響き': 'hibiki', '震え': 'furue', '揺れ': 'yure', '流れ': 'nagare',
  '別れ': 'wakare', '出会い': 'deai', '再会': 'saikai', '約束事': 'yakusokugoto',
  '背中': 'senaka', '両手': 'ryoute', '右手': 'migite', '左手': 'hidarite',
  '指先': 'yubisaki', '手のひら': 'tenohira', '足音': 'ashioto', '足跡': 'ashiato',
  '視線': 'shisen', '横顔': 'yokogao', '寝顔': 'negao', '泣き顔': 'nakigao',
  '呼吸': 'kokyuu', 'ため息': 'tameiki', '吐息': 'toiki', '体温': 'taion',
  '血液': 'ketsueki', '心臓': 'shinzou', '傷跡': 'kizuato', '傷口': 'kizuguchi',
  '後悔': 'koukai', '不安': 'fuan', '安心': 'anshin', '感動': 'kandou',
  '感謝': 'kansha', '尊敬': 'sonkei', '信頼': 'shinrai', '裏切り': 'uragiri',
  '勝利': 'shouri', '敗北': 'haiboku', '挑戦': 'chousen', '限界': 'genkai',
  '無限': 'mugen', '永遠に': 'eien ni', '静かに': 'shizuka ni', '静かな': 'shizuka na',
  '遠く': 'tooku', '近く': 'chikaku', '深く': 'fukaku', '高く': 'takaku',
  '強く': 'tsuyoku', '優しく': 'yasashiku', '甘く': 'amaku', '熱く': 'atsuku',
  '冷たく': 'tsumetaku', '暗く': 'kuraku', '明るく': 'akaruku', '白く': 'shiroku',
  '赤く': 'akaku', '青く': 'aoku', '黒く': 'kuroku', '青い': 'aoi',
  '赤い': 'akai', '白い': 'shiroi', '黒い': 'kuroi', '暗い': 'kurai',
  '明るい': 'akarui', '新しい': 'atarashii', '古い': 'furui', '長い': 'nagai',
  '短い': 'mijikai', '大きい': 'ookii', '小さい': 'chiisai', '多い': 'ooi',
  '少ない': 'sukunai', '早い': 'hayai', '速い': 'hayai', '遅い': 'osoi',
  '痛い': 'itai', '辛い': 'tsurai', '苦しい': 'kurushii', '悲しい': 'kanashii',
  '寂しい': 'sabishii', '嬉しい': 'ureshii', '楽しい': 'tanoshii', '美しい': 'utsukushii',
  '優しい': 'yasashii', '愛しい': 'itoshii', '恋しい': 'koishii', '眩しい': 'mabushii',
  '懐かしい': 'natsukashii', '怖い': 'kowai', '弱い': 'yowai', '強い': 'tsuyoi',
  '重い': 'omoi', '軽い': 'karui', '温かい': 'atatakai', '暖かい': 'atatakai',
  '冷たい': 'tsumetai', '熱い': 'atsui', '甘い': 'amai', '苦い': 'nigai',
  '光る': 'hikaru', '輝く': 'kagayaku', '消える': 'kieru', '消えない': 'kienai',
  '見える': 'mieru', '見えない': 'mienai', '聞こえる': 'kikoeru', '届く': 'todoku',
  '届かない': 'todokanai', '忘れない': 'wasurenai', '忘れる': 'wasureru', '覚えている': 'oboeteiru',
  '信じる': 'shinjiru', '信じて': 'shinjite', '守る': 'mamoru', '守って': 'mamotte',
  '探す': 'sagasu', '探して': 'sagashite', '見つけた': 'mitsuketa', '見つける': 'mitsukeru',
  '走る': 'hashiru', '走って': 'hashitte', '歩く': 'aruku', '歩いて': 'aruite',
  '飛ぶ': 'tobu', '飛んで': 'tonde', '泣く': 'naku', '泣いて': 'naite',
  '笑う': 'warau', '笑って': 'waratte', '歌う': 'utau', '歌って': 'utatte',
  '叫ぶ': 'sakebu', '叫んで': 'sakende', '呼ぶ': 'yobu', '呼んだ': 'yonda',
  '待つ': 'matsu', '待って': 'matte', '会う': 'au', '会いたい': 'aitai',
  '触れる': 'fureru', '触れて': 'furete', '抱きしめ': 'dakishime', '離さない': 'hanasanai',
  '離れない': 'hanarenai', '戻る': 'modoru', '変わる': 'kawaru', '変わらない': 'kawaranai',
  '始まる': 'hajimaru', '終わる': 'owaru', '終わらない': 'owaranai', '続く': 'tsuzuku',
  '止まる': 'tomaru', '動く': 'ugoku', '開く': 'hiraku', '閉じる': 'tojiru',
  '落ちる': 'ochiru', '降る': 'furu', '吹く': 'fuku', '咲く': 'saku',
  '散る': 'chiru', '揺れる': 'yureru', '流れる': 'nagareru', '照らす': 'terasu',
  '包む': 'tsutsumu', '繋ぐ': 'tsunagu', '繋いで': 'tsunaide', '越える': 'koeru',
  '超える': 'koeru', '叩く': 'tataku', '思う': 'omou', '想う': 'omou',
  '知る': 'shiru', '知らない': 'shiranai', '分かる': 'wakaru', '分からない': 'wakaranai',
  '生きる': 'ikiru', '生きて': 'ikite', '死ぬ': 'shinu', '眠る': 'nemuru',
  '目覚める': 'mezameru', '起きる': 'okiru', '行く': 'iku', '来る': 'kuru',
  '帰る': 'kaeru', '出る': 'deru', '入る': 'hairu', '立つ': 'tatsu',
  '座る': 'suwaru', '見る': 'miru', '見た': 'mita', '見て': 'mite',
  '聞く': 'kiku', '聴く': 'kiku', '話す': 'hanasu', '言う': 'iu',
  '書く': 'kaku', '描く': 'egaku', '読む': 'yomu', '作る': 'tsukuru',
  '持つ': 'motsu', '取る': 'toru', '渡す': 'watasu', '送る': 'okuru',
  '選ぶ': 'erabu', '決める': 'kimeru', '願う': 'negau', '祈る': 'inoru',
  '誓う': 'chikau', '許す': 'yurusu', '愛す': 'aisu', '恋する': 'koisuru',

  // High-frequency single Kanji (lyric kun'yomi / natural singing readings)
  '愛': 'ai', '恋': 'koi', '夢': 'yume', '心': 'kokoro', '夜': 'yoru',
  '空': 'sora', '星': 'hoshi', '光': 'hikari', '涙': 'namida', '君': 'kimi',
  '僕': 'boku', '私': 'watashi', '俺': 'ore', '彼': 'kare', '彼女': 'kanojo',
  '人': 'hito', '子': 'ko', '男': 'otoko', '女': 'onna', '声': 'koe',
  '風': 'kaze', '雨': 'ame', '花': 'hana', '海': 'umi', '月': 'tsuki',
  '日': 'hi', '陽': 'hi', '火': 'hi', '炎': 'honoo', '水': 'mizu',
  '雪': 'yuki', '氷': 'koori', '雲': 'kumo', '霧': 'kiri', '虹': 'niji',
  '波': 'nami', '森': 'mori', '林': 'hayashi', '木': 'ki', '葉': 'ha',
  '草': 'kusa', '桜': 'sakura', '薔薇': 'bara', '山': 'yama', '川': 'kawa',
  '谷': 'tani', '島': 'shima', '石': 'ishi', '砂': 'suna', '土': 'tsuchi',
  '春': 'haru', '夏': 'natsu', '秋': 'aki', '冬': 'fuyu', '朝': 'asa',
  '昼': 'hiru', '夕': 'yuu', '晩': 'ban', '宵': 'yoi', '今': 'ima',
  '昔': 'mukashi', '時': 'toki', '年': 'toshi', '秒': 'byou', '分': 'fun',
  '街': 'machi', '町': 'machi', '道': 'michi', '路': 'michi', '橋': 'hashi',
  '駅': 'eki', '家': 'ie', '窓': 'mado', '扉': 'tobira', '鍵': 'kagi',
  '壁': 'kabe', '床': 'yuka', '庭': 'niwa', '城': 'shiro', '塔': 'tou',
  '船': 'fune', '車': 'kuruma', '鳥': 'tori', '蝶': 'chou', '翼': 'tsubasa',
  '羽': 'hane', '影': 'kage', '闇': 'yami', '色': 'iro', '音': 'oto',
  '歌': 'uta', '曲': 'kyoku', '鈴': 'suzu', '鐘': 'kane', '糸': 'ito',
  '絵': 'e', '字': 'ji', '文': 'bun', '本': 'hon', '紙': 'kami',
  '手': 'te', '足': 'ashi', '目': 'me', '瞳': 'hitomi', '耳': 'mimi',
  '口': 'kuchi', '唇': 'kuchibiru', '鼻': 'hana', '顔': 'kao', '頬': 'hoho',
  '髪': 'kami', '首': 'kubi', '肩': 'kata', '腕': 'ude', '指': 'yubi',
  '爪': 'tsume', '胸': 'mune', '腹': 'hara', '背': 'se', '腰': 'koshi',
  '体': 'karada', '身': 'mi', '血': 'chi', '骨': 'hone', '肌': 'hada',
  '息': 'iki', '汗': 'ase', '命': 'inochi', '魂': 'tamashii', '神': 'kami',
  '鬼': 'oni', '龍': 'ryuu', '剣': 'ken', '刃': 'yaiba', '盾': 'tate',
  '傷': 'kizu', '罪': 'tsumi', '罰': 'batsu', '嘘': 'uso', '謎': 'nazo',
  '罠': 'wana', '毒': 'doku', '薬': 'kusuri', '酒': 'sake', '茶': 'cha',
  '銀': 'gin', '金': 'kin', '鉄': 'tetsu', '紅': 'kurenai', '蒼': 'ao',
  '碧': 'ao', '藍': 'ai', '紫': 'murasaki', '緑': 'midori', '黄': 'ki',
  '白': 'shiro', '黒': 'kuro', '赤': 'aka', '青': 'ao', '灰': 'hai',
  '一': 'ichi', '二': 'ni', '三': 'san', '四': 'yon', '五': 'go',
  '六': 'roku', '七': 'nana', '八': 'hachi', '九': 'kyuu', '十': 'juu',
  '百': 'hyaku', '千': 'sen', '万': 'man', '億': 'oku', '零': 'zero',
  '何': 'nani', '誰': 'dare', '皆': 'mina', '全': 'zen', '半': 'han',
  '上': 'ue', '下': 'shita', '前': 'mae', '後': 'ato', '中': 'naka',
  '外': 'soto', '右': 'migi', '左': 'hidari', '東': 'higashi', '西': 'nishi',
  '南': 'minami', '北': 'kita', '奥': 'oku', '端': 'hashi', '側': 'soba',
  '隣': 'tonari', '間': 'aida', '向': 'mukou', '先': 'saki', '末': 'sue',
  '元': 'moto', '基': 'moto', '源': 'minamoto', '果': 'hate', '際': 'kiwa',
  '力': 'chikara', '気': 'ki', '念': 'nen', '想': 'omoi', '思': 'omoi',
  '情': 'jou', '感': 'kan', '願': 'negai', '望': 'nozomi', '祈': 'inori',
  '誓': 'chikai', '信': 'shin', '誠': 'makoto', '真': 'shin', '正': 'tadashi',
  '善': 'zen', '悪': 'aku', '美': 'bi', '醜': 'minikui', '幸': 'sachi',
  '福': 'fuku', '運': 'un', '縁': 'en', '絆': 'kizuna', '輪': 'wa',
  '環': 'wa', '線': 'sen', '点': 'ten', '円': 'en', '形': 'katachi',
  '姿': 'sugata', '印': 'shirushi', '跡': 'ato', '証': 'akashi', '宝': 'takara',
  '王': 'ou', '姫': 'hime', '主': 'nushi', '友': 'tomo', '敵': 'teki',
  '旅': 'tabi', '戦': 'tatakai', '勝': 'kachi', '負': 'make', '敗': 'yabure',
  '逃': 'nige', '追': 'oi', '越': 'koe', '超': 'koe', '貫': 'tsuranu',
  '駆': 'kake', '走': 'hashi', '歩': 'aru', '跳': 'hane', '踊': 'odo',
  '舞': 'mai', '揺': 'yure', '震': 'furue', '響': 'hibi', '鳴': 'na',
  '咲': 'sa', '散': 'chi', '枯': 'ka', '燃': 'moe', '溶': 'toke',
  '凍': 'koori', '濡': 'nure', '乾': 'kawa', '満': 'michi', '欠': 'kake',
  '増': 'fue', '減': 'he', '消': 'kie', '残': 'noko', '続': 'tsuzu',
  '止': 'tome', '動': 'ugo', '開': 'hira', '閉': 'toji', '隠': 'kaku',
  '見': 'mi', '聞': 'ki', '聴': 'ki', '言': 'i', '語': 'kata',
  '話': 'hana', '呼': 'yo', '叫': 'sake', '泣': 'na', '笑': 'wara',
  '微笑': 'hohoemi', '怒': 'oko', '喜': 'yoroko', '悲': 'kana', '寂': 'sabi',
  '恋し': 'koishi', '愛し': 'aishi', '好': 'suki', '嫌': 'kirai', '憎': 'niku',
  '恐': 'oso', '怖': 'kowa', '迷': 'mayo', '悩': 'naya', '苦': 'kuru',
  '痛': 'ita', '癒': 'iya', '救': 'suku', '助': 'tasu', '守': 'mamo',
  '抱': 'da', '触': 'fure', '掴': 'tsuka', '離': 'hana', '放': 'hana',
  '捨': 'sute', '拾': 'hiro', '失': 'ushina', '得': 'e', '奪': 'uba',
  '与': 'atae', '届': 'todo', '送': 'oku', '迎': 'muka', '待': 'ma',
  '会': 'a', '逢': 'a', '別': 'waka', '戻': 'modo', '帰': 'kae',
  '去': 'sa', '過': 'su', '来': 'ki', '行': 'i', '出': 'de',
  '入': 'hai', '立': 'ta', '座': 'suwa', '寝': 'ne', '眠': 'nemu',
  '覚': 'saka', '起': 'o', '生': 'i', '死': 'shi', '終': 'owa',
  '始': 'haji', '変': 'kawa', '化': 'ka', '成': 'na', '作': 'tsuku',
  '創': 'tsuku', '壊': 'kowa', '破': 'yabu', '切': 'ki', '裂': 'sa',
  '結': 'musu', '繋': 'tsuna', '解': 'to', '編': 'a', '織': 'o',
  '染': 'some', '塗': 'nu', '描': 'ega', '書': 'ka', '読': 'yo',
  '知': 'shi', '忘': 'wasu', '記': 'ki', '憶': 'oku', '数': 'kazo',
  '計': 'haka', '測': 'haka', '探': 'saga', '求': 'moto', '選': 'era',
  '決': 'ki', '試': 'tame', '挑': 'ido', '飛': 'to', '翔': 'kake',
  '落': 'o', '降': 'fu', '昇': 'nobo', '沈': 'shizu', '浮': 'u',
  '泳': 'oyo', '渡': 'wata', '吹': 'fu', '照': 'tera', '輝': 'kagaya',
  '包': 'tsutsu', '飾': 'kaza', '隠す': 'kakusu', '見せる': 'miseru', '叩': 'tata',
  '静': 'shizu', '遠': 'too', '近': 'chika', '高': 'taka', '低': 'hiku',
  '深': 'fuka', '浅': 'asa', '広': 'hiro', '狭': 'sema', '長': 'naga',
  '短': 'miji', '大': 'oo', '小': 'chii', '強': 'tsuyo', '弱': 'yowa',
  '速': 'haya', '早': 'haya', '遅': 'oso', '新': 'ata', '古': 'furu',
  '若': 'waka', '幼': 'osana', '甘': 'ama', '熱': 'atsu', '冷': 'tsume',
  '温': 'atata', '暖': 'atata', '暗': 'kura', '明': 'aka', '淡': 'awa',
  '濃': 'ko', '澄': 'su', '濁': 'nigo', '鋭': 'suru', '鈍': 'nibu',
  '重': 'omo', '軽': 'karu', '硬': 'kata', '柔': 'yawa', '優': 'yasa',
  '激': 'hage', '穏': 'oda', '清': 'kiyo', '純': 'jun', '儚': 'hakana',
  '切な': 'setsuna', '眩': 'mabu', '懐': 'natsu', '嬉': 'ure', '楽': 'tano',
};

const JP_KANJI_MAX_LEN = 5;

function toHiragana(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x30a1 && code <= 0x30f6) {
    return String.fromCharCode(code - 0x60);
  }
  return ch;
}

function isKanaChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x3040 && code <= 0x30ff) || ch === 'ー';
}

function romanizeKanaSegment(segment: string): string {
  const hira = Array.from(segment).map(toHiragana);
  let out = '';
  let geminate = false;
  for (let i = 0; i < hira.length; i++) {
    const ch = hira[i];
    if (ch === 'っ') {
      geminate = true;
      continue;
    }
    if (ch === 'ー') {
      const last = out[out.length - 1];
      if (last && /[aeiou]/.test(last)) out += last;
      continue;
    }
    const pair = i + 1 < hira.length ? ch + hira[i + 1] : '';
    let mapped = pair ? KANA_DIGRAPHS[pair] : undefined;
    if (mapped) {
      i++;
    } else {
      mapped = KANA_SINGLE[ch];
    }
    if (mapped) {
      if (geminate) {
        out += mapped.startsWith('ch') ? 't' + mapped : mapped[0] + mapped;
        geminate = false;
      } else {
        out += mapped;
      }
    } else {
      geminate = false;
      out += segment[i] || ch;
    }
  }
  return out;
}

function romanizeJapaneseLine(text: string): string {
  const chars = Array.from(text);
  const tokens: string[] = [];
  let kanaBuf = '';

  const flushKana = () => {
    if (!kanaBuf) return;
    tokens.push(romanizeKanaSegment(kanaBuf));
    kanaBuf = '';
  };

  let i = 0;
  while (i < chars.length) {
    // Greedy longest-match lookup for Kanji compounds & inflected forms (length 5 down to 1)
    let matchedWord: string | null = null;
    let matchedLen = 0;
    if (CJK_KANJI_REGEX.test(chars[i])) {
      const maxLen = Math.min(JP_KANJI_MAX_LEN, chars.length - i);
      for (let len = maxLen; len >= 1; len--) {
        const cand = chars.slice(i, i + len).join('');
        if (JP_KANJI_DICT[cand]) {
          matchedWord = JP_KANJI_DICT[cand];
          matchedLen = len;
          break;
        }
      }
    }

    if (matchedWord) {
      flushKana();
      // Add readable spacing around multi-word Kanji chunks while keeping okurigana attached naturally
      if (tokens.length > 0 && !/\s$/.test(tokens[tokens.length - 1])) {
        tokens.push(' ');
      }
      tokens.push(matchedWord);
      i += matchedLen;
      // If next char is another Kanji (not kana okurigana), separate cleanly
      if (i < chars.length && CJK_KANJI_REGEX.test(chars[i])) {
        tokens.push(' ');
      }
      continue;
    }

    const ch = chars[i];
    if (isKanaChar(ch)) {
      kanaBuf += ch;
      i++;
      continue;
    }

    flushKana();
    if (ch === '　') {
      tokens.push(' ');
    } else if (ch === '、') {
      tokens.push(', ');
    } else if (ch === '。') {
      tokens.push('. ');
    } else {
      tokens.push(ch);
    }
    i++;
  }
  flushKana();

  return tokens
    .join('')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// --- CYRILLIC / GREEK / ARABIC BASIC PHONETIC MAP ---
const EXTRA_CHAR_MAP: Record<string, string> = {
  // Cyrillic
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh',
  'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o',
  'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts',
  'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
  // Greek
  'α': 'a', 'ά': 'a', 'β': 'v', 'γ': 'g', 'δ': 'd', 'ε': 'e', 'έ': 'e', 'ζ': 'z', 'η': 'i', 'ή': 'i',
  'θ': 'th', 'ι': 'i', 'ί': 'i', 'ϊ': 'i', 'κ': 'k', 'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x',
  'ο': 'o', 'ό': 'o', 'π': 'p', 'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't', 'υ': 'y', 'ύ': 'y', 'ϋ': 'y',
  'φ': 'f', 'χ': 'ch', 'ψ': 'ps', 'ω': 'o', 'ώ': 'o',
  // Arabic
  'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'aa', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j',
  'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh',
  'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
  'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a',
};

function romanizeExtraScripts(text: string): string {
  if (!EXTRA_OFFLINE_SCRIPT_REGEX.test(text)) return text;
  let out = '';
  for (const ch of text) {
    const lower = ch.toLowerCase();
    const mapped = EXTRA_CHAR_MAP[lower];
    if (mapped !== undefined) {
      out += ch !== lower && mapped.length > 0 ? mapped[0].toUpperCase() + mapped.slice(1) : mapped;
    } else {
      out += ch;
    }
  }
  return out;
}

function getSpecForChar(ch: string): ScriptSpec | null {
  const code = ch.charCodeAt(0);
  if (code >= 0x0900 && code <= 0x097f) return DEVA_SPEC;
  if (code >= 0x0a80 && code <= 0x0aff) return GUJ_SPEC;
  if (code >= 0x0a00 && code <= 0x0a7f) return GUR_SPEC;
  return null;
}

function isIndicChar(ch: string): boolean {
  return ch.length > 0 && INDIC_SCRIPT_REGEX.test(ch);
}

function transliterateIndicWord(word: string): string {
  const chars = Array.from(word);
  let out = '';
  let doubleNext = false;
  let emittedUnits = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const spec = getSpecForChar(ch);
    if (!spec) {
      if (ch === '।' || ch === '॥') {
        out += '.';
      } else {
        out += ch;
      }
      continue;
    }

    if (ch === ADDAK) {
      doubleNext = true;
      continue;
    }

    if (spec.vowels[ch]) {
      out += spec.vowels[ch];
      emittedUnits++;
      doubleNext = false;
      continue;
    }

    if (spec.consonants[ch]) {
      let cons = spec.consonants[ch];
      let nextIdx = i + 1;

      if (nextIdx < chars.length && chars[nextIdx] === spec.nukta) {
        if (spec.nuktaBase && spec.nuktaBase[ch]) {
          cons = spec.nuktaBase[ch];
        }
        nextIdx++;
      }

      if (doubleNext) {
        cons = cons[0] + cons;
        doubleNext = false;
      }

      const peek = nextIdx < chars.length ? chars[nextIdx] : '';

      if (peek === spec.halant) {
        out += cons;
        i = nextIdx;
        emittedUnits++;
        continue;
      }

      if (peek && spec.matras[peek]) {
        out += cons + spec.matras[peek];
        i = nextIdx;
        emittedUnits++;
        continue;
      }

      const remainingIndic = chars.slice(nextIdx).filter((c) => isIndicChar(c) && !NASALS.has(c) && !VISARGAS.has(c));
      const isFinalConsonant = remainingIndic.length === 0;
      const followedByNasalOnly = nextIdx < chars.length && NASALS.has(chars[nextIdx]) && remainingIndic.length === 0;

      if (isFinalConsonant && emittedUnits > 0 && !followedByNasalOnly) {
        out += cons;
      } else {
        out += cons + 'a';
      }

      i = nextIdx - 1;
      emittedUnits++;
      continue;
    }

    if (spec.matras[ch]) {
      out += spec.matras[ch];
      continue;
    }

    if (spec.nasals.has(ch)) {
      const next = i + 1 < chars.length ? chars[i + 1] : '';
      const nextCons = next ? spec.consonants[next] || '' : '';
      out += /^(p|b|m|f)/.test(nextCons) ? 'm' : 'n';
      continue;
    }

    if (VISARGAS.has(ch)) {
      out += 'h';
      continue;
    }

    if (HALANTS.has(ch) || NUKTAS.has(ch)) {
      continue;
    }

    const code = ch.charCodeAt(0);
    if (code >= 0x0966 && code <= 0x096f) {
      out += String(code - 0x0966);
    } else if (code >= 0x0ae6 && code <= 0x0aef) {
      out += String(code - 0x0ae6);
    } else if (code >= 0x0a66 && code <= 0x0a6f) {
      out += String(code - 0x0a66);
    } else if (ch === '।') {
      out += '.';
    } else if (ch === '॥') {
      out += '..';
    } else {
      out += ch;
    }
  }

  return out;
}

export const CJK_OFFLINE_ROMANIZE_CAPTION =
  'Offline phonetic preview • Pro AI Romanize coming soon for full Kanji accuracy';

export function hasIndicScript(lines: string[]): boolean {
  return lines.some((l) => INDIC_SCRIPT_REGEX.test(l || ''));
}

export function hasUncoveredCjkKanji(lines: string[]): boolean {
  return lines.some((l) => CJK_KANJI_REGEX.test(l || ''));
}

export function hasCjkOrJapaneseScript(lines: string[]): boolean {
  return lines.some((l) => KANA_REGEX.test(l || '') || CJK_KANJI_REGEX.test(l || ''));
}

export function romanizeIndicLine(line: string): string {
  if (!line || !INDIC_SCRIPT_REGEX.test(line)) return line;
  return line
    .split(/(\s+)/)
    .map((part) => (INDIC_SCRIPT_REGEX.test(part) ? transliterateIndicWord(part) : part))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function romanizeIndicLyrics(lines: string[]): string[] {
  return lines.map((line) => romanizeIndicLine(line));
}

/**
 * Universal 100% offline phonetic Romanizer (Indic + Korean Hangul + Japanese Kana/Kanji + Cyrillic/Greek/Arabic).
 * Runs instantaneously with zero network calls and zero credit popups.
 */
export function romanizeOfflineLine(line: string): string {
  if (!line) return '';
  let out = line;
  if (INDIC_SCRIPT_REGEX.test(out)) {
    out = romanizeIndicLine(out);
  }
  if (HANGUL_REGEX.test(out)) {
    out = out
      .split(/(\s+)/)
      .map((part) => (HANGUL_REGEX.test(part) ? romanizeHangulWord(part) : part))
      .join('');
  }
  if (KANA_REGEX.test(out) || CJK_KANJI_REGEX.test(out)) {
    out = romanizeJapaneseLine(out);
  }
  if (EXTRA_OFFLINE_SCRIPT_REGEX.test(out)) {
    out = romanizeExtraScripts(out);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function romanizeOfflineLyrics(lines: string[]): string[] {
  return lines.map((line) => romanizeOfflineLine(line));
}
