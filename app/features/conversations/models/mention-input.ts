import type { MentionRange } from '~/shared/mentions/mentions.ts';
import type { MentionableMember } from '~/shared/types/conversation.types.ts';

export type MentionQuery = { start: number; text: string };

// The text typed after the `@` right before the caret, unless that `@` is part of a word or of an existing mention.
export function getMentionQuery(text: string, caret: number, ranges: Array<MentionRange>): MentionQuery | null {
  const match = /(?:^|[\s(])@([^@\n]{0,50})$/.exec(text.slice(0, caret));
  if (!match) return null;

  const start = caret - match[1].length - 1;
  if (ranges.some((range) => range.start === start)) return null;
  return { start, text: match[1] };
}

// Members having a word of their name that starts with the query, whatever the case and the accents.
export function filterMembers(members: Array<MentionableMember>, query: string) {
  const search = normalize(query);
  return members.filter(({ name }) => ` ${normalize(name)}`.includes(` ${search}`));
}

// Moves the mentions after an edit of the text. A mention whose own text was edited is no longer a mention.
export function updateMentionRanges(previous: string, next: string, ranges: Array<MentionRange>) {
  const maxPrefix = Math.min(previous.length, next.length);
  let prefix = 0;
  while (prefix < maxPrefix && previous[prefix] === next[prefix]) prefix++;

  const maxSuffix = maxPrefix - prefix;
  let suffix = 0;
  while (suffix < maxSuffix && previous.at(-1 - suffix) === next.at(-1 - suffix)) suffix++;

  const editEnd = previous.length - suffix;
  const offset = next.length - previous.length;

  return ranges.flatMap((range) => {
    if (range.end <= prefix) return [range];
    if (range.start >= editEnd) return [{ ...range, start: range.start + offset, end: range.end + offset }];
    return [];
  });
}

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}
