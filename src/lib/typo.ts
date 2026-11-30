// 和文の組版の小さな手当て。数字と助数詞（25 件、5 点ごと）が行をまたいで離れないようにする。

const COUNTERS = ['件', '点', '日間', '日分', '日', '職種', '週間', '週', '位', 'マス', '段', '語', '字', '回', '本', '枚'];
const SUFFIXES = ['ごと', '未満', '以上', '以下', '中', '超'];
const FIGURE = new RegExp(`(?:[各約第] ?)?[0-9][0-9,.]*(?:〜[0-9][0-9,.]*)? ?(?:${COUNTERS.join('|')})(?:${SUFFIXES.join('|')})?`, 'g');

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 閉じ括弧と、続く助詞のあいだ（「編集」|は）で行が切れないよう、語の接合子（U+2060）を挟む。
const BRACKET_PARTICLE = /([」』）])(?=[はがをにのとでもやへ])/g;
const WORD_JOINER = '\u2060';

// 欧文や数字と、続く助詞のあいだの空白（AI に、X で、45 です）では行を切らない。
const LATIN_PARTICLE = /([A-Za-z0-9]) (?=[はがをにのとでもやへ])/g;
const NO_BREAK_SPACE = '\u00a0';

/**
 * 文を HTML にする。set:html に渡す。
 * 数字 + 助数詞を折り返さない塊にくるみ、閉じ括弧や欧文と、続く助詞を離さない。
 */
export const figures = (text: string): string =>
  escapeHtml(text)
    .replace(BRACKET_PARTICLE, `$1${WORD_JOINER}`)
    .replace(LATIN_PARTICLE, `$1${NO_BREAK_SPACE}`)
    .replace(FIGURE, (match) => `<span class="nowrap">${match}</span>`);
