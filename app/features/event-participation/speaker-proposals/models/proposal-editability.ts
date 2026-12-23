import { type EventCfp, isCfpOpen } from '~/shared/models/cfp-state.ts';

type ProposalWithCfp = {
  isDraft: boolean;
  event: EventCfp & { speakersCanEditAfterCfpClose: boolean };
};

export function canEditSubmitted({ isDraft, event }: ProposalWithCfp) {
  return !isDraft && (isCfpOpen(event) || event.speakersCanEditAfterCfpClose);
}

export function canEdit(proposal: ProposalWithCfp) {
  return proposal.isDraft || canEditSubmitted(proposal);
}

export function canDelete({ isDraft, event }: ProposalWithCfp) {
  return isDraft || isCfpOpen(event);
}
