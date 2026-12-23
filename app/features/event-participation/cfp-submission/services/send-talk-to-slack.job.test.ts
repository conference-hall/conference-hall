import { eventCategoryFactory } from 'tests/factories/categories.ts';
import { eventFactory } from 'tests/factories/events.ts';
import { eventFormatFactory } from 'tests/factories/formats.ts';
import { proposalFactory } from 'tests/factories/proposals.ts';
import { talkFactory } from 'tests/factories/talks.ts';
import { teamFactory } from 'tests/factories/team.ts';
import { userFactory } from 'tests/factories/users.ts';
import type { Mock } from 'vitest';
import { buildReviewProposalUrl } from '~/shared/emails/utils/urls.ts';
import { Slack } from '~/shared/integrations/slack.server.ts';
import { getProposalRouteId } from '~/shared/models/proposal-route-id.ts';
import { sendTalkToSlack } from './send-talk-to-slack.job.ts';

vi.mock('~/shared/integrations/slack.server.ts', () => {
  return { Slack: { sendMessage: vi.fn() } };
});
const sendMessageMock = Slack.sendMessage as Mock;

describe('Job: sendTalkToSlack', () => {
  it('sends a Slack message for submitted talk', async () => {
    const team = await teamFactory({ attributes: { slug: 'my-team' } });
    const event = await eventFactory({
      team,
      attributes: { slug: 'event-1', name: 'Event', slackWebhookUrl: 'http://webhook.slack' },
    });
    const format1 = await eventFormatFactory({ event, attributes: { name: 'Format 1' } });
    const format2 = await eventFormatFactory({ event, attributes: { name: 'Format 2' } });
    const category1 = await eventCategoryFactory({ event, attributes: { name: 'Category 1' } });
    const category2 = await eventCategoryFactory({ event, attributes: { name: 'Category 2' } });
    const speaker1 = await userFactory({ attributes: { name: 'Speaker 1' } });
    const speaker2 = await userFactory({ attributes: { name: 'Speaker 2' } });

    const proposal = await proposalFactory({
      event,
      talk: await talkFactory({
        speakers: [speaker1, speaker2],
        attributes: { id: 'proposal-1', title: 'Title', abstract: 'Abstract' },
      }),
      formats: [format1, format2],
      categories: [category1, category2],
    });

    await sendTalkToSlack.config.run({ eventId: event.id, proposalId: proposal.id });

    expect(sendMessageMock).toHaveBeenCalledWith('http://webhook.slack', {
      fallback: `New Talk submitted to ${event.name}`,
      pretext: `*New talk submitted to ${event.name}*`,
      author_name: `by ${speaker1.name} & ${speaker2.name}`,
      title: proposal.title,
      text: proposal.abstract,
      title_link: buildReviewProposalUrl(team.slug, event.slug, getProposalRouteId(proposal)),
      thumb_url: expect.stringMatching(/https:/),
      color: '#ffab00',
      fields: [
        { title: 'Categories', value: 'Category 1 & Category 2', short: true },
        { title: 'Formats', value: 'Format 1 & Format 2', short: true },
      ],
    });
  });
});
