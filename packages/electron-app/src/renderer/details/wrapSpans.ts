import { type AnyNodeType } from "backend-ui";
import { type TextSpan } from "./textToSpans";

// The pane draws a tab as two spaces (`#details .asText { tab-size: 2 }`), so a tab counts as that many characters
// in the column arithmetic below: a line which measures `width` characters fills the pane
const tabSize = 2;

// A run of the re-flowed text, carrying the node a marked run names. Plain runs have no node; the shape is the one
// TextSpan already has, so the pieces this builds go straight back into the pane's spans.
type Piece = { text: string; nodeId?: string; type?: AnyNodeType };

// One token of a line: a run of whitespace or of text. A whitespace run is where a line may break, and a break
// drops it; a text run is a word, which is placed whole unless it is longer than a whole line.
type Token = { text: string; nodeId?: string; type?: AnyNodeType; isWhitespace: boolean };

const isWhitespace = (ch: string | undefined): boolean => ch === " " || ch === "\t";

// the column width of a run of text: a tab is two characters, everything else is one
const textWidth = (text: string): number => {
  let width = 0;
  for (const ch of text) width += ch === "\t" ? tabSize : 1;
  return width;
};

// Splits the spans at the line breaks of the decompiled text -- \r\n, \n and \r -- into logical lines of pieces.
const toLines = (spans: TextSpan[]): Piece[][] => {
  const lines: Piece[][] = [];
  let pieces: Piece[] = [];
  const closeLine = (): void => {
    lines.push(pieces);
    pieces = [];
  };
  for (const span of spans) {
    const text = span.text;
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch !== "\n" && ch !== "\r") continue;
      if (ch === "\r" && text[i + 1] === "\n") i++;
      if (i > start) pieces.push({ text: text.slice(start, i), nodeId: span.nodeId, type: span.type });
      closeLine();
      start = i + 1;
    }
    if (start < text.length) pieces.push({ text: text.slice(start), nodeId: span.nodeId, type: span.type });
  }
  closeLine();
  return lines;
};

// The line's leading whitespace, and how many tabs deep it is: the first output line keeps the whitespace, and a
// continuation line is indented one tab further than the line it was split from.
const stripIndent = (pieces: Piece[]): { leading: string; indent: number; rest: Piece[] } => {
  let leading = "";
  let indent = 0;
  let pieceIndex = 0;
  let charIndex = 0;
  outer: while (pieceIndex < pieces.length) {
    const text = pieces[pieceIndex].text;
    while (charIndex < text.length) {
      const ch = text[charIndex];
      if (ch !== " " && ch !== "\t") break outer;
      leading += ch;
      if (ch === "\t") indent++;
      charIndex++;
    }
    pieceIndex++;
    charIndex = 0;
  }
  const rest: Piece[] = [];
  if (pieceIndex < pieces.length) {
    const text = pieces[pieceIndex].text.slice(charIndex);
    if (text.length > 0) rest.push({ text, nodeId: pieces[pieceIndex].nodeId, type: pieces[pieceIndex].type });
    pieceIndex++;
  }
  for (; pieceIndex < pieces.length; pieceIndex++) {
    rest.push({ text: pieces[pieceIndex].text, nodeId: pieces[pieceIndex].nodeId, type: pieces[pieceIndex].type });
  }
  return { leading, indent, rest };
};

// Cuts a line's pieces into tokens at every whitespace run: a word is a maximal run of text, and the whitespace
// between words is a token of its own, so a line can break there -- and a break drops it.
const tokenize = (pieces: Piece[]): Token[] => {
  const tokens: Token[] = [];
  for (const piece of pieces) {
    const text = piece.text;
    let start = 0;
    let whitespace = isWhitespace(text[0]);
    for (let i = 1; i <= text.length; i++) {
      if (i === text.length || isWhitespace(text[i]) !== whitespace) {
        tokens.push({ text: text.slice(start, i), nodeId: piece.nodeId, type: piece.type, isWhitespace: whitespace });
        whitespace = !whitespace;
        start = i;
      }
    }
  }
  return tokens;
};

// the punctuation a too-long word may break after: the piece which fits ends after one of these
const breakAfter = ".,;:()[]{}";

// Breaks one word which is longer than a whole line into the chunks a continuation line can hold. A chunk ends
// after a punctuation character when the part which fits has one -- a long call breaks after its comma -- and
// mid-word when it does not.
const wrapWord = (word: string, available: number): string[] => {
  if (available <= 0) return [word];
  const chunks: string[] = [];
  let rest = word;
  while (rest.length > available) {
    let cut = -1;
    for (let i = available - 1; i >= 0; i--) {
      if (breakAfter.includes(rest[i])) {
        cut = i + 1;
        break;
      }
    }
    if (cut <= 0) cut = available;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest.length > 0) chunks.push(rest);
  return chunks;
};

// Re-flows one logical line into the output lines which fit the width: the first keeps the line's own indent, and
// a continuation line is indented one tab further than the line it was split from.
const wrapLine = (pieces: Piece[], width: number): Piece[][] => {
  const { leading, indent, rest } = stripIndent(pieces);
  const tokens = tokenize(rest);

  // a line which is only whitespace stays empty: its indent would be trailing whitespace
  if (tokens.length === 0) return [[]];

  const out: Piece[][] = [];
  let line: Piece[] = leading.length > 0 ? [{ text: leading }] : [];
  let column = textWidth(leading);
  let hasWord = false;
  let pending: Token | undefined = undefined;

  const closeLine = (): void => {
    // a line never ends in whitespace: the pending whitespace of a break is dropped before this runs, and any
    // which slipped in is trimmed so no line trails it
    while (line.length > 0) {
      const last = line[line.length - 1];
      const trimmed = last.text.replace(/[ \t]+$/, "");
      if (trimmed.length > 0) {
        line[line.length - 1] = { text: trimmed, nodeId: last.nodeId, type: last.type };
        break;
      }
      line.pop();
    }
    out.push(line);
  };

  const startContinuation = (): void => {
    line = [{ text: "\t".repeat(indent + 1) }];
    column = (indent + 1) * tabSize;
    hasWord = false;
    pending = undefined;
  };

  // tries to place a word on the current line, keeping its pending whitespace; false means it has to move on
  const place = (token: Token): boolean => {
    const wordWidth = textWidth(token.text);
    const pendingWidth = hasWord && pending !== undefined ? textWidth(pending.text) : 0;
    if (column + pendingWidth + wordWidth <= width) {
      if (hasWord && pending !== undefined) {
        line.push({ text: pending.text, nodeId: pending.nodeId, type: pending.type });
        column += pendingWidth;
      }
      line.push({ text: token.text, nodeId: token.nodeId, type: token.type });
      column += wordWidth;
      hasWord = true;
      pending = undefined;
      return true;
    }
    return false;
  };

  for (const token of tokens) {
    if (token.isWhitespace) {
      if (hasWord) pending = token;
      continue;
    }
    if (place(token)) continue;
    // the word does not fit: the pending whitespace is where the line broke, so it is dropped
    closeLine();
    startContinuation();
    if (place(token)) continue;
    // the word is longer than a whole line: split it, one chunk per continuation line
    const chunks = wrapWord(token.text, width - column);
    for (let i = 0; i < chunks.length; i++) {
      line.push({ text: chunks[i], nodeId: token.nodeId, type: token.type });
      column += textWidth(chunks[i]);
      hasWord = true;
      if (i < chunks.length - 1) {
        closeLine();
        startContinuation();
      }
    }
  }
  closeLine();
  return out;
};

// Re-flows the spans to lines of at most `width` characters -- the display text of the pane, not the text the
// identifier offsets in textIds were counted over, so the raw text is never touched. A line too long is broken
// before a word which would not fit, the whitespace at the break is dropped, and a continuation line is indented
// one tab further than the line it was split from. A word longer than a whole line is itself split, after a
// punctuation character when there is one. The pane measures `width` in characters of its own code face.
export const wrapSpans = (spans: TextSpan[], width: number): TextSpan[] => {
  if (!(width > 0)) return spans;
  const lines = toLines(spans).flatMap((line) => wrapLine(line, width));
  const wrapped: TextSpan[] = [];
  for (let i = 0; i < lines.length; i++) {
    wrapped.push(...lines[i]);
    if (i < lines.length - 1) wrapped.push({ text: "\n" });
  }
  return wrapped;
};
