// A mention is stored inside the message content as `@[Name](userId)`.
const MENTION_PATTERN = /@\[([^[\]\n]{1,200})\]\(([\w-]{1,64})\)/g;

export type Mention = { userId: string; name: string };

// Position of a mention in the plain text of a message, where it reads `@Name`.
export type MentionRange = Mention & { start: number; end: number };

export type MentionSegment = { type: 'text'; text: string } | ({ type: 'mention' } & Mention);

export function formatMention({ userId, name }: Mention) {
  return `@[${toMentionName(name)}](${userId})`;
}

export function parseMentions(content: string): Array<MentionSegment> {
  const segments: Array<MentionSegment> = [];
  let index = 0;

  for (const match of content.matchAll(MENTION_PATTERN)) {
    if (match.index > index) segments.push({ type: 'text', text: content.slice(index, match.index) });
    segments.push({ type: 'mention', name: match[1], userId: match[2] });
    index = match.index + match[0].length;
  }

  if (index < content.length) segments.push({ type: 'text', text: content.slice(index) });
  return segments;
}

export function getMentionedUserIds(content: string) {
  const userIds = parseMentions(content).flatMap((segment) => (segment.type === 'mention' ? [segment.userId] : []));
  return [...new Set(userIds)];
}

// Rewrites every mention with the name of its user, and turns the mentions of any other user into plain text.
export function normalizeMentions(content: string, users: Array<Mention>) {
  return parseMentions(content)
    .map((segment) => {
      if (segment.type === 'text') return segment.text;
      const user = users.find(({ userId }) => userId === segment.userId);
      return user ? formatMention(user) : `@${segment.name}`;
    })
    .join('');
}

export function decodeMentions(content: string) {
  let text = '';
  const ranges: Array<MentionRange> = [];

  for (const segment of parseMentions(content)) {
    if (segment.type === 'text') {
      text += segment.text;
    } else {
      const start = text.length;
      text += `@${segment.name}`;
      ranges.push({ userId: segment.userId, name: segment.name, start, end: text.length });
    }
  }

  return { text, ranges };
}

export function encodeMentions(text: string, ranges: Array<MentionRange>) {
  let content = '';
  let index = 0;

  for (const range of ranges.toSorted((a, b) => a.start - b.start)) {
    content += text.slice(index, range.start) + formatMention(range);
    index = range.end;
  }

  return content + text.slice(index);
}

// Brackets delimit the name in the stored format, so a name cannot hold them.
export function toMentionName(name: string) {
  return (
    name
      .replace(/[[\]\s]+/g, ' ')
      .trim()
      .slice(0, 200) || 'Unknown'
  );
}
