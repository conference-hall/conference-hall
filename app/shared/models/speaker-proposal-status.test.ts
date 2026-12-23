import { SpeakerProposalStatus } from '~/shared/types/speaker.types.ts';
import { getSpeakerProposalStatus } from './speaker-proposal-status.ts';

const submitted = {
  isDraft: false,
  deliberationStatus: 'PENDING',
  publicationStatus: 'NOT_PUBLISHED',
  confirmationStatus: 'PENDING',
} as const;

const openCfp = {
  type: 'CONFERENCE',
  cfpStart: new Date('2020-02-01T00:00:00.000Z'),
  cfpEnd: new Date('2020-02-28T00:00:00.000Z'),
} as const;

const closedCfp = { ...openCfp, cfpEnd: new Date('2020-02-20T00:00:00.000Z') };

describe('getSpeakerProposalStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2020-02-26T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns Draft status when proposal is in draft', () => {
    const proposal = { ...submitted, isDraft: true };
    expect(getSpeakerProposalStatus(proposal, openCfp)).toBe(SpeakerProposalStatus.Draft);
  });

  it('returns Submitted status when proposal submitted and cfp is open', () => {
    expect(getSpeakerProposalStatus(submitted, openCfp)).toBe(SpeakerProposalStatus.Submitted);
  });

  it('returns DeliberationPending status when proposal submitted and cfp is closed', () => {
    expect(getSpeakerProposalStatus(submitted, closedCfp)).toBe(SpeakerProposalStatus.DeliberationPending);
  });

  it('returns DeliberationPending status when proposal accepted and speaker not notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED' } as const;
    expect(getSpeakerProposalStatus(proposal, closedCfp)).toBe(SpeakerProposalStatus.DeliberationPending);
  });

  it('returns DeliberationPending status when proposal rejected and speaker not notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'REJECTED' } as const;
    expect(getSpeakerProposalStatus(proposal, closedCfp)).toBe(SpeakerProposalStatus.DeliberationPending);
  });

  it('returns AcceptedByOrganizers status when proposal accepted and speaker notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED', publicationStatus: 'PUBLISHED' } as const;
    expect(getSpeakerProposalStatus(proposal, closedCfp)).toBe(SpeakerProposalStatus.AcceptedByOrganizers);
  });

  it('returns RejectedByOrganizers status when proposal rejected and speaker notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'REJECTED', publicationStatus: 'PUBLISHED' } as const;
    expect(getSpeakerProposalStatus(proposal, closedCfp)).toBe(SpeakerProposalStatus.RejectedByOrganizers);
  });

  it('returns ConfirmedBySpeaker status when proposal confirmed by speaker', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED', confirmationStatus: 'CONFIRMED' } as const;
    expect(getSpeakerProposalStatus(proposal, closedCfp)).toBe(SpeakerProposalStatus.ConfirmedBySpeaker);
  });

  it('returns DeclinedBySpeaker status when proposal declined by speaker', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED', confirmationStatus: 'DECLINED' } as const;
    expect(getSpeakerProposalStatus(proposal, closedCfp)).toBe(SpeakerProposalStatus.DeclinedBySpeaker);
  });
});
