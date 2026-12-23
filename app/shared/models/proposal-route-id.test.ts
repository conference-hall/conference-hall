import { getProposalRouteId } from './proposal-route-id.ts';

describe('getProposalRouteId', () => {
  it('returns the proposal number when present', () => {
    expect(getProposalRouteId({ id: 'proposal-id', proposalNumber: 42 })).toBe('42');
  });

  it('returns the proposal id when proposal number is null', () => {
    expect(getProposalRouteId({ id: 'proposal-id', proposalNumber: null })).toBe('proposal-id');
  });
});
