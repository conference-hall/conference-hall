import { isCfpOpen } from '~/shared/models/cfp-state.ts';
import { getSpeakerProposalStatus } from '~/shared/models/speaker-proposal-status.ts';
import { db } from '../../../../../prisma/db.server.ts';

export class SpeakerProposals {
  constructor(
    private speakerId: string,
    private eventSlug: string,
  ) {}

  static for(speakerId: string, eventSlug: string) {
    return new SpeakerProposals(speakerId, eventSlug);
  }

  async count() {
    return db.proposal.count({
      where: {
        event: { slug: this.eventSlug },
        speakers: { some: { userId: this.speakerId } },
        isDraft: false,
      },
    });
  }

  async list() {
    const proposals = await db.proposal.findMany({
      where: {
        speakers: { some: { userId: this.speakerId } },
        event: { slug: this.eventSlug },
      },
      include: { speakers: true, event: true },
      orderBy: { createdAt: 'desc' },
    });

    return proposals.map((proposal) => ({
      id: proposal.id,
      title: proposal.title,
      talkId: proposal.talkId,
      status: getSpeakerProposalStatus(proposal, isCfpOpen(proposal.event)),
      createdAt: proposal.createdAt,
      speakers: proposal.speakers.map((speaker) => ({
        name: speaker.name,
        picture: speaker.picture,
      })),
    }));
  }

  async drafts() {
    const drafts = await db.proposal.findMany({
      include: { speakers: true },
      where: {
        event: { slug: this.eventSlug },
        speakers: { some: { userId: this.speakerId } },
        isDraft: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return drafts.map((draft) => ({
      id: draft.talkId!,
      title: draft.title,
      speakers: draft.speakers.map((speaker) => ({
        name: speaker.name,
        picture: speaker.picture,
      })),
    }));
  }
}
