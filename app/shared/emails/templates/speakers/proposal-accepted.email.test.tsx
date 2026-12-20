import { render } from 'react-email';
import type { TemplateData } from './proposal-accepted.email.tsx';
import ProposalAcceptedEmail from './proposal-accepted.email.tsx';

describe('Proposal Accepted', () => {
  describe('Special Characters Handling', () => {
    const event: TemplateData['event'] = {
      id: 'bdx-io',
      slug: 'bdx-io',
      name: 'BDX I/O & Co',
      logo: null,
    };
    const proposal: TemplateData['proposal'] = {
      id: '123',
      title: 'Random Proposal w/ special characters ✨',
      formats: [{ name: 'Format 1' }, { name: 'Format 2' }],
      speakers: [{ email: 'test@test.com', locale: 'fr' }],
    };

    it('Payload does not escape special characters', async () => {
      const payload = ProposalAcceptedEmail.buildPayload({ event, proposal }, 'fr');

      expect(payload.subject).toContain('BDX I/O & Co');
      expect(payload.from).toContain('BDX I/O & Co');
    });

    it('Plain text does not escape special characters', async () => {
      const result = await render(
        <ProposalAcceptedEmail locale="fr" event={event} proposal={proposal} customization={null} preview={false} />,
        { plainText: true },
      );

      expect(result).not.toContain('&amp;');
      expect(result).toContain('I/O & Co');
      expect(result).toContain('Random Proposal w/ special characters ✨');
    });
  });
});
