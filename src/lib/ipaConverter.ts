export interface IpaToken {
  word: string;
  ipa: string;
  isPunctuation: boolean;
}

export interface IpaResult {
  fullIpa: string;
  tokens: IpaToken[];
  dialectLabel: string;
  note: string;
}

type ToneId = 'ngang' | 'huyen' | 'sac' | 'hoi' | 'nga' | 'nang';

const VIETNAMESE_TONE_MARKS_NORTH: Record<ToneId, string> = {
  ngang: '˧˧',
  huyen: '˨˩',
  sac: '˧˥',
  hoi: '˧˩˧',
  nga: '˧ˀ˥',
  nang: '˧ˀ˨ʔ',
};

const VIETNAMESE_TONE_MARKS_SOUTH: Record<ToneId, string> = {
  ngang: '˧˧',
  huyen: '˨˩',
  sac: '˧˥',
  hoi: '˨˩˦',
  nga: '˨˩˦',
  nang: '˨˩˨',
};

const COMBINING_TONES: Record<string, ToneId> = {
  '\u0300': 'huyen',
  '\u0301': 'sac',
  '\u0309': 'hoi',
  '\u0303': 'nga',
  '\u0323': 'nang',
};

function stripTone(syllable: string): { base: string; tone: ToneId } {
  const nfd = syllable.normalize('NFD');
  let tone: ToneId = 'ngang';
  let out = '';
  for (const ch of nfd) {
    if (COMBINING_TONES[ch]) tone = COMBINING_TONES[ch];
    else out += ch;
  }
  return { base: out.normalize('NFC'), tone };
}

const VI_ONSETS_NORTH: Array<[string, string]> = [
  ['ngh', 'ŋ'], ['ng', 'ŋ'], ['nh', 'ɲ'], ['ch', 'tɕ'], ['tr', 'tɕ'],
  ['th', 'tʰ'], ['ph', 'f'], ['kh', 'x'], ['gh', 'ɣ'], ['gi', 'z'],
  ['qu', 'kw'], ['đ', 'ɗ'], ['d', 'z'], ['r', 'z'], ['s', 's'],
  ['x', 's'], ['c', 'k'], ['k', 'k'], ['g', 'ɣ'], ['b', 'ɓ'],
  ['t', 't'], ['m', 'm'], ['n', 'n'], ['l', 'l'], ['h', 'h'],
  ['v', 'v'], ['p', 'p'],
];

const VI_ONSETS_SOUTH: Array<[string, string]> = [
  ['ngh', 'ŋ'], ['ng', 'ŋ'], ['nh', 'ɲ'], ['ch', 'c'], ['tr', 'ʈ'],
  ['th', 'tʰ'], ['ph', 'f'], ['kh', 'x'], ['gh', 'ɣ'], ['gi', 'j'],
  ['qu', 'kw'], ['đ', 'ɗ'], ['d', 'j'], ['r', 'ʐ'], ['s', 'ʂ'],
  ['x', 's'], ['c', 'k'], ['k', 'k'], ['g', 'ɣ'], ['b', 'ɓ'],
  ['t', 't'], ['m', 'm'], ['n', 'n'], ['l', 'l'], ['h', 'h'],
  ['v', 'j'], ['p', 'p'],
];

const VI_CODAS_NORTH: Array<[string, string]> = [
  ['ch', 'k̟̚'], ['nh', 'ɲ'], ['ng', 'ŋ'], ['m', 'm'], ['n', 'n'],
  ['p', 'p̚'], ['t', 't̚'], ['c', 'k̚'],
];

const VI_CODAS_SOUTH: Array<[string, string]> = [
  ['ch', 't̚'], ['nh', 'n'], ['ng', 'ŋ'], ['m', 'm'], ['n', 'n'],
  ['p', 'p̚'], ['t', 't̚'], ['c', 'k̚'],
];

const VI_NUCLEI: Record<string, string> = {
  uôi: 'uəj', ươi: 'ɨəj', ươu: 'ɨəw', iêu: 'iəw', yêu: 'iəw',
  oai: 'waj', oay: 'wăj', oeo: 'wɛw', uây: 'wə̆j', uya: 'wiə',
  uyê: 'wiə', uyu: 'wiw', iê: 'iə', yê: 'iə', ia: 'iə', ya: 'iə',
  uô: 'uə', ua: 'uə', ươ: 'ɨə', ưa: 'ɨə', ai: 'aj', ay: 'ăj',
  ây: 'ə̆j', ao: 'aw', au: 'ăw', âu: 'ə̆w', eo: 'ɛw', êu: 'ew',
  iu: 'iw', ưu: 'ɨw', oi: 'ɔj', ôi: 'oj', ơi: 'əːj', ui: 'uj',
  ưi: 'ɨj', oa: 'waː', oă: 'wă', oe: 'wɛ', uâ: 'wə̆', ue: 'wɛ',
  uê: 'we', uy: 'wi', a: 'aː', ă: 'ă', â: 'ə̆', e: 'ɛ', ê: 'e',
  i: 'i', y: 'i', o: 'ɔ', ô: 'o', ơ: 'əː', u: 'u', ư: 'ɨ',
};

function vietnameseWordToIpa(rawWord: string, isSouth: boolean): string {
  const lower = rawWord.toLowerCase();
  const { base, tone } = stripTone(lower);
  if (!base) return rawWord;

  const onsets = isSouth ? VI_ONSETS_SOUTH : VI_ONSETS_NORTH;
  const codas = isSouth ? VI_CODAS_SOUTH : VI_CODAS_NORTH;
  const toneMap = isSouth ? VIETNAMESE_TONE_MARKS_SOUTH : VIETNAMESE_TONE_MARKS_NORTH;

  let rest = base;
  let onsetIpa = '';
  if (rest === 'gi' || /^gi[mnptc]/.test(rest)) {
    onsetIpa = isSouth ? 'j' : 'z';
    rest = 'i' + rest.slice(2);
  } else if (rest === 'qu') {
    onsetIpa = 'kw';
    rest = 'u';
  } else {
    for (const [grapheme, ipa] of onsets) {
      if (rest.startsWith(grapheme) && rest.length > grapheme.length) {
        onsetIpa = ipa;
        rest = rest.slice(grapheme.length);
        break;
      }
    }
  }

  let codaIpa = '';
  let codaGrapheme = '';
  for (const [grapheme, ipa] of codas) {
    if (rest.endsWith(grapheme) && rest.length > grapheme.length) {
      codaIpa = ipa;
      codaGrapheme = grapheme;
      rest = rest.slice(0, rest.length - grapheme.length);
      break;
    }
  }

  let nucleusIpa = VI_NUCLEI[rest];
  if (!nucleusIpa) {
    let idx = 0;
    let built = '';
    while (idx < rest.length) {
      const three = rest.slice(idx, idx + 3);
      const two = rest.slice(idx, idx + 2);
      const one = rest[idx];
      if (VI_NUCLEI[three]) { built += VI_NUCLEI[three]; idx += 3; }
      else if (VI_NUCLEI[two]) { built += VI_NUCLEI[two]; idx += 2; }
      else if (VI_NUCLEI[one]) { built += VI_NUCLEI[one]; idx += 1; }
      else { built += one; idx += 1; }
    }
    nucleusIpa = built;
  }

  if (!isSouth && (codaGrapheme === 'ng' || codaGrapheme === 'c')) {
    if (rest === 'o') { nucleusIpa = 'ɔ'; codaIpa = codaGrapheme === 'ng' ? 'ŋ͡m' : 'k͡p̚'; }
    else if (rest === 'ô') { nucleusIpa = 'o'; codaIpa = codaGrapheme === 'ng' ? 'ŋ͡m' : 'k͡p̚'; }
    else if (rest === 'u') { nucleusIpa = 'u'; codaIpa = codaGrapheme === 'ng' ? 'ŋ͡m' : 'k͡p̚'; }
  }

  let toneSymbol = toneMap[tone];
  const isChecked = ['p', 't', 'c', 'ch'].includes(codaGrapheme);
  if (isChecked && tone === 'nang') {
    toneSymbol = isSouth ? '˨˩' : '˧ˀ˨ʔ';
  }
  return `${onsetIpa}${nucleusIpa}${codaIpa}${toneSymbol}`;
}

// Japanese Hiragana / Katakana -> IPA
const KANA_MAP: Record<string, string> = {
  あ: 'a', い: 'i', う: 'ɯ', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'kɯ', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'ɕi', す: 'sɯ', せ: 'se', そ: 'so',
  た: 'ta', ち: 'tɕi', つ: 'tsɯ', て: 'te', と: 'to',
  な: 'na', に: 'ɲi', ぬ: 'nɯ', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'çi', ふ: 'ɸɯ', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mɯ', め: 'me', も: 'mo',
  や: 'ja', ゆ: 'jɯ', よ: 'jo',
  ら: 'ɾa', り: 'ɾi', る: 'ɾɯ', れ: 'ɾe', ろ: 'ɾo',
  わ: 'wa', を: 'o', ん: 'ɴ',
  が: 'ɡa', ぎ: 'ɡi', ぐ: 'ɡɯ', げ: 'ɡe', ご: 'ɡo',
  ざ: 'za', じ: 'dʑi', ず: 'zɯ', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'dʑi', づ: 'zɯ', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bɯ', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pɯ', ペ: 'pe', ぺ: 'pe', ぽ: 'po',
  きゃ: 'kʲa', きゅ: 'kʲɯ', きょ: 'kʲo',
  しゃ: 'ɕa', しゅ: 'ɕɯ', しょ: 'ɕo',
  ちゃ: 'tɕa', ちゅ: 'tɕɯ', ちょ: 'tɕo',
  にゃ: 'ɲa', にゅ: 'ɲɯ', にょ: 'ɲo',
  りゃ: 'ɾʲa', りゅ: 'ɾʲɯ', りょ: 'ɾʲo',
  ー: 'ː',
};

function katakanaToHiragana(str: string): string {
  return str.replace(/[\u30A1-\u30F6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

function japaneseWordToIpa(rawWord: string): string {
  const hira = katakanaToHiragana(rawWord);
  if (/[\u3040-\u309Fー]/.test(hira)) {
    let out = '';
    for (let i = 0; i < hira.length; i++) {
      const two = hira.slice(i, i + 2);
      if (KANA_MAP[two]) {
        out += KANA_MAP[two];
        i += 1;
      } else if (KANA_MAP[hira[i]]) {
        out += KANA_MAP[hira[i]];
      } else {
        out += hira[i];
      }
    }
    return out;
  }
  // Romaji fallback
  return rawWord
    .toLowerCase()
    .replace(/shi/g, 'ɕi')
    .replace(/chi/g, 'tɕi')
    .replace(/tsu/g, 'tsɯ')
    .replace(/fu/g, 'ɸɯ')
    .replace(/r/g, 'ɾ')
    .replace(/u/g, 'ɯ')
    .replace(/y/g, 'j');
}

// Korean Hangul Jamo algorithmic decomposition -> IPA
const KO_CHO = ['k', 'k͈', 'n', 't', 't͈', 'ɾ', 'm', 'p', 'p͈', 's', 's͈', '', 'tɕ', 't͈ɕ', 'tɕʰ', 'kʰ', 'tʰ', 'pʰ', 'h'];
const KO_JUNG = ['a', 'ɛ', 'ja', 'jɛ', 'ʌ', 'e', 'jʌ', 'je', 'o', 'wa', 'wɛ', 'we', 'jo', 'u', 'wʌ', 'we', 'wi', 'ju', 'ɯ', 'ɰi', 'i'];
const KO_JONG = ['', 'k̚', 'k̚', 'k̚', 'n', 'n', 'n', 't̚', 'l', 'k̚', 'm', 'p̚', 't̚', 't̚', 'p̚', 't̚', 'm', 'p̚', 'p̚', 't̚', 't̚', 'ŋ', 't̚', 't̚', 'k̚', 't̚', 'p̚', 't̚'];

function koreanWordToIpa(rawWord: string): string {
  let out = '';
  for (const ch of rawWord) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      const jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      out += `${KO_CHO[cho]}${KO_JUNG[jung]}${KO_JONG[jong]}`;
    } else {
      out += ch.toLowerCase();
    }
  }
  return out;
}

// Russian Cyrillic -> IPA
const RU_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'ɡ', д: 'd', е: 'je', ё: 'jo', ж: 'ʐ',
  з: 'z', и: 'i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts',
  ч: 'tɕ', ш: 'ʂ', щ: 'ɕː', ъ: '', ы: 'ɨ', ь: 'ʲ', э: 'ɛ', ю: 'ju', я: 'ja',
};

function russianWordToIpa(rawWord: string): string {
  return [...rawWord.toLowerCase()].map((ch) => RU_MAP[ch] ?? ch).join('');
}

// Chinese Pinyin -> IPA
function chinesePinyinToIpa(rawWord: string): string {
  return rawWord
    .toLowerCase()
    .replace(/zh/g, 'ʈʂ')
    .replace(/ch/g, 'ʈʂʰ')
    .replace(/sh/g, 'ʂ')
    .replace(/ng/g, 'ŋ')
    .replace(/x/g, 'ɕ')
    .replace(/q/g, 'tɕʰ')
    .replace(/j/g, 'tɕ')
    .replace(/r/g, 'ɻ')
    .replace(/z/g, 'ts')
    .replace(/c/g, 'tsʰ')
    .replace(/ü|v/g, 'y');
}

// High-frequency English lexicon + G2P
const EN_LEXICON: Record<string, string> = {
  a: 'ə', about: 'əˈbaʊt', after: 'ˈæftər', again: 'əˈɡɛn', air: 'ɛr', all: 'ɔːl',
  am: 'æm', an: 'æn', and: 'ænd', are: 'ɑːr', as: 'æz', at: 'æt', audio: 'ˈɔːdioʊ',
  be: 'biː', beautiful: 'ˈbjuːtɪfəl', because: 'bɪˈkɔːz', best: 'bɛst', browser: 'ˈbraʊzər',
  but: 'bʌt', by: 'baɪ', can: 'kæn', change: 'tʃeɪndʒ', code: 'koʊd', come: 'kʌm',
  computer: 'kəmˈpjuːtər', day: 'deɪ', do: 'duː', download: 'ˈdaʊnloʊd', easy: 'ˈiːzi',
  english: 'ˈɪŋɡlɪʃ', export: 'ˈɛkspɔːrt', file: 'faɪl', for: 'fɔːr', free: 'friː',
  friend: 'frɛnd', from: 'frʌm', go: 'ɡoʊ', good: 'ɡʊd', great: 'ɡreɪt', happy: 'ˈhæpi',
  have: 'hæv', he: 'hiː', hello: 'həˈloʊ', here: 'hɪr', hi: 'haɪ', home: 'hoʊm',
  how: 'haʊ', i: 'aɪ', in: 'ɪn', ipa: 'ˌaɪ piː ˈeɪ', is: 'ɪz', it: 'ɪt',
  language: 'ˈlæŋɡwɪdʒ', let: 'lɛt', life: 'laɪf', light: 'laɪt', like: 'laɪk',
  listen: 'ˈlɪsən', little: 'ˈlɪtəl', live: 'lɪv', love: 'lʌv', make: 'meɪk', me: 'miː',
  more: 'mɔːr', music: 'ˈmjuːzɪk', my: 'maɪ', name: 'neɪm', new: 'njuː', night: 'naɪt',
  no: 'noʊ', not: 'nɑːt', now: 'naʊ', of: 'ʌv', on: 'ɑːn', one: 'wʌn', open: 'ˈoʊpən',
  or: 'ɔːr', our: 'aʊər', out: 'aʊt', pitch: 'pɪtʃ', play: 'pleɪ', please: 'pliːz',
  rate: 'reɪt', read: 'riːd', right: 'raɪt', say: 'seɪ', see: 'siː', she: 'ʃiː',
  sing: 'sɪŋ', singing: 'ˈsɪŋɪŋ', so: 'soʊ', song: 'sɔːŋ', sound: 'saʊnd', speak: 'spiːk',
  speech: 'spiːtʃ', speed: 'spiːd', star: 'stɑːr', start: 'stɑːrt', stop: 'stɑːp',
  synthesizer: 'ˈsɪnθəˌsaɪzər', text: 'tɛkst', thank: 'θæŋk', that: 'ðæt', the: 'ðə',
  there: 'ðɛr', they: 'ðeɪ', this: 'ðɪs', time: 'taɪm', to: 'tuː', today: 'təˈdeɪ',
  tool: 'tuːl', twin: 'twɪn', twinkle: 'ˈtwɪŋkəl', two: 'tuː', use: 'juːz',
  vietnamese: 'ˌviːɛtnəˈmiːz', voice: 'vɔɪs', wav: 'weɪv', we: 'wiː', web: 'wɛb',
  welcome: 'ˈwɛlkəm', what: 'wʌt', when: 'wɛn', where: 'wɛr', with: 'wɪð',
  won: 'wʌn', wonder: 'ˈwʌndər', word: 'wɜːrd', world: 'wɜːrld', yes: 'jɛs',
  you: 'juː', your: 'jʊr',
};

function englishWordToIpa(rawWord: string): string {
  const lower = rawWord.toLowerCase();
  if (EN_LEXICON[lower]) return EN_LEXICON[lower];
  if (lower.endsWith('s') && EN_LEXICON[lower.slice(0, -1)]) return `${EN_LEXICON[lower.slice(0, -1)]}z`;
  if (lower.endsWith('ing') && EN_LEXICON[lower.slice(0, -3)]) return `${EN_LEXICON[lower.slice(0, -3)]}ɪŋ`;
  if (lower.endsWith('ed') && EN_LEXICON[lower.slice(0, -2)]) return `${EN_LEXICON[lower.slice(0, -2)]}d`;

  let s = lower;
  const rules: Array<[RegExp, string]> = [
    [/tion\b/g, 'ʃən'], [/sion\b/g, 'ʒən'], [/ture\b/g, 'tʃər'],
    [/igh/g, 'aɪ'], [/tch/g, 'tʃ'], [/sh/g, 'ʃ'], [/ch/g, 'tʃ'],
    [/th/g, 'θ'], [/ph/g, 'f'], [/wh/g, 'w'], [/ng/g, 'ŋ'],
    [/qu/g, 'kw'], [/ck/g, 'k'], [/ee|ea/g, 'iː'], [/oo/g, 'uː'],
    [/ou/g, 'aʊ'], [/ow/g, 'oʊ'], [/ai|ay/g, 'eɪ'], [/oi|oy/g, 'ɔɪ'],
    [/au|aw/g, 'ɔː'], [/er\b/g, 'ər'], [/ar/g, 'ɑːr'], [/or/g, 'ɔːr'],
    [/ir|ur/g, 'ɜːr'], [/ing\b/g, 'ɪŋ'], [/ly\b/g, 'li'], [/c(?=[eiy])/g, 's'],
    [/c/g, 'k'], [/g(?=[eiy])/g, 'dʒ'], [/j/g, 'dʒ'], [/x/g, 'ks'],
    [/y\b/g, 'i'], [/y/g, 'j'], [/a/g, 'æ'], [/e\b/g, ''], [/e/g, 'ɛ'],
    [/i/g, 'ɪ'], [/o/g, 'ɑː'], [/u/g, 'ʌ'],
  ];
  for (const [pat, rep] of rules) s = s.replace(pat, rep);
  return s || lower;
}

function romanceOrGermanicToIpa(rawWord: string, lang: string): string {
  const s = rawWord.toLowerCase();
  if (lang.startsWith('fr')) {
    return s
      .replace(/eau/g, 'o').replace(/ou/g, 'u').replace(/oi/g, 'wa')
      .replace(/ch/g, 'ʃ').replace(/gn/g, 'ɲ').replace(/on\b/g, 'ɔ̃')
      .replace(/an\b|en\b/g, 'ɑ̃').replace(/in\b/g, 'ɛ̃').replace(/r/g, 'ʁ')
      .replace(/[estd]\b/g, '');
  }
  if (lang.startsWith('es')) {
    return s
      .replace(/ll/g, 'ʎ').replace(/ñ/g, 'ɲ').replace(/ch/g, 'tʃ')
      .replace(/j/g, 'x').replace(/c(?=[ei])/g, 's').replace(/c/g, 'k')
      .replace(/h/g, '').replace(/r/g, 'ɾ');
  }
  if (lang.startsWith('de')) {
    return s
      .replace(/sch/g, 'ʃ').replace(/ch/g, 'ç').replace(/ei/g, 'aɪ̯')
      .replace(/ie/g, 'iː').replace(/eu|äu/g, 'ɔɪ̯').replace(/ä/g, 'ɛ')
      .replace(/ö/g, 'ø').replace(/ü/g, 'y').replace(/ß/g, 's')
      .replace(/w/g, 'v').replace(/v/g, 'f').replace(/z/g, 'ts');
  }
  if (lang.startsWith('it')) {
    return s
      .replace(/gli/g, 'ʎi').replace(/gn/g, 'ɲ').replace(/sci|sce/g, 'ʃe')
      .replace(/c(?=[ei])/g, 'tʃ').replace(/g(?=[ei])/g, 'dʒ').replace(/h/g, '');
  }
  if (lang.startsWith('pt')) {
    return s
      .replace(/lh/g, 'ʎ').replace(/nh/g, 'ɲ').replace(/ch/g, 'ʃ')
      .replace(/ão/g, 'ɐ̃w̃').replace(/c(?=[ei])/g, 's').replace(/j/g, 'ʒ');
  }
  return s;
}

function tokenizeText(text: string): Array<{ raw: string; isPunct: boolean }> {
  const regex = /[\p{L}\p{M}'’-]+|[.,!?;:()\[\]—–-]+/gu;
  const matches = text.match(regex) ?? [];
  return matches.map((m) => ({
    raw: m,
    isPunct: !/[\p{L}\p{M}]/u.test(m),
  }));
}

const LANG_LABELS: Record<string, string> = {
  vi: 'Tiếng Việt · Miền Bắc',
  'vi-south': 'Tiếng Việt · Miền Nam',
  en: 'Tiếng Anh · IPA',
  ja: 'Tiếng Nhật · Kana/Romaji → IPA',
  ko: 'Tiếng Hàn · Hangul → IPA',
  zh: 'Tiếng Trung · Pinyin → IPA',
  fr: 'Tiếng Pháp · IPA',
  es: 'Tiếng Tây Ban Nha · IPA',
  de: 'Tiếng Đức · IPA',
  it: 'Tiếng Ý · IPA',
  pt: 'Tiếng Bồ Đào Nha · IPA',
  ru: 'Tiếng Nga · Cyrillic → IPA',
  th: 'Tiếng Thái · Romanized → IPA',
  id: 'Tiếng Indonesia · IPA',
};

export function textToIpa(text: string, voiceCode: string): IpaResult {
  const norm = voiceCode.toLowerCase();
  const isVi = norm === 'vi' || norm.startsWith('vi-') || norm.startsWith('asia/vi') || norm.includes('vietnam');
  const isViSouth = norm.includes('sgn') || norm.includes('south');
  const isEn = norm === 'en' || norm.startsWith('en-') || norm.startsWith('en_') || norm.includes('english');
  const isJa = norm === 'ja' || norm.startsWith('ja-');
  const isKo = norm === 'ko' || norm.startsWith('ko-');
  const isZh = norm === 'zh' || norm === 'cmn' || norm.startsWith('zh-');
  const isRu = norm === 'ru' || norm.startsWith('ru-');

  const rawTokens = tokenizeText(text.trim());
  const tokens: IpaToken[] = [];

  for (const item of rawTokens) {
    if (item.isPunct) {
      tokens.push({ word: item.raw, ipa: item.raw, isPunctuation: true });
      continue;
    }

    let ipa: string;
    if (isVi) ipa = vietnameseWordToIpa(item.raw, isViSouth);
    else if (isEn) ipa = englishWordToIpa(item.raw);
    else if (isJa) ipa = japaneseWordToIpa(item.raw);
    else if (isKo) ipa = koreanWordToIpa(item.raw);
    else if (isZh) ipa = chinesePinyinToIpa(item.raw);
    else if (isRu) ipa = russianWordToIpa(item.raw);
    else ipa = romanceOrGermanicToIpa(item.raw, norm);

    tokens.push({ word: item.raw, ipa, isPunctuation: false });
  }

  const ipaParts: string[] = [];
  for (const token of tokens) {
    if (token.isPunctuation) {
      if (ipaParts.length > 0 && /^[.,!?;:)\]]+$/.test(token.ipa)) {
        ipaParts[ipaParts.length - 1] += token.ipa;
      } else {
        ipaParts.push(token.ipa);
      }
    } else {
      ipaParts.push(token.ipa);
    }
  }

  const labelKey = isVi ? (isViSouth ? 'vi-south' : 'vi') : norm.split(/[-_]/)[0];
  const dialectLabel = LANG_LABELS[labelKey] ?? `Mã giọng · ${voiceCode}`;
  const note = isVi
    ? 'Chuyển đổi theo quy tắc âm vị học tiếng Việt (phụ âm đầu, vần, phụ âm cuối và 6 thanh điệu).'
    : isJa
      ? 'Chuyển đổi trực tiếp Hiragana/Katakana và Romaji sang IPA tiếng Nhật.'
      : isKo
        ? 'Tách âm tố Hangul (초성/중성/종성) tự động sang chuẩn IPA tiếng Hàn.'
        : isRu
          ? 'Ánh xạ bảng chữ cái Cyrillic tiếng Nga sang IPA.'
          : isEn
            ? 'Chuyển đổi bằng từ điển phát âm tiếng Anh thông dụng và quy tắc G2P.'
            : 'Chuyển đổi ngữ âm gần đúng theo quy tắc ngôn ngữ đích.';

  return {
    fullIpa: ipaParts.length > 0 ? `/${ipaParts.join(' ')}/` : '',
    tokens,
    dialectLabel,
    note,
  };
}
