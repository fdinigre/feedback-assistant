/**
 * A paper can name its questions in words ("Question One (a)") where most use
 * figures ("1a"). The label the teacher sees is kept as the paper has it; these
 * helpers let the two spellings be treated as the same question when a reading
 * is matched to the question list, and when questions are put in paper order.
 */

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};

const LEADING = /^\s*(?:question|q)?[\s.:]*([A-Za-z]+)(?![A-Za-z])/i;

/** "Four (a)" -> "4 (a)"; a label that does not start with a number word is returned as it is. */
export function numberWordsToDigits(label: string): string {
  const m = label.match(LEADING);
  if (!m) return label;
  const n = NUMBER_WORDS[m[1].toLowerCase()];
  return n === undefined ? label : label.replace(LEADING, String(n));
}

/**
 * One spelling for every way of writing the same label: "One (a)", "1(a)", "Q1a"
 * and "1 a" all give "1a"; "Four (c)(ii)" and "4cii" both give "4cii".
 */
export function questionLabelKey(label: string): string {
  return numberWordsToDigits(label)
    .toLowerCase()
    .replace(/^\s*(?:question|q)(?=[\s.:]*\d)/, "")
    .replace(/[^a-z0-9]/g, "");
}
