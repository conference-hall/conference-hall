import { TalkNotFoundError } from '~/shared/errors.server.ts';
import { buildInvitationLink } from '~/shared/invitations/invitation-link.server.ts';
import { isCfpOpen } from '~/shared/models/cfp-state.ts';
import { getSpeakerProposalStatus } from '~/shared/models/speaker-proposal-status.ts';
import { resolveStorageUrl } from '~/shared/storage/storage-utils.ts';
import type { Languages } from '~/shared/types/proposals.types.ts';
import type { TalkSaveData } from '~/shared/types/speaker-talk.types.ts';
import { db } from '../../../../../prisma/db.server.ts';

export class SpeakerTalk {
  constructor(
    private userId: string,
    private talkId: string,
  ) {}

  static for(speakerId: string, talkId: string) {
    return new SpeakerTalk(speakerId, talkId);
  }

  async get() {
    const talk = await db.talk.findFirst({
      where: {
        speakers: { some: { id: this.userId } },
        id: this.talkId,
      },
      include: {
        speakers: true,
        proposals: {
          where: { speakers: { some: { userId: this.userId } } },
          include: { event: true },
        },
      },
    });
    if (!talk) throw new TalkNotFoundError();

    return {
      id: talk.id,
      title: talk.title,
      abstract: talk.abstract,
      level: talk.level,
      languages: (talk.languages || []) as Languages,
      references: talk.references,
      slidesUrl: talk.slidesUrl,
      videoUrl: talk.videoUrl,
      archived: talk.archived,
      createdAt: talk.createdAt,
      isOwner: this.userId === talk.creatorId,
      speakers: talk.speakers
        .map((user) => ({
          userId: user.id,
          name: user.name,
          picture: user.picture,
          company: user.company,
          bio: user.bio,
          isOwner: user.id === talk.creatorId,
          isCurrentUser: user.id === this.userId,
        }))
        .toSorted((a, b) => (a.isOwner ? -1 : 0) - (b.isOwner ? -1 : 0)),
      submissions: talk.proposals
        .map((proposal) => ({
          slug: proposal.event.slug,
          name: proposal.event.name,
          logoUrl: resolveStorageUrl(proposal.event.logo),
          proposalId: proposal.id,
          proposalStatus: getSpeakerProposalStatus(proposal, isCfpOpen(proposal.event)),
          createdAt: proposal.createdAt,
        }))
        .toSorted((a, b) => (a.createdAt > b.createdAt ? -1 : 1)),
      invitationLink: buildInvitationLink('talk', talk.invitationCode),
    };
  }

  async update(data: TalkSaveData) {
    const exists = await this.allowed(this.talkId);
    if (!exists) throw new TalkNotFoundError();

    return db.talk.update({ where: { id: this.talkId }, data, include: { speakers: true } });
  }

  async archive() {
    const exists = await this.allowed(this.talkId);
    if (!exists) throw new TalkNotFoundError();

    return db.talk.update({ where: { id: this.talkId }, data: { archived: true } });
  }

  async restore() {
    const exits = await this.allowed(this.talkId);
    if (!exits) throw new TalkNotFoundError();

    return db.talk.update({ where: { id: this.talkId }, data: { archived: false } });
  }

  async removeCoSpeaker(coSpeakerId: string) {
    const exits = await this.allowed(this.talkId);
    if (!exits) throw new TalkNotFoundError();

    await db.talk.update({
      where: { id: this.talkId },
      data: { speakers: { disconnect: { id: coSpeakerId } } },
    });
  }

  async isSubmittedTo(eventSlug: string) {
    const count = await db.proposal.count({
      where: {
        talk: { id: this.talkId },
        event: { slug: eventSlug },
        speakers: { some: { userId: this.userId } },
        isDraft: false,
      },
    });
    return count > 0;
  }

  private async allowed(talkId: string) {
    const count = await db.talk.count({ where: { id: talkId, speakers: { some: { id: this.userId } } } });
    return count > 0;
  }
}
