import type { TeamRole } from '../authorization/types.ts';
import type { Mention } from '../mentions/mentions.ts';
import type { EmojiReaction } from './emojis.types.ts';

export const MESSAGE_MAX_LENGTH = 2000;

type MessageRole = 'SPEAKER' | 'ORGANIZER';

export type Message = {
  id: string;
  sender: {
    userId: string;
    name: string;
    picture: string | null;
    role?: MessageRole;
  };
  content: string;
  reactions: Array<EmojiReaction>;
  sentAt: Date;
  isNew?: boolean;
  mentions?: Array<Mention>;
  isNewMention?: boolean;
};

export type MentionableMember = {
  userId: string;
  name: string;
  picture: string | null;
  role: TeamRole;
};
