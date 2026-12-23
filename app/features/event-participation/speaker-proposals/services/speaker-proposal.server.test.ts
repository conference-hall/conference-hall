import { eventCategoryFactory } from 'tests/factories/categories.ts';
import { eventFactory } from 'tests/factories/events.ts';
import { eventFormatFactory } from 'tests/factories/formats.ts';
import { proposalFactory } from 'tests/factories/proposals.ts';
import { submissionPassFactory } from 'tests/factories/submission-passes.ts';
import { talkFactory } from 'tests/factories/talks.ts';
import { userFactory } from 'tests/factories/users.ts';
import { sendEmail } from '~/shared/emails/send-email.job.ts';
import { CfpNotOpenError, ForbiddenOperationError, ProposalNotFoundError } from '~/shared/errors.server.ts';
import { SpeakerProposalStatus } from '~/shared/models/speaker-proposal-status.ts';
import { db } from '../../../../../prisma/db.server.ts';
import { getSharedServerEnv } from '../../../../../servers/environment.server.ts';
import { SpeakerProposal } from './speaker-proposal.server.ts';

const { APP_URL } = getSharedServerEnv();

describe('SpeakerProposal', () => {
  describe('#get', () => {
    it('returns an event proposal submitted by the user', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const format = await eventFormatFactory({ event });
      const category = await eventCategoryFactory({ event });

      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk, formats: [format], categories: [category] });

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();

      expect(result).toEqual({
        id: proposal.id,
        talkId: proposal.talkId,
        title: proposal.title,
        abstract: proposal.abstract,
        references: proposal.references,
        slidesUrl: proposal.slidesUrl,
        videoUrl: proposal.videoUrl,
        level: proposal.level,
        submittedAt: proposal.submittedAt,
        languages: proposal.languages,
        invitationLink: `${APP_URL}/invite/proposal/${proposal.invitationCode}`,
        status: SpeakerProposalStatus.Submitted,
        formats: [
          {
            id: format.id,
            name: format.name,
            description: format.description,
            durationInMinutes: format.durationInMinutes,
          },
        ],
        categories: [{ id: category.id, name: category.name, description: category.description }],
        isOwner: true,
        canEditSubmitted: true,
        canDelete: true,
        speakers: [
          {
            userId: speaker.id,
            name: speaker.name,
            bio: speaker.bio,
            picture: speaker.picture,
            company: speaker.company,
            isCurrentUser: true,
          },
        ],
      });
    });

    it('allows editing but not deletion of a submitted proposal when CFP is not open and speakers can edit after CFP close', async () => {
      const event = await eventFactory({
        traits: ['conference-cfp-past'],
        attributes: { speakersCanEditAfterCfpClose: true },
      });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();

      expect(result.canEditSubmitted).toBe(true);
      expect(result.canDelete).toBe(false);
    });

    it('denies editing and deletion of a submitted proposal when CFP is not open', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-past'] });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();

      expect(result.canEditSubmitted).toBe(false);
      expect(result.canDelete).toBe(false);
    });

    it('throws an error when the proposal does not exist', async () => {
      const speaker = await userFactory();

      const speakerProposal = SpeakerProposal.for(speaker.id, 'XXX');
      await expect(speakerProposal.get()).rejects.toThrow(ProposalNotFoundError);
    });

    it('throws an error when the proposal does not belong to the user', async () => {
      const event = await eventFactory();
      const speaker = await userFactory();
      const otherSpeaker = await userFactory();
      const talk = await talkFactory({ speakers: [otherSpeaker] });
      const proposal = await proposalFactory({ event, talk });

      const speakerProposal = SpeakerProposal.for(speaker.id, proposal.id);
      await expect(speakerProposal.get()).rejects.toThrow(ProposalNotFoundError);
    });
  });

  describe('#update', () => {
    it('updates the proposal and the related talk', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const format = await eventFormatFactory({ event });
      const category = await eventCategoryFactory({ event });

      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await SpeakerProposal.for(speaker.id, proposal.id).update({
        title: 'Title changed',
        abstract: 'Abstract changes',
        level: 'INTERMEDIATE',
        languages: ['be'],
        references: 'Reference changed',
        slidesUrl: 'https://noti.st/jane/deck',
        videoUrl: null,
        formats: [format.id],
        categories: [category.id],
      });

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();

      expect(result.title).toEqual('Title changed');
      expect(result.abstract).toEqual('Abstract changes');
      expect(result.level).toEqual('INTERMEDIATE');
      expect(result.languages).toEqual(['be']);
      expect(result.references).toEqual('Reference changed');
      expect(result.slidesUrl).toEqual('https://noti.st/jane/deck');
      expect(result.videoUrl).toBeNull();
      expect(result.formats[0].id).toEqual(format.id);
      expect(result.categories[0].id).toEqual(category.id);
    });

    it('throws an error when CFP is not open', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-past'] });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(
        SpeakerProposal.for(speaker.id, proposal.id).update({
          title: 'change',
          abstract: 'change',
          level: null,
          languages: ['fr'],
          references: '',
          slidesUrl: null,
          videoUrl: null,
          formats: [],
          categories: [],
        }),
      ).rejects.toThrow(CfpNotOpenError);
    });

    it('updates the proposal when CFP is not open and speakers can edit after CFP close', async () => {
      const event = await eventFactory({
        traits: ['conference-cfp-past'],
        attributes: { speakersCanEditAfterCfpClose: true },
      });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({
        event,
        talk,
        attributes: { deliberationStatus: 'REJECTED', publicationStatus: 'PUBLISHED' },
      });

      await SpeakerProposal.for(speaker.id, proposal.id).update({
        title: 'Title changed',
        abstract: 'change',
        level: null,
        languages: ['fr'],
        references: '',
        slidesUrl: null,
        videoUrl: null,
        formats: [],
        categories: [],
      });

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();
      expect(result.title).toEqual('Title changed');
    });

    it('throws an error when the proposal is a draft and CFP is not open', async () => {
      const event = await eventFactory({
        traits: ['conference-cfp-past'],
        attributes: { speakersCanEditAfterCfpClose: true },
      });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk, traits: ['draft'] });

      await expect(
        SpeakerProposal.for(speaker.id, proposal.id).update({
          title: 'change',
          abstract: 'change',
          level: null,
          languages: ['fr'],
          references: '',
          slidesUrl: null,
          videoUrl: null,
          formats: [],
          categories: [],
        }),
      ).rejects.toThrow(CfpNotOpenError);
    });

    it('throws an error when a pass holder updates a submitted proposal while CFP is not open', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-past'] });
      const speaker = await userFactory();
      await submissionPassFactory({ event, user: speaker });
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(
        SpeakerProposal.for(speaker.id, proposal.id).update({
          title: 'change',
          abstract: 'change',
          level: null,
          languages: ['fr'],
          references: '',
          slidesUrl: null,
          videoUrl: null,
          formats: [],
          categories: [],
        }),
      ).rejects.toThrow(CfpNotOpenError);
    });

    it('throws an error when proposal not found', async () => {
      const speaker = await userFactory();

      await expect(
        SpeakerProposal.for(speaker.id, 'XXX').update({
          title: 'change',
          abstract: 'change',
          level: null,
          languages: ['fr'],
          references: '',
          slidesUrl: null,
          videoUrl: null,
          formats: [],
          categories: [],
        }),
      ).rejects.toThrow(ProposalNotFoundError);
    });

    it('throws an error when proposal does not belong to user', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const speaker = await userFactory();
      const otherSpeaker = await userFactory();
      const talk = await talkFactory({ speakers: [otherSpeaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(
        SpeakerProposal.for(speaker.id, proposal.id).update({
          title: 'change',
          abstract: 'change',
          level: null,
          languages: ['fr'],
          references: '',
          slidesUrl: null,
          videoUrl: null,
          formats: [],
          categories: [],
        }),
      ).rejects.toThrow(ProposalNotFoundError);
    });
  });

  describe('#removeCoSpeaker', () => {
    it('throws an error when the speaker removes themselves', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(SpeakerProposal.for(speaker.id, proposal.id).removeCoSpeaker(speaker.id)).rejects.toThrow(
        ForbiddenOperationError,
      );

      const result = await db.proposal.findUnique({ where: { id: proposal.id }, include: { speakers: true } });
      expect(result?.speakers.map(({ userId }) => userId)).toEqual([speaker.id]);
    });

    it('removes a cospeaker from the proposal', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const speaker = await userFactory();
      const cospeaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker, cospeaker] });
      const proposal = await proposalFactory({ event, talk });

      await SpeakerProposal.for(speaker.id, proposal.id).removeCoSpeaker(cospeaker.id);

      const proposalUpdated = await db.proposal.findUnique({
        where: { id: proposal.id },
        include: { speakers: true },
      });

      const speakers = proposalUpdated?.speakers.map(({ userId }) => userId);
      expect(speakers?.length).toBe(1);
      expect(speakers).toContain(speaker.id);
    });

    it('removes a cospeaker when CFP is not open and speakers can edit after CFP close', async () => {
      const event = await eventFactory({
        traits: ['conference-cfp-past'],
        attributes: { speakersCanEditAfterCfpClose: true },
      });
      const speaker = await userFactory();
      const cospeaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker, cospeaker] });
      const proposal = await proposalFactory({ event, talk });

      await SpeakerProposal.for(speaker.id, proposal.id).removeCoSpeaker(cospeaker.id);

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();
      expect(result.speakers.map(({ userId }) => userId)).toEqual([speaker.id]);
    });

    it('throws an error when CFP is not open', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-past'] });
      const speaker = await userFactory();
      const cospeaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker, cospeaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(SpeakerProposal.for(speaker.id, proposal.id).removeCoSpeaker(cospeaker.id)).rejects.toThrow(
        CfpNotOpenError,
      );
    });

    it('throws an error when proposal doesnt belong to the speaker', async () => {
      const event = await eventFactory();
      const speaker = await userFactory();
      const cospeaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker, cospeaker] });
      const proposal = await proposalFactory({ event, talk });

      const updater = await userFactory();
      await expect(SpeakerProposal.for(updater.id, proposal.id).removeCoSpeaker(cospeaker.id)).rejects.toThrow(
        ProposalNotFoundError,
      );
    });

    it('throws an error when proposal not found', async () => {
      const speaker = await userFactory();
      const cospeaker = await userFactory();
      await expect(SpeakerProposal.for(speaker.id, 'XXX').removeCoSpeaker(cospeaker.id)).rejects.toThrow(
        ProposalNotFoundError,
      );
    });
  });

  describe('#delete', () => {
    it('deletes a submitted proposal when CFP is open', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await SpeakerProposal.for(speaker.id, proposal.id).delete();

      await expect(SpeakerProposal.for(speaker.id, proposal.id).get()).rejects.toThrow(ProposalNotFoundError);
    });

    it('deletes a draft proposal when CFP is not open', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-past'] });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk, traits: ['draft'] });

      await SpeakerProposal.for(speaker.id, proposal.id).delete();

      await expect(SpeakerProposal.for(speaker.id, proposal.id).get()).rejects.toThrow(ProposalNotFoundError);
    });

    it('throws an error when deleting a submitted proposal while CFP is not open, even if speakers can edit after CFP close', async () => {
      const event = await eventFactory({
        traits: ['conference-cfp-past'],
        attributes: { speakersCanEditAfterCfpClose: true },
      });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(SpeakerProposal.for(speaker.id, proposal.id).delete()).rejects.toThrow(CfpNotOpenError);

      const result = await SpeakerProposal.for(speaker.id, proposal.id).get();
      expect(result.id).toEqual(proposal.id);
    });

    it('throws an error when proposal does not belong to user', async () => {
      const event = await eventFactory({ traits: ['conference-cfp-open'] });
      const speaker = await userFactory();
      const otherSpeaker = await userFactory();
      const talk = await talkFactory({ speakers: [otherSpeaker] });
      const proposal = await proposalFactory({ event, talk });

      await expect(SpeakerProposal.for(speaker.id, proposal.id).delete()).rejects.toThrow(ProposalNotFoundError);

      const result = await SpeakerProposal.for(otherSpeaker.id, proposal.id).get();
      expect(result.id).toEqual(proposal.id);
    });
  });

  describe('#confirm', () => {
    it('confirms a proposal', async () => {
      const event = await eventFactory({
        attributes: { name: 'Event 1', emailOrganizer: 'ben@email.com', emailNotifications: ['confirmed'] },
      });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk, traits: ['accepted-published'] });

      await SpeakerProposal.for(speaker.id, proposal.id).confirm('CONFIRMED');

      const proposalUpdated = await db.proposal.findUnique({
        where: { id: proposal.id },
      });

      expect(proposalUpdated?.confirmationStatus).toBe('CONFIRMED');

      expect(sendEmail.trigger).toHaveBeenCalledWith(
        expect.objectContaining({
          template: 'organizers-proposal-confirmed',
          to: [event.emailOrganizer],
          data: expect.objectContaining({ proposal: expect.objectContaining({ routeId: '1' }) }),
        }),
      );
    });

    it('declines a proposal', async () => {
      const event = await eventFactory({
        attributes: { name: 'Event 1', emailOrganizer: 'ben@email.com', emailNotifications: ['declined'] },
      });
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk, traits: ['accepted-published'] });

      await SpeakerProposal.for(speaker.id, proposal.id).confirm('DECLINED');

      const proposalUpdated = await db.proposal.findUnique({
        where: { id: proposal.id },
      });

      expect(proposalUpdated?.confirmationStatus).toBe('DECLINED');

      expect(sendEmail.trigger).toHaveBeenCalledWith(
        expect.objectContaining({
          template: 'organizers-proposal-declined',
          to: [event.emailOrganizer],
          data: expect.objectContaining({ proposal: expect.objectContaining({ routeId: '1' }) }),
        }),
      );
    });

    it('cannot confirm or declined a not accepted proposal', async () => {
      const event = await eventFactory();
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk });

      await SpeakerProposal.for(speaker.id, proposal.id).confirm('CONFIRMED');

      const proposalUpdated = await db.proposal.findUnique({
        where: { id: proposal.id },
      });

      expect(proposalUpdated?.confirmationStatus).toBeNull();
    });

    it('cannot confirm or declined a not published proposal', async () => {
      const event = await eventFactory();
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal = await proposalFactory({ event, talk, traits: ['accepted'] });

      await SpeakerProposal.for(speaker.id, proposal.id).confirm('CONFIRMED');

      const proposalUpdated = await db.proposal.findUnique({
        where: { id: proposal.id },
      });

      expect(proposalUpdated?.confirmationStatus).toBeNull();
    });

    it('throws an error when proposal not found', async () => {
      const speaker = await userFactory();
      await expect(SpeakerProposal.for(speaker.id, 'XXX').confirm('CONFIRMED')).rejects.toThrow(ProposalNotFoundError);
    });
  });
});
