import { nodeIdToText, type AnyNodeType, type TextId } from "backend-ui";

// One run of the decompiled text, cut where a textId marks an identifier: the plain text between the marked runs,
// or a marked run itself, which carries the node its text names and the node's kind. The nodeId and type are the
// attributes the pane draws on the run -- the nodeId for the click which will come, the type because it is what
// colours the run for now
export type TextSpan = { text: string; nodeId?: string; type?: AnyNodeType };

// Splits the text as the backend marked it: every textId becomes a run of its own, with the text before, between
// and after kept as runs of their own, so the text is unaltered -- the offsets were counted over it. The ids
// arrive in order, but the pane does not trust that, so they are sorted; an id which falls wholly inside an
// earlier one is dropped, since the earlier one drew that text already.
export const textToSpans = (asText: string, textIds: TextId[]): TextSpan[] => {
  const spans: TextSpan[] = [];
  let cursor = 0;
  for (const id of [...textIds].sort((a, b) => a.start - b.start)) {
    if (id.end <= cursor) continue;
    const start = Math.max(id.start, cursor);
    if (start > cursor) spans.push({ text: asText.slice(cursor, start) });
    spans.push({ text: asText.slice(start, id.end), nodeId: nodeIdToText(id.nodeId), type: id.type });
    cursor = id.end;
  }
  if (cursor < asText.length) spans.push({ text: asText.slice(cursor) });
  return spans;
};
