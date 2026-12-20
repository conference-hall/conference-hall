import { cx } from 'class-variance-authority';
import { Text } from '~/design-system/typography.tsx';
import { type Mention, parseMentions } from '~/shared/mentions/mentions.ts';

type Props = { content: string; mentions?: Array<Mention>; currentUserId?: string };

export function MessageContent({ content, mentions = [], currentUserId }: Props) {
  return (
    <Text className="wrap-break-word whitespace-pre-line">
      {mentions.length > 0 ? renderMentions(content, mentions, currentUserId) : content}
    </Text>
  );
}

function renderMentions(content: string, mentions: Array<Mention>, currentUserId?: string) {
  return parseMentions(content).map((segment, index) => {
    if (segment.type === 'text') return segment.text;

    const mention = mentions.find(({ userId }) => userId === segment.userId);
    if (!mention) return `@${segment.name}`;

    return (
      <span
        key={index}
        className={cx(
          'font-semibold',
          mention.userId === currentUserId ? 'rounded-sm bg-indigo-100 px-1 text-indigo-700' : 'text-indigo-600',
        )}
      >
        @{mention.name}
      </span>
    );
  });
}
