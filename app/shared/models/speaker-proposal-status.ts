import { type EventCfp, isCfpOpen } from '~/shared/models/cfp-state.ts';
import type { ConfirmationStatus, DeliberationStatus, PublicationStatus } from '~/shared/types/proposals.types.ts';
import { SpeakerProposalStatus } from '~/shared/types/speaker.types.ts';

type ProposalStatuses = {
  isDraft: boolean;
  deliberationStatus: DeliberationStatus;
  publicationStatus: PublicationStatus;
  confirmationStatus: ConfirmationStatus;
};

export function getSpeakerProposalStatus(proposal: ProposalStatuses, event: EventCfp): SpeakerProposalStatus {
  const { isDraft, deliberationStatus, publicationStatus, confirmationStatus } = proposal;

  if (isDraft) return SpeakerProposalStatus.Draft;
  if (confirmationStatus === 'CONFIRMED') return SpeakerProposalStatus.ConfirmedBySpeaker;
  if (confirmationStatus === 'DECLINED') return SpeakerProposalStatus.DeclinedBySpeaker;

  if (publicationStatus === 'PUBLISHED') {
    if (deliberationStatus === 'ACCEPTED') return SpeakerProposalStatus.AcceptedByOrganizers;
    if (deliberationStatus === 'REJECTED') return SpeakerProposalStatus.RejectedByOrganizers;
  }

  return isCfpOpen(event) ? SpeakerProposalStatus.Submitted : SpeakerProposalStatus.DeliberationPending;
}
