import { getSharedServerEnv } from '../../../servers/environment.server.ts';

const { APP_URL } = getSharedServerEnv();

type InvitationType = 'proposal' | 'talk' | 'team' | 'pass';

export function buildInvitationLink(type: InvitationType, code: string) {
  return `${APP_URL}/invite/${type}/${code}`;
}
