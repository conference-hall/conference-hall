export function getProposalRouteId({ id, proposalNumber }: { id: string; proposalNumber: number | null }) {
  return proposalNumber ? String(proposalNumber) : id;
}
