import {
  canDelete,
  canEditSubmitted,
} from '~/features/event-participation/speaker-proposals/models/proposal-editability.ts';
import { EventSpeakerForProposal } from '~/features/event-participation/speaker-proposals/services/event-speaker-for-proposal.ts';
import { sendEmail } from '~/shared/emails/send-email.job.ts';
import ProposalConfirmedEmail from '~/shared/emails/templates/organizers/proposal-confirmed.email.tsx';
import ProposalDeclinedEmail from '~/shared/emails/templates/organizers/proposal-declined.email.tsx';
import { CfpNotOpenError, ForbiddenOperationError, ProposalNotFoundError } from '~/shared/errors.server.ts';
import { buildInvitationLink } from '~/shared/invitations/invitation-link.server.ts';
import { isCfpOpen } from '~/shared/models/cfp-state.ts';
import { getProposalRouteId } from '~/shared/models/proposal-route-id.ts';
import { getSpeakerProposalStatus } from '~/shared/models/speaker-proposal-status.ts';
import type { EventEmailNotificationsKeys } from '~/shared/types/events.types.ts';
import type { Languages } from '~/shared/types/proposals.types.ts';
import type { TalkSaveData, TracksSaveData } from '~/shared/types/speaker-talk.types.ts';
import { db } from '../../../../../prisma/db.server.ts';

export class SpeakerProposal {
  constructor(
    private userId: string,
    private proposalId: string,
  ) {}

  static for(userId: string, proposalId: string) {
    return new SpeakerProposal(userId, proposalId);
  }

  async get() {
    const proposal = await db.proposal.findFirst({
      where: { speakers: { some: { userId: this.userId } }, id: this.proposalId },
      include: {
        event: true,
        speakers: true,
        formats: true,
        categories: true,
        talk: true,
      },
    });

    if (!proposal) throw new ProposalNotFoundError();

    return {
      id: proposal.id,
      talkId: proposal.talkId,
      title: proposal.title,
      abstract: proposal.abstract,
      level: proposal.level,
      references: proposal.references,
      slidesUrl: proposal.slidesUrl,
      videoUrl: proposal.videoUrl,
      status: getSpeakerProposalStatus(proposal, isCfpOpen(proposal.event)),
      submittedAt: proposal.submittedAt,
      languages: proposal.languages as Languages,
      formats: proposal.formats.map(({ id, name, description, durationInMinutes }) => ({
        id,
        name,
        description,
        durationInMinutes,
      })),
      categories: proposal.categories.map(({ id, name, description }) => ({ id, name, description })),
      invitationLink: buildInvitationLink('proposal', proposal.invitationCode),
      isOwner: this.userId === proposal?.talk?.creatorId,
      canEditSubmitted: canEditSubmitted(proposal),
      canDelete: canDelete(proposal),
      speakers: proposal.speakers.map((speaker) => ({
        userId: speaker.userId,
        name: speaker.name,
        bio: speaker.bio,
        picture: speaker.picture,
        company: speaker.company,
        isCurrentUser: this.userId === speaker.userId,
      })),
    };
  }

  async update(data: TalkSaveData & TracksSaveData) {
    const proposal = await db.proposal.findFirst({
      where: { id: this.proposalId, speakers: { some: { userId: this.userId } } },
      include: { event: true },
    });
    if (!proposal) throw new ProposalNotFoundError();
    if (!canEditSubmitted(proposal)) throw new CfpNotOpenError();

    const { formats, categories, ...talk } = data;
    await db.proposal.update({
      where: { id: this.proposalId },
      data: {
        ...talk,
        formats: { set: [], connect: formats?.map((id) => ({ id })) },
        categories: { set: [], connect: categories?.map((id) => ({ id })) },
      },
    });

    if (proposal.talkId) {
      await db.talk.update({
        where: { id: proposal.talkId },
        data: talk,
      });
    }
  }

  async removeCoSpeaker(coSpeakerUserId: string) {
    if (coSpeakerUserId === this.userId) throw new ForbiddenOperationError();

    const proposal = await db.proposal.findFirst({
      where: { id: this.proposalId, speakers: { some: { userId: this.userId } } },
      select: {
        eventId: true,
        isDraft: true,
        event: { select: { type: true, cfpStart: true, cfpEnd: true, speakersCanEditAfterCfpClose: true } },
      },
    });
    if (!proposal) throw new ProposalNotFoundError();
    if (!canEditSubmitted(proposal)) throw new CfpNotOpenError();

    await EventSpeakerForProposal.for(proposal.eventId).removeSpeakerFromProposal(this.proposalId, coSpeakerUserId);
  }

  async delete() {
    const proposal = await db.proposal.findFirst({
      where: { id: this.proposalId, speakers: { some: { userId: this.userId } } },
      select: {
        isDraft: true,
        event: { select: { type: true, cfpStart: true, cfpEnd: true, speakersCanEditAfterCfpClose: true } },
      },
    });
    if (!proposal) throw new ProposalNotFoundError();
    if (!canDelete(proposal)) throw new CfpNotOpenError();

    await db.proposal.delete({ where: { id: this.proposalId } });
  }

  async confirm(participation: 'CONFIRMED' | 'DECLINED') {
    const proposal = await db.proposal.findFirst({
      where: { id: this.proposalId, speakers: { some: { userId: this.userId } } },
      include: { event: { include: { team: true } }, speakers: true },
    });
    if (!proposal) throw new ProposalNotFoundError();

    const result = await db.proposal.updateMany({
      where: {
        id: this.proposalId,
        deliberationStatus: 'ACCEPTED',
        publicationStatus: 'PUBLISHED',
        confirmationStatus: 'PENDING',
      },
      data: { confirmationStatus: participation },
    });

    if (result.count <= 0) return;

    if (!proposal.event.emailOrganizer) return;

    // send email to organizers
    const emailNotifications = proposal.event.emailNotifications as EventEmailNotificationsKeys;
    if (participation === 'CONFIRMED' && emailNotifications.includes('confirmed')) {
      await sendEmail.trigger(
        ProposalConfirmedEmail.buildPayload({
          event: proposal.event,
          proposal: { ...proposal, routeId: getProposalRouteId(proposal) },
        }),
      );
    } else if (participation === 'DECLINED' && emailNotifications.includes('declined')) {
      await sendEmail.trigger(
        ProposalDeclinedEmail.buildPayload({
          event: proposal.event,
          proposal: { ...proposal, routeId: getProposalRouteId(proposal) },
        }),
      );
    }
  }
}
