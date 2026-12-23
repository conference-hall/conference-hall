import { eventFactory } from 'tests/factories/events.ts';
import { proposalFactory } from 'tests/factories/proposals.ts';
import { talkFactory } from 'tests/factories/talks.ts';
import { userFactory } from 'tests/factories/users.ts';
import { TalkNotFoundError } from '~/shared/errors.server.ts';
import { SpeakerProposalStatus } from '~/shared/models/speaker-proposal-status.ts';
import { resolveStorageUrl } from '~/shared/storage/storage-utils.ts';
import { db } from '../../../../../prisma/db.server.ts';
import type { User } from '../../../../../prisma/generated/client.ts';
import { getSharedServerEnv } from '../../../../../servers/environment.server.ts';
import { SpeakerTalk } from './speaker-talk.server.ts';

const { APP_URL } = getSharedServerEnv();

describe('SpeakerTalk', () => {
  let speakerUser: User;

  beforeEach(async () => {
    speakerUser = await userFactory();
  });

  describe('#get', () => {
    it('returns speaker talk', async () => {
      const talk = await talkFactory({ speakers: [speakerUser], traits: ['with-links'] });

      const result = await SpeakerTalk.for(speakerUser.id, talk.id).get();

      expect(result).toEqual({
        id: talk.id,
        title: talk.title,
        abstract: talk.abstract,
        level: talk.level,
        languages: talk.languages,
        references: talk.references,
        slidesUrl: talk.slidesUrl,
        videoUrl: talk.videoUrl,
        archived: talk.archived,
        createdAt: talk.createdAt,
        invitationLink: `${APP_URL}/invite/talk/${talk.invitationCode}`,
        isOwner: true,
        speakers: [
          {
            userId: speakerUser.id,
            name: speakerUser.name,
            bio: speakerUser.bio,
            picture: speakerUser.picture,
            company: speakerUser.company,
            isOwner: true,
            isCurrentUser: true,
          },
        ],
        submissions: [],
      });
    });

    it('returns cospeaker talk', async () => {
      const ownerUser = await userFactory();
      await talkFactory({ speakers: [ownerUser] });
      const talk = await talkFactory({ speakers: [ownerUser, speakerUser] });

      const result = await SpeakerTalk.for(speakerUser.id, talk.id).get();

      expect(result.id).toBe(talk.id);
      expect(result.isOwner).toBe(false);
      expect(result.speakers).toEqual([
        {
          userId: ownerUser.id,
          name: ownerUser.name,
          bio: ownerUser.bio,
          picture: ownerUser.picture,
          company: ownerUser.company,
          isOwner: true,
          isCurrentUser: false,
        },
        {
          userId: speakerUser.id,
          name: speakerUser.name,
          bio: speakerUser.bio,
          picture: speakerUser.picture,
          company: speakerUser.company,
          isOwner: false,
          isCurrentUser: true,
        },
      ]);
    });

    it("returns talk's proposals submitted by the speaker", async () => {
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const proposal1 = await proposalFactory({ talk, event: await eventFactory() });
      const proposal2 = await proposalFactory({ talk, event: await eventFactory() });
      await proposalFactory({ talk, speakers: [], event: await eventFactory() });

      const result = await SpeakerTalk.for(speaker.id, talk.id).get();

      expect(result.submissions.length).toBe(2);
      expect(result.submissions).toEqual([
        {
          name: proposal2.event.name,
          slug: proposal2.event.slug,
          proposalId: proposal2.id,
          logoUrl: resolveStorageUrl(proposal2.event.logo),
          proposalStatus: SpeakerProposalStatus.DeliberationPending,
          createdAt: proposal2.createdAt,
        },
        {
          name: proposal1.event.name,
          slug: proposal1.event.slug,
          proposalId: proposal1.id,
          logoUrl: resolveStorageUrl(proposal1.event.logo),
          proposalStatus: SpeakerProposalStatus.DeliberationPending,
          createdAt: proposal1.createdAt,
        },
      ]);
    });

    it('throws an error when talk not found', async () => {
      const speaker = await userFactory();
      await expect(SpeakerTalk.for(speaker.id, 'XXX').get()).rejects.toThrow(TalkNotFoundError);
    });
  });

  describe('#update', () => {
    it('updates a talk into the speaker talks library', async () => {
      const { id: talkId } = await talkFactory({
        speakers: [speakerUser],
        attributes: {
          title: 'Talk title',
          abstract: 'Talk abstract',
          references: 'Talk references',
          languages: ['fr'],
          level: 'ADVANCED',
        },
      });

      const speakerTalk = new SpeakerTalk(speakerUser.id, talkId);
      const talk = await speakerTalk.update({
        title: 'Talk title updated',
        abstract: 'Talk abstract updated',
        references: 'Talk references updated',
        slidesUrl: 'https://noti.st/jane/deck',
        videoUrl: null,
        languages: ['fr', 'en'],
        level: 'BEGINNER',
      });

      expect(talk?.title).toBe('Talk title updated');
      expect(talk?.abstract).toBe('Talk abstract updated');
      expect(talk?.references).toBe('Talk references updated');
      expect(talk?.slidesUrl).toBe('https://noti.st/jane/deck');
      expect(talk?.videoUrl).toBeNull();
      expect(talk?.languages).toEqual(['fr', 'en']);
      expect(talk?.level).toEqual('BEGINNER');
    });

    it('throws an error when talk does not belong to the speaker', async () => {
      const otherSpeaker = await userFactory();
      const talk = await talkFactory({ speakers: [otherSpeaker] });

      const speakerTalk = new SpeakerTalk(speakerUser.id, talk.id);
      await expect(
        speakerTalk.update({
          title: 'Talk title',
          abstract: 'Talk abstract',
          references: 'Talk references',
          slidesUrl: null,
          videoUrl: null,
          languages: ['fr'],
          level: 'ADVANCED',
        }),
      ).rejects.toThrow(TalkNotFoundError);
    });

    it('throws an error when talk not found', async () => {
      const speakerTalk = new SpeakerTalk(speakerUser.id, 'XXX');
      await expect(
        speakerTalk.update({
          title: 'Talk title',
          abstract: 'Talk abstract',
          references: 'Talk references',
          slidesUrl: null,
          videoUrl: null,
          languages: ['fr'],
          level: 'ADVANCED',
        }),
      ).rejects.toThrow(TalkNotFoundError);
    });
  });

  describe('#archive', () => {
    it('archives a talk', async () => {
      const talk = await talkFactory({ speakers: [speakerUser] });

      await SpeakerTalk.for(speakerUser.id, talk.id).archive();

      const talkUpdated = await db.talk.findUnique({ where: { id: talk.id } });
      expect(talkUpdated?.archived).toBe(true);
    });

    it('throws an error when talk doesnt belong to the speaker', async () => {
      const talk = await talkFactory({ speakers: [speakerUser] });
      const updater = await userFactory();

      await expect(SpeakerTalk.for(updater.id, talk.id).archive()).rejects.toThrow(TalkNotFoundError);
    });

    it('throws an error when talk not found', async () => {
      await expect(SpeakerTalk.for(speakerUser.id, 'XXX').archive()).rejects.toThrow(TalkNotFoundError);
    });
  });

  describe('#restore', () => {
    it('restores a archived talk', async () => {
      const talk = await talkFactory({
        speakers: [speakerUser],
        attributes: { archived: true },
      });

      await SpeakerTalk.for(speakerUser.id, talk.id).restore();

      const talkUpdated = await db.talk.findUnique({ where: { id: talk.id } });
      expect(talkUpdated?.archived).toBe(false);
    });

    it('throws an error when talk doesnt belong to the speaker', async () => {
      const talk = await talkFactory({
        speakers: [speakerUser],
        attributes: { archived: true },
      });
      const updater = await userFactory();

      await expect(SpeakerTalk.for(updater.id, talk.id).restore()).rejects.toThrow(TalkNotFoundError);
    });

    it('throws an error when talk not found', async () => {
      await expect(SpeakerTalk.for(speakerUser.id, 'XXX').restore()).rejects.toThrow(TalkNotFoundError);
    });
  });

  describe('#removeCoSpeaker', () => {
    it('removes a cospeaker from the talk', async () => {
      const cospeaker = await userFactory();
      const talk = await talkFactory({ speakers: [speakerUser, cospeaker] });

      await SpeakerTalk.for(speakerUser.id, talk.id).removeCoSpeaker(cospeaker.id);

      const talkUpdated = await db.talk.findUnique({
        where: { id: talk.id },
        include: { speakers: true },
      });

      const speakers = talkUpdated?.speakers.map(({ id }) => id);
      expect(speakers?.length).toBe(1);
      expect(speakers).toContain(speakerUser.id);
    });

    it('throws an error when talk doesnt belong to the speaker', async () => {
      const cospeaker = await userFactory();
      const talk = await talkFactory({ speakers: [speakerUser, cospeaker] });

      const updater = await userFactory();
      await expect(SpeakerTalk.for(updater.id, talk.id).removeCoSpeaker(cospeaker.id)).rejects.toThrow(
        TalkNotFoundError,
      );
    });

    it('throws an error when talk not found', async () => {
      const cospeaker = await userFactory();
      await expect(SpeakerTalk.for(speakerUser.id, 'XXX').removeCoSpeaker(cospeaker.id)).rejects.toThrow(
        TalkNotFoundError,
      );
    });
  });

  describe('#isSubmittedTo', () => {
    it('checks if a talk has been submitted to an event', async () => {
      const speaker = await userFactory();
      const talk = await talkFactory({ speakers: [speaker] });
      const event1 = await eventFactory();
      const event2 = await eventFactory();
      await proposalFactory({ talk, event: event1 });

      const speakerTalk = SpeakerTalk.for(speaker.id, talk.id);

      const isSubmittedToEvent1 = await speakerTalk.isSubmittedTo(event1.slug);
      expect(isSubmittedToEvent1).toBe(true);

      const isSubmittedToEvent2 = await speakerTalk.isSubmittedTo(event2.slug);
      expect(isSubmittedToEvent2).toBe(false);
    });
  });
});
