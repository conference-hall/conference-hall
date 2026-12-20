import type { AuthorizedEvent } from '~/shared/authorization/types.ts';
import { sendEmail } from '~/shared/emails/send-email.job.ts';
import CommentMentionEmail from '~/shared/emails/templates/organizers/comment-mention.email.tsx';
import { ForbiddenOperationError, ProposalNotFoundError } from '~/shared/errors.server.ts';
import { getMentionedUserIds, normalizeMentions, toMentionName } from '~/shared/mentions/mentions.ts';
import type { MentionableMember } from '~/shared/types/conversation.types.ts';
import type { EmojiReaction } from '~/shared/types/emojis.types.ts';
import type { DbTransaction } from '../../../../prisma/db.server.ts';
import { db } from '../../../../prisma/db.server.ts';
import type { ConversationType, ConversationReaction, User } from '../../../../prisma/generated/client.ts';
import type {
  ConversationMessageDeleteData,
  ConversationMessageReactData,
  ConversationMessageSaveData,
} from './conversation.schema.server.ts';

// The access strategy decides who may reach the proposal a conversation hangs off of.
// SPEAKER_OWNS_PROPOSAL: the actor must be one of the proposal's speakers.
// PROPOSAL_IN_EVENT: the proposal must belong to the actor's authorized event.
type AccessStrategy = 'SPEAKER_OWNS_PROPOSAL' | 'PROPOSAL_IN_EVENT';

// One policy descriptor per conversation context, resolved by a factory. It captures the axes
// that vary between contexts so the public methods stay context-agnostic.
type ConversationPolicy = {
  userId: string;
  role: 'ORGANIZER' | 'SPEAKER';
  type: ConversationType;
  proposalId: string;
  eventId: string | null; // known up-front for organizers, resolved from the proposal for speakers
  accessStrategy: AccessStrategy;
  availabilityGated: boolean; // whether the speakers-conversation toggle gates this context
  canManageConversations: boolean;
  mentionsTeamId: string | null; // team whose members can be mentioned, null when mentions are not supported
};

export class ConversationService {
  private policy: ConversationPolicy;

  private constructor(policy: ConversationPolicy) {
    this.policy = policy;
  }

  // Speaker viewing the speaker↔organizer thread on their own proposal.
  static forSpeaker(userId: string, proposalId: string) {
    return new ConversationService({
      userId,
      role: 'SPEAKER',
      type: 'PROPOSAL_SPEAKER_CONVERSATION',
      proposalId,
      eventId: null,
      accessStrategy: 'SPEAKER_OWNS_PROPOSAL',
      availabilityGated: true,
      canManageConversations: false,
      mentionsTeamId: null,
    });
  }

  // Organizer viewing the speaker↔organizer thread on a proposal of their event.
  static forOrganizer(authorizedEvent: AuthorizedEvent, proposalId: string) {
    return new ConversationService({
      userId: authorizedEvent.userId,
      role: 'ORGANIZER',
      type: 'PROPOSAL_SPEAKER_CONVERSATION',
      proposalId,
      eventId: authorizedEvent.event.id,
      accessStrategy: 'PROPOSAL_IN_EVENT',
      availabilityGated: true,
      canManageConversations: authorizedEvent.permissions.canManageConversations,
      mentionsTeamId: null,
    });
  }

  // Organizer-internal review-comments thread: never gated, never notifies the speaker.
  static forReviewComments(authorizedEvent: AuthorizedEvent, proposalId: string) {
    return new ConversationService({
      userId: authorizedEvent.userId,
      role: 'ORGANIZER',
      type: 'PROPOSAL_REVIEW_COMMENTS',
      proposalId,
      eventId: authorizedEvent.event.id,
      accessStrategy: 'PROPOSAL_IN_EVENT',
      availabilityGated: false,
      canManageConversations: authorizedEvent.permissions.canManageConversations,
      mentionsTeamId: authorizedEvent.teamId,
    });
  }

  async saveMessage({ id, message }: ConversationMessageSaveData) {
    const { eventId, speakersConversationEnabled } = await this.resolveProposal();
    this.assertWritable(speakersConversationEnabled);

    const { userId, role, type, proposalId, canManageConversations } = this.policy;

    const newMentions = await db.$transaction(async (tx) => {
      // Create conversation if it doesn't exist
      let conversation = await tx.conversation.findFirst({ where: { eventId, type, proposalId } });

      if (!conversation) {
        conversation = await tx.conversation.create({ data: { eventId, type, proposalId } });
      }

      // Add participant if not exists
      await tx.conversationParticipant.upsert({
        where: { conversationId_userId: { conversationId: conversation.id, userId } },
        create: { conversationId: conversation.id, userId, role },
        update: {},
      });

      if (id) {
        // Update message
        const current = await tx.conversationMessage.findFirst({
          where: { id, conversationId: conversation.id, senderId: canManageConversations ? undefined : userId },
          include: { mentions: { select: { userId: true } } },
        });
        if (!current) return null;

        const alreadyMentioned = current.mentions.map((mention) => mention.userId);
        const { content, mentioned } = await this.resolveMentions(tx, message, current.senderId, alreadyMentioned);
        await tx.conversationMessage.update({ data: { content }, where: { id } });
        return { content, userIds: await this.saveMentions(tx, conversation.id, id, mentioned) };
      }

      // Create message
      const { content, mentioned } = await this.resolveMentions(tx, message, userId);
      const created = await tx.conversationMessage.create({
        data: { conversationId: conversation.id, senderId: userId, content, type: 'TEXT' },
      });
      return { content, userIds: await this.saveMentions(tx, conversation.id, created.id, mentioned) };
    });

    if (newMentions && newMentions.userIds.length > 0) {
      await this.notifyMentionedUsers(newMentions.userIds, newMentions.content);
    }
  }

  // Team members that the current user can mention, whatever their role.
  async getMentionableMembers(): Promise<Array<MentionableMember>> {
    const { mentionsTeamId, userId } = this.policy;
    if (!mentionsTeamId) return [];

    const members = await db.teamMember.findMany({
      where: { teamId: mentionsTeamId, memberId: { not: userId }, member: { deletedAt: null } },
      select: { role: true, member: { select: { id: true, name: true, picture: true } } },
      orderBy: { member: { name: 'asc' } },
    });

    return members.map(({ role, member }) => ({
      userId: member.id,
      name: toMentionName(member.name),
      picture: member.picture,
      role,
    }));
  }

  async reactMessage({ id, code }: ConversationMessageReactData) {
    const { speakersConversationEnabled } = await this.resolveProposal();
    this.assertWritable(speakersConversationEnabled);

    const { userId } = this.policy;

    const existingReaction = await db.conversationReaction.findUnique({
      where: { messageId_userId_code: { userId, messageId: id, code } },
    });

    // delete
    if (existingReaction) {
      return db.conversationReaction.delete({
        where: { messageId_userId_code: { userId, messageId: id, code } },
      });
    }

    // create
    return db.conversationReaction.create({ data: { userId, messageId: id, code } });
  }

  async deleteMessage({ id }: ConversationMessageDeleteData) {
    const { speakersConversationEnabled } = await this.resolveProposal();
    this.assertWritable(speakersConversationEnabled);

    const { userId, canManageConversations } = this.policy;
    await db.conversationMessage.deleteMany({ where: { id, senderId: canManageConversations ? undefined : userId } });
  }

  async getConversation() {
    const { eventId, speakersConversationEnabled } = await this.resolveProposal();
    if (this.policy.availabilityGated && !speakersConversationEnabled) return [];

    const { userId, role, type, proposalId } = this.policy;

    // Get conversation
    const conversation = await db.conversation.findFirst({
      where: { type, proposalId, event: { id: eventId } },
      include: {
        participants: { include: { user: true } },
        messages: {
          include: { reactions: true, mentions: { include: { user: { select: { name: true } } } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) return [];

    // Read previous lastSeenAt before updating it
    const currentParticipant = conversation.participants.find((p) => p.userId === userId);
    const previousLastSeenAt = currentParticipant?.lastSeenAt;

    // Track read state: upsert participant with lastSeenAt
    await db.conversationParticipant.upsert({
      where: { conversationId_userId: { conversationId: conversation.id, userId } },
      create: { conversationId: conversation.id, userId, role, lastSeenAt: new Date() },
      update: { lastSeenAt: new Date() },
    });

    const users = conversation.participants.map((participant) => participant.user);

    return (
      conversation?.messages.map((message) => {
        const participant = conversation.participants.find((p) => p.userId === message.senderId);
        const isNew = !previousLastSeenAt || message.createdAt > previousLastSeenAt;
        // A mention has its own date: editing a message the user has already seen can add one.
        const isNewMention = message.mentions.some(
          (mention) => mention.userId === userId && (!previousLastSeenAt || mention.createdAt > previousLastSeenAt),
        );
        return {
          id: message.id,
          sender: {
            userId: participant?.user?.id || '',
            name: participant?.user?.name || 'System',
            picture: participant?.user?.picture || null,
            role: participant?.role,
          },
          content: message.content,
          reactions: this.mapReactions(message.reactions, users, userId),
          sentAt: message.createdAt,
          isNew: isNew && message.senderId !== userId,
          mentions: message.mentions.map(({ userId, user }) => ({ userId, name: toMentionName(user.name) })),
          isNewMention,
        };
      }) || []
    );
  }

  // The single access step: guards (throws when the actor may not reach the proposal) and resolves
  // the proposal's event id and speaker-conversation availability flag, shared by every method.
  private async resolveProposal() {
    const { proposalId, accessStrategy, userId, eventId } = this.policy;

    const where =
      accessStrategy === 'SPEAKER_OWNS_PROPOSAL'
        ? { id: proposalId, speakers: { some: { userId } } }
        : { id: proposalId, eventId: eventId ?? undefined };

    const proposal = await db.proposal.findFirst({
      where,
      select: { eventId: true, event: { select: { speakersConversationEnabled: true } } },
    });

    if (!proposal) throw new ProposalNotFoundError();

    return { eventId: proposal.eventId, speakersConversationEnabled: proposal.event.speakersConversationEnabled };
  }

  // Writes to a gated context are rejected when the event has speaker conversations disabled.
  private assertWritable(speakersConversationEnabled: boolean) {
    if (this.policy.availabilityGated && !speakersConversationEnabled) {
      throw new ForbiddenOperationError();
    }
  }

  // Keeps the mentions of team members and of users already mentioned in the message, who may have left the team
  // since. The sender is never mentioned, and neither is an editor adding their own name. Others become plain text.
  private async resolveMentions(
    tx: DbTransaction,
    message: string,
    senderId: string | null,
    alreadyMentioned: Array<string> = [],
  ) {
    const { mentionsTeamId, userId } = this.policy;
    if (!mentionsTeamId) return { content: message, mentioned: [] };

    const requested = getMentionedUserIds(message).filter(
      (id) => id !== senderId && (id !== userId || alreadyMentioned.includes(id)),
    );
    const users = await tx.user.findMany({
      where: {
        id: { in: requested },
        OR: [{ id: { in: alreadyMentioned } }, { deletedAt: null, teams: { some: { teamId: mentionsTeamId } } }],
      },
      select: { id: true, name: true },
    });

    return {
      content: normalizeMentions(
        message,
        users.map(({ id, name }) => ({ userId: id, name })),
      ),
      mentioned: users.map(({ id }) => id),
    };
  }

  // Aligns the stored mentions of a message with the given users and returns the newly mentioned ones. Only rows that
  // are really inserted are returned, so concurrent saves cannot notify the same user twice.
  private async saveMentions(tx: DbTransaction, conversationId: string, messageId: string, userIds: Array<string>) {
    const { mentionsTeamId, role } = this.policy;
    if (!mentionsTeamId) return [];

    await tx.conversationMention.deleteMany({ where: { messageId, userId: { notIn: userIds } } });
    if (userIds.length === 0) return [];

    const created = await tx.conversationMention.createManyAndReturn({
      data: userIds.map((userId) => ({ messageId, userId })),
      select: { userId: true },
      skipDuplicates: true,
    });

    // Mentioned users join the conversation, so they also see its unread messages.
    await tx.conversationParticipant.createMany({
      data: created.map(({ userId }) => ({ conversationId, userId, role })),
      skipDuplicates: true,
    });

    return created.map(({ userId }) => userId);
  }

  private async notifyMentionedUsers(userIds: Array<string>, comment: string) {
    const { userId, proposalId } = this.policy;

    const [author, users, proposal] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
      db.user.findMany({ where: { id: { in: userIds } }, select: { email: true, locale: true } }),
      db.proposal.findUniqueOrThrow({
        where: { id: proposalId },
        select: {
          id: true,
          routeId: true,
          title: true,
          speakers: { select: { name: true }, orderBy: { name: 'asc' } },
          event: {
            select: {
              slug: true,
              name: true,
              logo: true,
              displayProposalsSpeakers: true,
              team: { select: { slug: true } },
            },
          },
        },
      }),
    ]);

    const { displayProposalsSpeakers, ...event } = proposal.event;
    const { id, routeId, title } = proposal;
    const speakers = displayProposalsSpeakers ? proposal.speakers : [];

    await Promise.all(
      users.map(({ email, locale }) =>
        sendEmail.trigger(
          CommentMentionEmail.buildPayload(
            { event, proposal: { id, routeId, title, speakers }, author, comment, recipient: { email } },
            locale,
          ),
        ),
      ),
    );
  }

  private mapReactions(
    reactions: Array<ConversationReaction>,
    users: Array<User>,
    currentUserId: string,
  ): Array<EmojiReaction> {
    return Object.values(
      reactions.reduce(
        (acc, reaction) => {
          if (!acc[reaction.code]) {
            acc[reaction.code] = {
              code: reaction.code,
              reacted: false,
              reactedBy: [],
              minDate: reaction.reactedAt,
            };
          }
          if (reaction.userId === currentUserId) {
            acc[reaction.code].reacted = true;
          }
          const reactedBy = users.find((user) => user.id === reaction.userId);
          acc[reaction.code].reactedBy.push({
            userId: reaction.userId,
            name: reactedBy?.name || 'Unknown',
          });
          if (reaction.reactedAt < acc[reaction.code].minDate) {
            acc[reaction.code].minDate = reaction.reactedAt;
          }
          return acc;
        },
        {} as Record<string, EmojiReaction & { minDate: Date }>,
      ),
    )
      .toSorted((a, b) => a.minDate.getTime() - b.minDate.getTime())
      .map(({ code, reacted, reactedBy }) => ({ code, reacted, reactedBy }));
  }
}
