/**
 * Lightweight, zero-dependency Sri Lankan Singlish-to-Sinhala Unicode phonetic converter.
 * Designed for quick inline subtitle editing without installing an OS Sinhala IME.
 */

const COMMON_WORDS: Record<string, string> = {
  ayubowan: 'ආයුබෝවන්',
  aayubowan: 'ආයුබෝවන්',
  aayuboowan: 'ආයුබෝවන්',
  kohomada: 'කොහොමද',
  sinhala: 'සිංහල',
  singhala: 'සිංහල',
  sri: 'ශ්‍රී',
  shri: 'ශ්‍රී',
  shrii: 'ශ්‍රී',
  lanka: 'ලංකා',
  lankaa: 'ලංකා',
  lankawe: 'ලංකාවේ',
  lankaawe: 'ලංකාවේ',
  sthuthi: 'ස්තූතියි',
  sthuthiyi: 'ස්තූතියි',
  istuthi: 'ස්තූතියි',
  bohoma: 'බොහොම',
  subha: 'සුභ',
  suba: 'සුබ',
  oyaa: 'ඔයා',
  oya: 'ඔය',
  oyage: 'ඔයාගේ',
  mage: 'මගේ',
  magee: 'මගේ',
  apee: 'අපේ',
  ape: 'අපේ',
  honda: 'හොඳ',
  hondai: 'හොඳයි',
  lassanai: 'ලස්සනයි',
  supiri: 'සුපිරි',
};

const CONSONANTS: Array<[string, string]> = [
  ['nndh', 'ඳ'],
  ['nnd', 'ඬ'],
  ['nng', 'ඟ'],
  ['ksh', 'ක්\u200Dෂ'],
  ['Th', 'ඨ'],
  ['Dh', 'ඪ'],
  ['th', 'ත'],
  ['dh', 'ද'],
  ['ph', 'ඵ'],
  ['bh', 'භ'],
  ['kh', 'ඛ'],
  ['gh', 'ඝ'],
  ['ch', 'ච'],
  ['Ch', 'ඡ'],
  ['jh', 'ඣ'],
  ['sh', 'ශ'],
  ['Sh', 'ෂ'],
  ['gn', 'ඥ'],
  ['kn', 'ඤ'],
  ['nj', 'ඤ'],
  ['nd', 'ඳ'],
  ['mb', 'ඹ'],
  ['T', 'ට'],
  ['D', 'ඩ'],
  ['N', 'ණ'],
  ['L', 'ළ'],
  ['S', 'ෂ'],
  ['k', 'ක'],
  ['g', 'ග'],
  ['j', 'ජ'],
  ['t', 'ට'],
  ['d', 'ද'],
  ['n', 'න'],
  ['p', 'ප'],
  ['b', 'බ'],
  ['m', 'ම'],
  ['y', 'ය'],
  ['r', 'ර'],
  ['l', 'ල'],
  ['w', 'ව'],
  ['v', 'ව'],
  ['s', 'ස'],
  ['h', 'හ'],
  ['f', 'ෆ'],
  ['c', 'ච'],
  ['z', 'ස'],
];

const VOWEL_INDEPENDENT: Array<[string, string]> = [
  ['aee', 'ඈ'],
  ['aa', 'ආ'],
  ['ae', 'ඇ'],
  ['ii', 'ඊ'],
  ['uu', 'ඌ'],
  ['ee', 'ඒ'],
  ['ei', 'ඒ'],
  ['oo', 'ඕ'],
  ['ai', 'ඓ'],
  ['au', 'ඖ'],
  ['a', 'අ'],
  ['i', 'ඉ'],
  ['u', 'උ'],
  ['e', 'එ'],
  ['o', 'ඔ'],
];

const VOWEL_SIGNS: Array<[string, string]> = [
  ['aee', 'ෑ'],
  ['aa', 'ා'],
  ['ae', 'ැ'],
  ['ii', 'ී'],
  ['uu', 'ූ'],
  ['ee', 'ේ'],
  ['ei', 'ේ'],
  ['oo', 'ෝ'],
  ['ai', 'ෛ'],
  ['au', 'ෞ'],
  ['ruu', 'ෲ'],
  ['ru', 'ෘ'],
  ['a', ''],
  ['i', 'ි'],
  ['u', 'ු'],
  ['e', 'ෙ'],
  ['o', 'ො'],
];

function matchTable(str: string, pos: number, table: Array<[string, string]>): [string, string] | null {
  for (const entry of table) {
    if (str.startsWith(entry[0], pos)) {
      return entry;
    }
  }
  return null;
}

function convertSingleToken(token: string): string {
  const lower = token.toLowerCase();
  if (COMMON_WORDS[lower]) {
    return COMMON_WORDS[lower];
  }

  let out = '';
  let i = 0;

  while (i < token.length) {
    // Anusvara 'ng' followed by end-of-word or consonant
    if (token.startsWith('ng', i)) {
      const after = token.slice(i + 2);
      if (after.length === 0 || !/^[aeiou]/i.test(after)) {
        out += 'ං';
        i += 2;
        continue;
      }
    }

    const cons = matchTable(token, i, CONSONANTS);
    if (cons) {
      let glyph = cons[1];
      i += cons[0].length;

      // Handle rakaransaya ('r') or yansaya ('y') conjuncts followed by vowel
      if (
        (token[i] === 'r' || token[i] === 'y') &&
        i + 1 < token.length &&
        /^[aeiou]/i.test(token[i + 1]) &&
        cons[0] !== 'r' &&
        cons[0] !== 'y'
      ) {
        const medial = token[i] === 'r' ? 'ර' : 'ය';
        glyph += `\u0DCA\u200D${medial}`;
        i += 1;
      }

      const vowel = matchTable(token, i, VOWEL_SIGNS);
      if (vowel) {
        out += glyph + vowel[1];
        i += vowel[0].length;
      } else {
        out += glyph + '\u0DCA'; // hal kirima
      }
      continue;
    }

    const indepVowel = matchTable(token, i, VOWEL_INDEPENDENT);
    if (indepVowel) {
      out += indepVowel[1];
      i += indepVowel[0].length;
      continue;
    }

    // Preserve any punctuation, digits, or already-Sinhala Unicode characters
    out += token[i];
    i += 1;
  }

  return out;
}

/**
 * Converts a Singlish phrase (preserving whitespace, punctuation, and emojis) into Sinhala Unicode.
 */
export function convertSinglishToSinhala(input: string): string {
  if (!input) return '';
  return input.replace(/[A-Za-z]+/g, (word) => convertSingleToken(word));
}
