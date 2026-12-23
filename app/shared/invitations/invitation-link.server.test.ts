import { getSharedServerEnv } from '../../../servers/environment.server.ts';
import { buildInvitationLink } from './invitation-link.server.ts';

const { APP_URL } = getSharedServerEnv();

describe('buildInvitationLink', () => {
  it('returns the invitation link of a proposal', () => {
    expect(buildInvitationLink('proposal', 'code-123')).toBe(`${APP_URL}/invite/proposal/code-123`);
  });

  it('returns the invitation link of a talk', () => {
    expect(buildInvitationLink('talk', 'code-123')).toBe(`${APP_URL}/invite/talk/code-123`);
  });

  it('returns the invitation link of a team', () => {
    expect(buildInvitationLink('team', 'code-123')).toBe(`${APP_URL}/invite/team/code-123`);
  });

  it('returns the invitation link of a submission pass', () => {
    expect(buildInvitationLink('pass', 'code-123')).toBe(`${APP_URL}/invite/pass/code-123`);
  });
});
