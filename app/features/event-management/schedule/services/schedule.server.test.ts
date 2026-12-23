import { eventFactory } from 'tests/factories/events.ts';
import { proposalFactory } from 'tests/factories/proposals.ts';
import { scheduleTrackFactory } from 'tests/factories/schedule-track.ts';
import { scheduleFactory } from 'tests/factories/schedule.ts';
import { talkFactory } from 'tests/factories/talks.ts';
import { teamFactory } from 'tests/factories/team.ts';
import { userFactory } from 'tests/factories/users.ts';
import { getAuthorizedEvent, getAuthorizedTeam } from '~/shared/authorization/authorization.server.ts';
import {
  ForbiddenOperationError,
  NotFoundError,
  ProposalNotFoundError,
  ScheduleTrackNotFoundError,
  ScheduleTrackRequiredError,
  SessionConflictError,
  SessionLockedError,
} from '~/shared/errors.server.ts';
import { getProposalRouteId } from '~/shared/models/proposal-route-id.ts';
import { db } from '../../../../../prisma/db.server.ts';
import type { Event, Schedule, ScheduleTrack, Team, User } from '../../../../../prisma/generated/client.ts';
import { EventSchedule } from './schedule.server.ts';

const at = (hours: number) => new Date(`2024-10-05T${String(hours).padStart(2, '0')}:00:00.000Z`);

describe('EventSchedule', () => {
  let owner: User;
  let reviewer: User;
  let team: Team;
  let event: Event;
  let schedule: Schedule;
  let track: ScheduleTrack;
  let track2: ScheduleTrack;

  beforeEach(async () => {
    owner = await userFactory();
    reviewer = await userFactory();
    team = await teamFactory({ owners: [owner], reviewers: [reviewer] });
    event = await eventFactory({ team, traits: ['conference'], attributes: { apiKey: '123' } });
    schedule = await scheduleFactory({ event });
    track = await scheduleTrackFactory({ name: 'Room 1', schedule });
    track2 = await scheduleTrackFactory({ name: 'Room 2', schedule });
    await eventFactory({ team, traits: ['conference', 'withSchedule'] });
  });

  describe('EventSchedule.for', () => {
    it('returns an EventSchedule instance', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      expect(EventSchedule.for(authorizedEvent)).toBeInstanceOf(EventSchedule);
    });

    it('throws forbidden error for reviewers', async () => {
      const authorizedTeam = await getAuthorizedTeam(reviewer.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      expect(() => EventSchedule.for(authorizedEvent)).toThrow(ForbiddenOperationError);
    });

    it('throws forbidden error for meetups', async () => {
      const meetup = await eventFactory({ team, traits: ['meetup'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, meetup.slug);

      expect(() => EventSchedule.for(authorizedEvent)).toThrow(ForbiddenOperationError);
    });
  });

  describe('#get', () => {
    it('get schedule', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual).toEqual({
        id: schedule.id,
        name: schedule.name,
        start: schedule.start,
        end: schedule.end,
        timezone: 'Europe/Paris',
        tracks: [
          { id: track.id, name: track.name },
          { id: track2.id, name: track2.name },
        ],
      });
    });

    it('returns null when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual).toBe(null);
    });
  });

  describe('#create', () => {
    const expected = { name: 'My schedule', timezone: 'Europe/Paris', start: new Date(), end: new Date() };

    it('create a schedule', async () => {
      const event = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).create(expected);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.name).toEqual('My schedule');
      expect(actual?.timezone).toEqual('Europe/Paris');
      expect(actual?.start).toEqual(expected.start);
      expect(actual?.end).toEqual(expected.end);
      expect(actual?.tracks.at(0)?.name).toEqual('Main stage');
    });
  });

  describe('#update', () => {
    const expected = { displayStartMinutes: 8 * 60, displayEndMinutes: 20 * 60 };

    it('updates the schedule display times', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).update(expected);

      const actual = await EventSchedule.for(authorizedEvent).getScheduleSessions();
      expect(actual?.displayStartMinutes).toEqual(expected.displayStartMinutes);
      expect(actual?.displayEndMinutes).toEqual(expected.displayEndMinutes);
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(EventSchedule.for(authorizedEvent).update(expected)).rejects.toThrow(NotFoundError);
    });
  });

  describe('#delete', () => {
    it('deletes a schedule', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).delete();

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual).toBe(null);
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(EventSchedule.for(authorizedEvent).delete()).rejects.toThrow(NotFoundError);
    });
  });

  describe('#addSession', () => {
    it('adds a session to a schedule', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.end),
      });

      expect(session?.trackId).toBe(track.id);
      expect(session?.start).toEqual(schedule.start);
      expect(session?.end).toEqual(schedule.end);
      expect(session?.proposalId).toBe(null);
    });

    it('adds a session without color when none is given', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: at(9),
        end: at(10),
      });

      expect(session?.color).toBe(null);
    });

    it('adds a session with details', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.end),
        name: 'My session',
        color: '#79716b',
        emojis: ['heart'],
        language: 'fr',
      });

      expect(session?.name).toBe('My session');
      expect(session?.color).toBe('#79716b');
      expect(session?.emojis).toEqual(['heart']);
      expect(session?.language).toBe('fr');
      expect(session?.proposalId).toBe(null);
    });

    it('adds a session with a proposal and derives its language', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const talk = await talkFactory({ speakers: [owner], attributes: { languages: ['fr'] } });
      const proposal = await proposalFactory({ event, talk });

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.end),
        name: 'ignored when proposal set',
        proposalId: proposal.id,
      });

      expect(session?.proposalId).toBe(proposal.id);
      expect(session?.name).toBe(null);
      expect(session?.language).toBe('fr');
    });

    it('throws schedule track not found Error when the track belongs to another schedule', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const otherSchedule = await scheduleFactory({ event: otherEvent });
      const otherTrack = await scheduleTrackFactory({ name: 'Other room', schedule: otherSchedule });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await expect(
        EventSchedule.for(authorizedEvent).addSession({ trackId: otherTrack.id, start: at(9), end: at(10) }),
      ).rejects.toThrow(ScheduleTrackNotFoundError);
    });

    it('throws proposal not found Error when the proposal belongs to another event', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const talk = await talkFactory({ speakers: [owner] });
      const otherProposal = await proposalFactory({ event: otherEvent, talk });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await expect(
        EventSchedule.for(authorizedEvent).addSession({
          trackId: track.id,
          start: at(9),
          end: at(10),
          proposalId: otherProposal.id,
        }),
      ).rejects.toThrow(ProposalNotFoundError);
    });

    it('throws session conflict Error when overlapping another session of the same track', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);

      await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(11) });

      await expect(eventSchedule.addSession({ trackId: track.id, start: at(10), end: at(12) })).rejects.toThrow(
        SessionConflictError,
      );
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(
        EventSchedule.for(authorizedEvent).addSession({
          trackId: 'track',
          start: new Date(schedule.start),
          end: new Date(schedule.end),
        }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('#updateSession', () => {
    it('updates a session with a proposal', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.start),
      });

      const talk = await talkFactory({ speakers: [owner] });
      const proposal = await proposalFactory({ event, talk });
      const actual = await EventSchedule.for(authorizedEvent).updateSession({
        id: session.id,
        trackId: track2.id,
        color: '#79716b',
        language: 'fr',
        emojis: ['heart'],
        start: new Date(schedule.end),
        end: new Date(schedule.end),
        proposalId: proposal.id,
      });

      expect(actual?.trackId).toBe(track2.id);
      expect(actual?.start).toEqual(schedule.end);
      expect(actual?.end).toEqual(schedule.end);
      expect(actual?.language).toEqual('fr');
      expect(actual?.emojis).toEqual(['heart']);
      expect(actual?.proposalId).toBe(proposal.id);
    });

    it('updates a session without a proposal', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.start),
      });

      const actual = await EventSchedule.for(authorizedEvent).updateSession({
        id: session.id,
        trackId: track.id,
        color: '#79716b',
        language: 'fr',
        emojis: ['heart'],
        start: new Date(schedule.end),
        end: new Date(schedule.end),
      });

      expect(actual?.trackId).toBe(track.id);
      expect(actual?.start).toEqual(schedule.end);
      expect(actual?.end).toEqual(schedule.end);
      expect(actual?.language).toEqual('fr');
      expect(actual?.emojis).toEqual(['heart']);
    });

    it('clears the color of a session when none is given', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);
      const session = await eventSchedule.addSession({
        trackId: track.id,
        start: at(9),
        end: at(10),
        color: '#f6339a',
      });

      const actual = await eventSchedule.updateSession({
        id: session.id,
        trackId: track.id,
        start: at(9),
        end: at(10),
      });

      expect(actual?.color).toBe(null);
    });

    it('throws schedule track not found Error when the track belongs to another schedule', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const otherSchedule = await scheduleFactory({ event: otherEvent });
      const otherTrack = await scheduleTrackFactory({ name: 'Other room', schedule: otherSchedule });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);

      const session = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });

      await expect(
        eventSchedule.updateSession({
          id: session.id,
          trackId: otherTrack.id,
          color: '#79716b',
          emojis: [],
          start: at(9),
          end: at(10),
        }),
      ).rejects.toThrow(ScheduleTrackNotFoundError);
    });

    it('throws proposal not found Error when the proposal belongs to another event', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const talk = await talkFactory({ speakers: [owner] });
      const otherProposal = await proposalFactory({ event: otherEvent, talk });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);

      const session = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });

      await expect(
        eventSchedule.updateSession({
          id: session.id,
          trackId: track.id,
          color: '#79716b',
          emojis: [],
          start: at(9),
          end: at(10),
          proposalId: otherProposal.id,
        }),
      ).rejects.toThrow(ProposalNotFoundError);
    });

    it('throws session conflict Error when overlapping another session of the same track', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);

      await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(11) });
      const session = await eventSchedule.addSession({ trackId: track.id, start: at(14), end: at(15) });

      await expect(
        eventSchedule.updateSession({
          id: session.id,
          trackId: track.id,
          color: '#79716b',
          emojis: [],
          start: at(10),
          end: at(12),
        }),
      ).rejects.toThrow(SessionConflictError);
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(
        EventSchedule.for(authorizedEvent).updateSession({
          id: 'id',
          trackId: 'track',
          color: '#79716b',
          emojis: [],
          start: new Date(schedule.end),
          end: new Date(schedule.end),
          proposalId: 'proposal',
        }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('#switchSessions', () => {
    it('exchanges the track and start time of two sessions, keeping their durations', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);

      const source = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });
      const target = await eventSchedule.addSession({ trackId: track2.id, start: at(14), end: at(16) });

      await eventSchedule.switchSessions(source.id, target.id);

      const actual = await eventSchedule.getScheduleSessions();
      expect(actual?.sessions.find((s) => s.id === source.id)).toMatchObject({
        trackId: track2.id,
        start: at(14),
        end: at(15),
      });
      expect(actual?.sessions.find((s) => s.id === target.id)).toMatchObject({
        trackId: track.id,
        start: at(9),
        end: at(11),
      });
    });

    it('throws session conflict Error when the swap would overlap another session', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);

      const source = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });
      const target = await eventSchedule.addSession({ trackId: track2.id, start: at(14), end: at(16) });
      await eventSchedule.addSession({ trackId: track.id, start: at(10), end: at(12) });

      await expect(eventSchedule.switchSessions(source.id, target.id)).rejects.toThrow(SessionConflictError);

      const actual = await eventSchedule.getScheduleSessions();
      expect(actual?.sessions.find((s) => s.id === source.id)).toMatchObject({ trackId: track.id, start: at(9) });
      expect(actual?.sessions.find((s) => s.id === target.id)).toMatchObject({ trackId: track2.id, start: at(14) });
    });

    it('throws not found Error when a session belongs to another schedule', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const otherSchedule = await scheduleFactory({ event: otherEvent });
      const otherTrack = await scheduleTrackFactory({ name: 'Other room', schedule: otherSchedule });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const otherAuthorizedEvent = await getAuthorizedEvent(authorizedTeam, otherEvent.slug);
      const otherSession = await EventSchedule.for(otherAuthorizedEvent).addSession({
        trackId: otherTrack.id,
        start: at(9),
        end: at(10),
      });

      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);
      const session = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });

      await expect(eventSchedule.switchSessions(session.id, otherSession.id)).rejects.toThrow(NotFoundError);
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(EventSchedule.for(authorizedEvent).switchSessions('source', 'target')).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('#deleteSession', () => {
    it('deletes a session from a schedule', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.start),
      });

      await EventSchedule.for(authorizedEvent).deleteSession(session.id);

      const actual = await EventSchedule.for(authorizedEvent).getScheduleSessions();
      expect(actual?.sessions.length).toBe(0);
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(EventSchedule.for(authorizedEvent).deleteSession('sessionId')).rejects.toThrow(NotFoundError);
    });
  });

  describe('#setSessionLock', () => {
    it('locks and unlocks a session', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);
      const session = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });

      await eventSchedule.setSessionLock(session.id, true);
      expect((await eventSchedule.getScheduleSessions())?.sessions[0].locked).toBe(true);

      await eventSchedule.setSessionLock(session.id, false);
      expect((await eventSchedule.getScheduleSessions())?.sessions[0].locked).toBe(false);
    });

    it('throws not found Error when the session belongs to another schedule', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const otherSchedule = await scheduleFactory({ event: otherEvent });
      const otherTrack = await scheduleTrackFactory({ name: 'Other room', schedule: otherSchedule });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const otherAuthorizedEvent = await getAuthorizedEvent(authorizedTeam, otherEvent.slug);
      const otherSession = await EventSchedule.for(otherAuthorizedEvent).addSession({
        trackId: otherTrack.id,
        start: at(9),
        end: at(10),
      });
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await expect(EventSchedule.for(authorizedEvent).setSessionLock(otherSession.id, true)).rejects.toThrow(
        NotFoundError,
      );
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(EventSchedule.for(authorizedEvent).setSessionLock('sessionId', true)).rejects.toThrow(NotFoundError);
    });
  });

  describe('locked sessions', () => {
    let eventSchedule: EventSchedule;
    let locked: { id: string };

    beforeEach(async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      eventSchedule = EventSchedule.for(authorizedEvent);
      locked = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10), name: 'Keynote' });
      await eventSchedule.setSessionLock(locked.id, true);
    });

    it('rejects an update', async () => {
      await expect(
        eventSchedule.updateSession({ id: locked.id, trackId: track.id, start: at(11), end: at(12), name: 'Other' }),
      ).rejects.toThrow(SessionLockedError);

      const actual = await eventSchedule.getScheduleSessions();
      expect(actual?.sessions[0]).toMatchObject({ name: 'Keynote', start: at(9) });
    });

    it('rejects a deletion', async () => {
      await expect(eventSchedule.deleteSession(locked.id)).rejects.toThrow(SessionLockedError);

      expect((await eventSchedule.getScheduleSessions())?.sessions).toHaveLength(1);
    });

    it('rejects a switch, whether the locked session is the source or the target', async () => {
      const other = await eventSchedule.addSession({ trackId: track2.id, start: at(14), end: at(15) });

      await expect(eventSchedule.switchSessions(locked.id, other.id)).rejects.toThrow(SessionLockedError);
      await expect(eventSchedule.switchSessions(other.id, locked.id)).rejects.toThrow(SessionLockedError);

      const actual = await eventSchedule.getScheduleSessions();
      expect(actual?.sessions.find((s) => s.id === locked.id)).toMatchObject({ trackId: track.id, start: at(9) });
      expect(actual?.sessions.find((s) => s.id === other.id)).toMatchObject({ trackId: track2.id, start: at(14) });
    });

    it('still conflicts with a session placed over it', async () => {
      await expect(eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) })).rejects.toThrow(
        SessionConflictError,
      );
    });
  });

  describe('#saveTracks', () => {
    it('adds a new track', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).saveTracks([track, track2, { name: 'Room 3' }]);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.tracks[0].name).toBe('Room 1');
      expect(actual?.tracks[1].name).toBe('Room 2');
      expect(actual?.tracks[2].name).toBe('Room 3');
    });

    it('updates a track', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).saveTracks([track, { ...track2, name: 'Room 2 updated' }]);

      const actual = await EventSchedule.for(authorizedEvent).get();
      const trackNames = actual?.tracks.map((t) => t.name).toSorted();
      expect(trackNames).toEqual(['Room 1', 'Room 2 updated']);
    });

    it('adds, renames and deletes tracks in a single save, in creation order', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).saveTracks([{ ...track, name: 'Room 1 renamed' }, { name: 'Room 3' }]);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.tracks.map((t) => t.name)).toEqual(['Room 1 renamed', 'Room 3']);
    });

    it('creates both tracks when two new tracks share the same name', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).saveTracks([track, track2, { name: 'Room 3' }, { name: 'Room 3' }]);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.tracks.map((t) => t.name)).toEqual(['Room 1', 'Room 2', 'Room 3', 'Room 3']);
    });

    it('deletes a track', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await EventSchedule.for(authorizedEvent).saveTracks([track]);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.tracks.length).toBe(1);
      expect(actual?.tracks[0].name).toBe('Room 1');
    });

    it('throws schedule track not found Error when a track belongs to another schedule', async () => {
      const otherEvent = await eventFactory({ team, traits: ['conference'] });
      const otherSchedule = await scheduleFactory({ event: otherEvent });
      const otherTrack = await scheduleTrackFactory({ name: 'Other room', schedule: otherSchedule });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await expect(
        EventSchedule.for(authorizedEvent).saveTracks([
          { ...track, name: 'Room 1 renamed' },
          { name: 'Room 3' },
          { id: otherTrack.id, name: 'Hijacked' },
        ]),
      ).rejects.toThrow(ScheduleTrackNotFoundError);

      const otherAuthorizedEvent = await getAuthorizedEvent(authorizedTeam, otherEvent.slug);
      const actual = await EventSchedule.for(otherAuthorizedEvent).get();
      expect(actual?.tracks).toEqual([{ id: otherTrack.id, name: 'Other room' }]);

      const unchanged = await EventSchedule.for(authorizedEvent).get();
      expect(unchanged?.tracks.map((t) => t.name)).toEqual(['Room 1', 'Room 2']);
    });

    it('replaces the only track with a new one', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      await EventSchedule.for(authorizedEvent).saveTracks([track]);

      await EventSchedule.for(authorizedEvent).saveTracks([{ name: 'Room 3' }]);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.tracks.map((t) => t.name)).toEqual(['Room 3']);
    });

    it('must remain at least one track', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      await expect(EventSchedule.for(authorizedEvent).saveTracks([])).rejects.toThrow(ScheduleTrackRequiredError);

      const actual = await EventSchedule.for(authorizedEvent).get();
      expect(actual?.tracks.map((t) => t.name)).toEqual(['Room 1', 'Room 2']);
    });

    it('throws not found Error when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      await expect(EventSchedule.for(authorizedEvent).saveTracks([])).rejects.toThrow(NotFoundError);
    });
  });

  describe('#getScheduleSessions', () => {
    it('reads a color the hex backfill has not converted as no color', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);
      const eventSchedule = EventSchedule.for(authorizedEvent);
      const session = await eventSchedule.addSession({ trackId: track.id, start: at(9), end: at(10) });
      await db.scheduleSession.update({ where: { id: session.id }, data: { color: 'stone' } });

      const sessions = await eventSchedule.getScheduleSessions();

      expect(sessions?.sessions[0].color).toBe(null);
    });

    it('get schedule data and sessions', async () => {
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, event.slug);

      const session = await EventSchedule.for(authorizedEvent).addSession({
        trackId: track.id,
        start: new Date(schedule.start),
        end: new Date(schedule.start),
      });
      const talk = await talkFactory({ speakers: [owner] });
      const proposal = await proposalFactory({ event, talk });
      await EventSchedule.for(authorizedEvent).updateSession({
        id: session.id,
        trackId: track.id,
        color: '#79716b',
        emojis: ['heart'],
        start: new Date(schedule.start),
        end: new Date(schedule.start),
        proposalId: proposal.id,
      });

      const scheduleSessions = await EventSchedule.for(authorizedEvent).getScheduleSessions();
      expect(scheduleSessions).toEqual({
        name: schedule.name,
        start: schedule.start,
        end: schedule.end,
        timezone: 'Europe/Paris',
        displayEndMinutes: 1080,
        displayStartMinutes: 540,
        tracks: [
          { id: track.id, name: track.name },
          { id: track2.id, name: track2.name },
        ],
        sessions: [
          {
            id: session.id,
            trackId: session.trackId,
            start: session.start,
            end: session.end,
            name: null,
            language: 'en',
            emojis: ['heart'],
            color: '#79716b',
            locked: false,
            proposal: {
              id: proposal.id,
              routeId: getProposalRouteId(proposal),
              title: proposal.title,
              speakers: [
                {
                  name: proposal.speakers.at(0)?.name,
                  picture: proposal.speakers.at(0)?.picture,
                },
              ],
            },
          },
        ],
      });
    });

    it('returns null when no schedule defined for the event', async () => {
      const eventWithoutSchedule = await eventFactory({ team, traits: ['conference'] });
      const authorizedTeam = await getAuthorizedTeam(owner.id, team.slug);
      const authorizedEvent = await getAuthorizedEvent(authorizedTeam, eventWithoutSchedule.slug);

      const result = await EventSchedule.for(authorizedEvent).getScheduleSessions();
      expect(result).toBe(null);
    });
  });
});
