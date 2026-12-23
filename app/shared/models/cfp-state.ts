import type { EventType } from '~/shared/types/events.types.ts';

export type CfpState = 'CLOSED' | 'OPENED' | 'FINISHED';

export type EventCfp = { type: EventType; cfpStart: Date | null; cfpEnd: Date | null };

export function getCfpState({ type, cfpStart, cfpEnd }: EventCfp): CfpState {
  if (type === 'MEETUP' && isMeetupOpened(cfpStart)) return 'OPENED';
  if (type === 'CONFERENCE' && isConferenceOpened(cfpStart, cfpEnd)) return 'OPENED';
  if (type === 'CONFERENCE' && isConferenceFinished(cfpEnd)) return 'FINISHED';
  return 'CLOSED';
}

export function isCfpOpen(event: EventCfp) {
  return getCfpState(event) === 'OPENED';
}

function isConferenceOpened(start: Date | null, end: Date | null) {
  if (!start || !end) return false;
  const today = new Date();
  return today >= start && today <= end;
}

function isConferenceFinished(end: Date | null) {
  if (!end) return false;
  const today = new Date();
  return today > end;
}

function isMeetupOpened(start: Date | null) {
  if (!start) return false;
  const today = new Date();
  return today >= start;
}
