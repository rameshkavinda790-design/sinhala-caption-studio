/**
 * Lightweight client-side Sinhala Unicode -> FM/Abhaya (Wijesekara Legacy ASCII) converter.
 * Applied strictly at render time (Live Preview and <canvas> Export) when Legacy / FM Font Mode is enabled,
 * leaving saved subtitles, inline editor text, .SRT, and .VTT exports in clean Sinhala Unicode.
 */

const INDEPENDENT_VOWELS: Record<string, string> = {
  '\u0D85': 'w',   // අ
  '\u0D86': 'wd',  // ආ
  '\u0D87': 'we',  // ඇ
  '\u0D88': 'wE',  // ඈ
  '\u0D89': 'b',   // ඉ
  '\u0D8A': 'B',   // ඊ
  '\u0D8B': 'W',   // උ
  '\u0D8C': 'WA',  // ඌ
  '\u0D8D': 'R',   // ඍ
  '\u0D8E': 'RD',  // ඎ
  '\u0D8F': ',=',  // ඏ
  '\u0D90': ',+',  // ඐ
  '\u0D91': 't',   // එ
  '\u0D92': 'ta',  // ඒ
  '\u0D93': 'ft',  // ඓ
  '\u0D94': 'T',   // ඔ
  '\u0D95': 'Ta',  // ඕ
  '\u0D96': 'TA',  // ඖ
  '\u0D82': 'x',   // ං
  '\u0D83': '#',   // ඃ
};

const CONSONANTS: Record<string, string> = {
  '\u0D9A': 'l', // ක
  '\u0D9B': 'L', // ඛ
  '\u0D9C': '.', // ග
  '\u0D9D': '>', // ඝ
  '\u0D9E': 'X', // ඞ
  '\u0D9F': 'Õ', // ඟ
  '\u0DA0': 'p', // ච
  '\u0DA1': 'P', // ඡ
  '\u0DA2': 'c', // ජ
  '\u0DA3': 'C', // ඣ
  '\u0DA4': '[', // ඤ
  '\u0DA5': '{', // ඥ
  '\u0DA6': 'Z', // ඦ
  '\u0DA7': 'g', // ට
  '\u0DA8': 'G', // ඨ
  '\u0DA9': 'v', // ඩ
  '\u0DAA': 'V', // ඪ
  '\u0DAB': 'K', // ණ
  '\u0DAC': '~', // ඬ
  '\u0DAD': ';', // ත
  '\u0DAE': ':', // ථ
  '\u0DAF': 'o', // ද
  '\u0DB0': 'O', // ධ
  '\u0DB1': 'k', // න
  '\u0DB3': '|', // ඳ
  '\u0DB4': 'm', // ප
  '\u0DB5': 'M', // ඵ
  '\u0DB6': 'n', // බ
  '\u0DB7': 'N', // භ
  '\u0DB8': 'u', // ම
  '\u0DB9': 'U', // ඹ
  '\u0DBA': 'h', // ය
  '\u0DBB': 'r', // ර
  '\u0DBD': ',', // ල
  '\u0DC0': 'j', // ව
  '\u0DC1': 'Y', // ශ
  '\u0DC2': 'I', // ෂ
  '\u0DC3': 'i', // ස
  '\u0DC4': 'y', // හ
  '\u0DC5': '<', // ළ
  '\u0DC6': 'F', // ෆ
};

/**
 * Single-glyph precomposed consonant + vowel/hal syllables in FM Abhaya fonts.
 * Keyed as `${consonant}${matra}`.
 */
const PRECOMPOSED_SYLLABLES: Record<string, string> = {
  '\u0DAF\u0DD2': 'È', // දි
  '\u0DAF\u0DD3': '§', // දී
  '\u0DAF\u0DD4': 'ÿ', // දු
  '\u0DAF\u0DD6': '¥', // දූ
  '\u0DB3\u0DD4': '÷', // ඳු
  '\u0DC0\u0DD2': 'ú', // වි
  '\u0DC0\u0DD3': 'ù', // වී
  '\u0DB8\u0DD2': 'ñ', // මි
  '\u0DB8\u0DD3': 'ó', // මී
  '\u0DB8\u0DCA': 'ï', // ම්
  '\u0DA0\u0DD2': 'Ñ', // චි
  '\u0DBB\u0DD3': 'Í', // රී
  '\u0DBB\u0DD4': 're', // රු
  '\u0DBB\u0DD6': 'rE', // රූ
  '\u0DBD\u0DD4': '¨', // ලු
  '\u0DC5\u0DD4': 'J', // ළු
  '\u0DAB\u0DD3': 'Œ', // ණී
};

/**
 * Bottom-hook consonants that take `=` for `-u` and `+` for `-uu` when no medial modifier is present.
 */
const U_HOOK_CONSONANTS = new Set([
  '\u0D9A', // ක
  '\u0D9C', // ග
  '\u0DAD', // ත
  '\u0DB7', // භ
  '\u0DC1', // ශ
  '\u0DB9', // ඹ
  '\u0D9F', // ඟ
]);

function isSinhalaMatra(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x0dca && code <= 0x0ddf) || code === 0x0df2 || code === 0x0df3;
}

function formatConsonantCluster(
  consonant: string,
  baseGlyph: string,
  medial: string,
  matra: string
): string {
  const prefix = baseGlyph + medial;

  if (!medial && matra) {
    const precomposed = PRECOMPOSED_SYLLABLES[`${consonant}${matra}`];
    if (precomposed) return precomposed;
  }

  switch (matra) {
    case '':
      return prefix;
    case '\u0DCA': // ් hal kirima
      return `${prefix}a`;
    case '\u0DCF': // ා aela-pilla
      return `${prefix}d`;
    case '\u0DD0': // ැ ketti aedapilla
      return `${prefix}e`;
    case '\u0DD1': // ෑ diga aedapilla
      return `${prefix}E`;
    case '\u0DD2': // ි ketti ispilla
      return `${prefix}s`;
    case '\u0DD3': // ී diga ispilla
      return `${prefix}S`;
    case '\u0DD4': // ු ketti papailla
      return `${prefix}${!medial && U_HOOK_CONSONANTS.has(consonant) ? '=' : 'q'}`;
    case '\u0DD6': // ූ diga papailla
      return `${prefix}${!medial && U_HOOK_CONSONANTS.has(consonant) ? '+' : 'Q'}`;
    case '\u0DD8': // ෘ gaetta-pilla
      return `${prefix}D`;
    case '\u0DF2': // ෲ diga gaetta-pilla
      return `${prefix}DD`;
    case '\u0DDF': // ෟ gayanukitta
      return `${prefix}A`;
    case '\u0DF3': // ෳ diga gayanukitta
      return `${prefix}AA`;
    case '\u0DD9': // ෙ kombuwa
      return `f${prefix}`;
    case '\u0DDA': // ේ kombuwa + hal kirima
      return `f${prefix}a`;
    case '\u0DDB': // ෛ kombu deka
      return `ff${prefix}`;
    case '\u0DDC': // ො kombuwa + aela-pilla
      return `f${prefix}d`;
    case '\u0DDD': // ෝ kombuwa + diga aela-pilla
      return `f${prefix}da`;
    case '\u0DDE': // ෞ kombuwa + gayanukitta
      return `f${prefix}A`;
    default:
      return `${prefix}${matra}`;
  }
}

function convertSinhalaRun(raw: string): string {
  // Normalize decomposed NFD split-vowel sequences into canonical NFC Sinhala vowel signs
  const s = raw
    .replace(/\u0DD9\u0DCF\u0DCA/g, '\u0DDD') // ෙ + ා + ් -> ෝ
    .replace(/\u0DDC\u0DCA/g, '\u0DDD')       // ො + ් -> ෝ
    .replace(/\u0DD9\u0DCA/g, '\u0DDA')       // ෙ + ් -> ේ
    .replace(/\u0DD9\u0DCF/g, '\u0DDC')       // ෙ + ා -> ො
    .replace(/\u0DD9\u0DDF/g, '\u0DDE')       // ෙ + ෟ -> ෞ
    .replace(/\u200C/g, '');

  let out = '';
  let i = 0;

  while (i < s.length) {
    // 1. Named ligature: ශ්‍රී -> Y%S
    if (s.startsWith('\u0DC1\u0DCA\u200D\u0DBB\u0DD3', i)) {
      out += 'Y%S';
      i += 5;
      continue;
    }

    // 2. Repaya (ර්‍ with explicit ZWJ, or ර් before another consonant in common digital spellings) -> ¾
    if (s.startsWith('\u0DBB\u0DCA\u200D', i) && i + 3 < s.length && CONSONANTS[s[i + 3]]) {
      out += '¾';
      i += 3;
      continue;
    }
    if (
      s.startsWith('\u0DBB\u0DCA', i) &&
      i + 2 < s.length &&
      CONSONANTS[s[i + 2]] &&
      s[i + 2] !== '\u0DBB'
    ) {
      out += '¾';
      i += 2;
      continue;
    }

    const ch = s[i];

    // 3. Independent vowels & anusvara / visarga
    if (INDEPENDENT_VOWELS[ch]) {
      out += INDEPENDENT_VOWELS[ch];
      i += 1;
      continue;
    }

    // 4. Consonant cluster: base + optional (rakaransaya ්‍ර / yansaya ්‍ය / touch ZWJ) + optional matra
    const baseGlyph = CONSONANTS[ch];
    if (baseGlyph) {
      let cursor = i + 1;
      let medial = '';

      if (s.startsWith('\u0DCA\u200D\u0DBB', cursor)) {
        // Rakaransaya (්‍ර)
        medial = '%';
        cursor += 3;
      } else if (s.startsWith('\u0DCA\u200D\u0DBA', cursor)) {
        // Yansaya (්‍ය)
        medial = 'H';
        cursor += 3;
      } else if (s.startsWith('\u0DCA\u200D', cursor) && CONSONANTS[s[cursor + 2] ?? '']) {
        // Touch/conjunct hal + ZWJ before another consonant (e.g. ක්‍ෂ -> la + ෂ cluster)
        out += formatConsonantCluster(ch, baseGlyph, '', '\u0DCA');
        i = cursor + 2;
        continue;
      }

      let matra = '';
      if (cursor < s.length && isSinhalaMatra(s[cursor])) {
        matra = s[cursor];
        cursor += 1;
      }

      // Consume stray joiner after a resolved cluster so it doesn't leak as a zero-width artifact
      if (cursor < s.length && s[cursor] === '\u200D') {
        cursor += 1;
      }

      out += formatConsonantCluster(ch, baseGlyph, medial, matra);
      i = cursor;
      continue;
    }

    // Preserve kunddaliya or stray joiners safely
    if (ch !== '\u200D') {
      out += ch;
    }
    i += 1;
  }

  return out;
}

/**
 * Converts standard Sinhala Unicode strings into FM/Abhaya (Wijesekara Legacy ASCII) encoding.
 * Numbers, English letters, whitespace, emojis, and punctuation remain completely intact.
 */
export function unicodeToFM(text: string): string {
  if (!text) return '';
  return text.replace(/[\u0D80-\u0DFF][\u0D80-\u0DFF\u200C\u200D]*/g, (run) =>
    convertSinhalaRun(run)
  );
}
