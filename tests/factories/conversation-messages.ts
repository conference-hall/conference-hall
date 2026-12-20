import { randParagraph } from '@ngneat/falso';
import { formatMention } from '../../app/shared/mentions/mentions.ts';
import { db } from '../../prisma/db.server.ts';
import type { Conversation, User } from '../../prisma/generated/client.ts';
import { ConversationMessageType, ConversationParticipantRole } from '../../prisma/generated/client.ts';
import type { ConversationMessageCreateInput } from '../../prisma/generated/models.ts';

type Trait = 'withReaction';

type FactoryOptions = {
  conversation: Conversation;
  sender?: User;
  role?: ConversationParticipantRole;
  mentions?: Array<User>;
  attributes?: Partial<ConversationMessageCreateInput>;
  traits?: Array<Trait>;
};

export const conversationMessageFactory = async (options: FactoryOptions) => {
  const {
    conversation,
    sender,
    role = ConversationParticipantRole.ORGANIZER,
    mentions = [],
    attributes = {},
    traits = [],
  } = options;

  if (sender) {
    await db.conversationParticipant.upsert({
      where: { conversationId_userId: { conversationId: conversation.id, userId: sender.id } },
      create: { conversationId: conversation.id, userId: sender.id, role },
      update: {},
    });
  }

  const defaultAttributes: ConversationMessageCreateInput = {
    conversation: { connect: { id: conversation.id } },
    sender: sender ? { connect: { id: sender.id } } : undefined,
    content: [...mentions.map(({ id, name }) => formatMention({ userId: id, name })), randParagraph()].join(' '),
    type: ConversationMessageType.TEXT,
  };

  const data = { ...defaultAttributes, ...attributes };
  const message = await db.conversationMessage.create({ data });

  if (mentions.length > 0) {
    await db.conversationParticipant.createMany({
      data: mentions.map(({ id }) => ({ conversationId: conversation.id, userId: id, role: 'ORGANIZER' as const })),
      skipDuplicates: true,
    });
    await db.conversationMention.createMany({
      data: mentions.map(({ id }) => ({ messageId: message.id, userId: id, createdAt: message.createdAt })),
    });
  }

  if (traits.includes('withReaction') && sender) {
    await db.conversationReaction.create({
      data: { code: 'tada', messageId: message.id, userId: sender.id },
    });
  }

  return message;
};
