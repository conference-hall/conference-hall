import { render } from 'react-email';
import type { TemplateData } from './proposal-rejected.email.tsx';
import ProposalRejectedEmail from './proposal-rejected.email.tsx';

describe('Proposal Rejected', () => {
  describe('Special Characters Handling', () => {
    const event: TemplateData['event'] = {
      id: 'bdx-io',
      name: 'BDX I/O & Co',
      logo: null,
    };
    const proposal: TemplateData['proposal'] = {
      title: 'Random Proposal w/ special characters ✨',
      speakers: [{ email: 'test@test.com', locale: 'fr' }],
    };

    it('Payload does not escape special characters', async () => {
      const payload = ProposalRejectedEmail.buildPayload({ event, proposal }, 'fr');

      expect(payload.subject).toContain('BDX I/O & Co');
      expect(payload.from).toContain('BDX I/O & Co');
    });

    it('Plain text does not escape special characters', async () => {
      const result = await render(
        <ProposalRejectedEmail locale="fr" event={event} proposal={proposal} customization={null} preview={false} />,
        { plainText: true },
      );

      expect(result).not.toContain('&amp;');
      expect(result).toContain('I/O & Co');
      expect(result).toContain('Random Proposal w/ special characters ✨');
    });
  });
});
