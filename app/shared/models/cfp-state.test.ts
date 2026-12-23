import { getCfpState, isCfpOpen } from './cfp-state.ts';

const cfpStart = new Date('2020-02-27T00:00:00.000Z');
const cfpEnd = new Date('2020-02-27T23:59:59.000Z');

describe('CFP state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('isCfpOpen', () => {
    it('returns true when CFP is open', () => {
      vi.setSystemTime(new Date('2020-02-27T23:59:58.000Z'));
      expect(isCfpOpen({ type: 'CONFERENCE', cfpStart, cfpEnd })).toBe(true);
    });

    it('returns false when CFP is not open', () => {
      vi.setSystemTime(new Date('2020-02-28T00:00:00.000Z'));
      expect(isCfpOpen({ type: 'CONFERENCE', cfpStart, cfpEnd })).toBe(false);
    });
  });

  describe('getCfpState', () => {
    describe('For CONFERENCE', () => {
      it('is CLOSED if no cfp start or end are defined', () => {
        vi.setSystemTime(new Date('2020-02-27T13:00:00.000Z'));
        expect(getCfpState({ type: 'CONFERENCE', cfpStart: null, cfpEnd: null })).toBe('CLOSED');
      });

      it('is CLOSED if today is before cfp start', () => {
        vi.setSystemTime(new Date('2020-02-26T23:59:58.000Z'));
        expect(getCfpState({ type: 'CONFERENCE', cfpStart, cfpEnd })).toBe('CLOSED');
      });

      it('is OPENED if today between cfp start and end', () => {
        vi.setSystemTime(new Date('2020-02-27T23:59:58.000Z'));
        expect(getCfpState({ type: 'CONFERENCE', cfpStart, cfpEnd })).toBe('OPENED');
      });

      it('is FINISHED if today is after cfp end', () => {
        vi.setSystemTime(new Date('2020-02-28T00:00:00.000Z'));
        expect(getCfpState({ type: 'CONFERENCE', cfpStart, cfpEnd })).toBe('FINISHED');
      });
    });

    describe('For MEETUP', () => {
      it('is CLOSED if no cfp start or end are defined', () => {
        vi.setSystemTime(new Date('2020-02-27T13:00:00.000Z'));
        expect(getCfpState({ type: 'MEETUP', cfpStart: null, cfpEnd: null })).toBe('CLOSED');
      });

      it('is CLOSED if today is before cfp start', () => {
        vi.setSystemTime(new Date('2020-02-26T23:59:58.000Z'));
        expect(getCfpState({ type: 'MEETUP', cfpStart, cfpEnd: null })).toBe('CLOSED');
      });

      it('is OPENED if today is after cfp start', () => {
        vi.setSystemTime(new Date('2020-02-27T23:59:58.000Z'));
        expect(getCfpState({ type: 'MEETUP', cfpStart, cfpEnd: null })).toBe('OPENED');
      });
    });
  });
});
