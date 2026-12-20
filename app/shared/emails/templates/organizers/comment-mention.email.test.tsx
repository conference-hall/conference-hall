import { render, toPlainText } from 'react-email';
import type { TemplateData } from './comment-mention.email.tsx';
import CommentMentionEmail from './comment-mention.email.tsx';

describe('Comment Mention', () => {
  const data: TemplateData = {
    event: { slug: 'bdx-io', name: 'BDX I/O', logo: null, team: { slug: 'bdx-team' } },
    proposal: {
      id: '123',
      routeId: '456',
      title: 'Random Proposal w/ special characters ✨',
      speakers: [{ name: 'Gwenaëlle B.' }],
    },
    author: { name: "Clark O'Kent" },
    recipient: { email: 'bruce@example.com' },
    comment: 'Agreed. @[Bruce Wayne](user-1) what did you think?',
  };

  it('builds a payload for the mentioned user without escaping special characters', () => {
    const payload = CommentMentionEmail.buildPayload(data, 'en');

    expect(payload.template).toBe('organizers-comment-mention');
    expect(payload.subject).toBe("[BDX I/O] Clark O'Kent mentioned you on a proposal");
    expect(payload.from).toContain('BDX I/O');
    expect(payload.to).toEqual(['bruce@example.com']);
    expect(payload.locale).toBe('en');
  });

  it('builds the payload in the given locale', () => {
    const payload = CommentMentionEmail.buildPayload(data, 'fr');

    expect(payload.subject).toBe("[BDX I/O] Clark O'Kent vous a mentionné sur une proposition");
  });

  it('renders the proposal, the quoted comment and the link to the proposal', async () => {
    const html = await render(<CommentMentionEmail locale="en" {...data} />);
    const text = toPlainText(html);

    expect(html).toContain('/team/bdx-team/bdx-io/proposals/456');
    expect(text).toContain("Clark O'Kent mentioned you in the team comments of a proposal.");
    expect(text).toContain('Random Proposal w/ special characters ✨');
    expect(text).toContain('by Gwenaëlle B.');
    expect(text).toContain('“Agreed. @Bruce Wayne what did you think?”');
    expect(text).not.toContain('user-1');
  });

  it('does not render the speakers when there are none', async () => {
    const html = await render(
      <CommentMentionEmail locale="en" {...data} proposal={{ ...data.proposal, speakers: [] }} />,
    );

    expect(html).not.toContain('<i>');
  });
});
