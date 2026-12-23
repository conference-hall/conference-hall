import { SpeakerProposalStatus } from '~/shared/types/speaker.types.ts';
import { getSpeakerProposalStatus } from './speaker-proposal-status.ts';

const submitted = {
  isDraft: false,
  deliberationStatus: 'PENDING',
  publicationStatus: 'NOT_PUBLISHED',
  confirmationStatus: 'PENDING',
} as const;

describe('getSpeakerProposalStatus', () => {
  it('returns Draft status when proposal is in draft', () => {
    const proposal = { ...submitted, isDraft: true };
    expect(getSpeakerProposalStatus(proposal, true)).toBe(SpeakerProposalStatus.Draft);
  });

  it('returns Submitted status when proposal submitted and cfp is open', () => {
    expect(getSpeakerProposalStatus(submitted, true)).toBe(SpeakerProposalStatus.Submitted);
  });

  it('returns DeliberationPending status when proposal submitted and cfp is closed', () => {
    expect(getSpeakerProposalStatus(submitted, false)).toBe(SpeakerProposalStatus.DeliberationPending);
  });

  it('returns DeliberationPending status when proposal accepted and speaker not notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED' } as const;
    expect(getSpeakerProposalStatus(proposal, false)).toBe(SpeakerProposalStatus.DeliberationPending);
  });

  it('returns DeliberationPending status when proposal rejected and speaker not notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'REJECTED' } as const;
    expect(getSpeakerProposalStatus(proposal, false)).toBe(SpeakerProposalStatus.DeliberationPending);
  });

  it('returns AcceptedByOrganizers status when proposal accepted and speaker notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED', publicationStatus: 'PUBLISHED' } as const;
    expect(getSpeakerProposalStatus(proposal, false)).toBe(SpeakerProposalStatus.AcceptedByOrganizers);
  });

  it('returns RejectedByOrganizers status when proposal rejected and speaker notified', () => {
    const proposal = { ...submitted, deliberationStatus: 'REJECTED', publicationStatus: 'PUBLISHED' } as const;
    expect(getSpeakerProposalStatus(proposal, false)).toBe(SpeakerProposalStatus.RejectedByOrganizers);
  });

  it('returns ConfirmedBySpeaker status when proposal confirmed by speaker', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED', confirmationStatus: 'CONFIRMED' } as const;
    expect(getSpeakerProposalStatus(proposal, false)).toBe(SpeakerProposalStatus.ConfirmedBySpeaker);
  });

  it('returns DeclinedBySpeaker status when proposal declined by speaker', () => {
    const proposal = { ...submitted, deliberationStatus: 'ACCEPTED', confirmationStatus: 'DECLINED' } as const;
    expect(getSpeakerProposalStatus(proposal, false)).toBe(SpeakerProposalStatus.DeclinedBySpeaker);
  });
});
