import { eventSpeakerFactory } from 'tests/factories/event-speakers.ts';
import { eventFactory } from 'tests/factories/events.ts';
import { proposalFactory } from 'tests/factories/proposals.ts';
import { talkFactory } from 'tests/factories/talks.ts';
import { teamFactory } from 'tests/factories/team.ts';
import { userFactory } from 'tests/factories/users.ts';
import { getProposalRouteId } from '~/shared/models/proposal-route-id.ts';
import type { Event, EventSpeaker, Team, User } from '../../../prisma/generated/client.ts';
import { expect, test } from '../../fixtures.ts';
import { userLoggedFactory } from '../../helpers.ts';
import { NewProposalPage } from './new-proposal.page.ts';
import { SpeakerPage } from './speaker.page.ts';

test.describe('Speaker Page', () => {
  let team: Team;
  let event: Event;
  let speaker: User;
  let eventSpeaker: EventSpeaker;

  test.beforeEach(async ({ context }) => {
    const owner = await userLoggedFactory(context);
    speaker = await userFactory({
      attributes: {
        name: 'Alice Johnson',
        email: 'alice@example.com',
        bio: 'Experienced React developer.',
        company: 'Tech Corp',
        references: 'Previous speaking engagements at ReactConf.',
      },
    });

    team = await teamFactory({ owners: [owner] });
    event = await eventFactory({ team, traits: ['conference-cfp-open'] });
    eventSpeaker = await eventSpeakerFactory({ event, user: speaker });
  });

  test('displays speaker profile', async ({ page }) => {
    const speakerPage = new SpeakerPage(page);
    await speakerPage.goto(team.slug, event.slug, eventSpeaker.id);

    await expect(page.getByText('Alice Johnson')).toBeVisible();
    await expect(page.getByText('Tech Corp')).toBeVisible();
    await expect(speakerPage.proposalsHeader).toBeVisible();

    await expect(speakerPage.referencesSection).toBeVisible();
    await speakerPage.expandReferences();
    await expect(page.getByText('Previous speaking engagements')).toBeVisible();

    await expect(page.getByText('Proposals (0)')).toBeVisible();
    await expect(speakerPage.emptyState).toBeVisible();
  });

  test('displays proposals with status badges', async ({ page }) => {
    const talk = await talkFactory({ speakers: [speaker] });
    const proposal = await proposalFactory({ event, talk, attributes: { title: 'React Hooks Talk' } });

    const speakerPage = new SpeakerPage(page);
    await speakerPage.goto(team.slug, event.slug, eventSpeaker.id);

    await expect(page.getByText('Proposals (1)')).toBeVisible();
    await expect(page.getByText('React Hooks Talk')).toBeVisible();

    await speakerPage.clickProposal('React Hooks Talk');
    await expect(page).toHaveURL(
      `/team/${team.slug}/${event.slug}/proposals/${getProposalRouteId(proposal)}?speakers=${eventSpeaker.id}`,
    );
  });

  test('shows 404 for non-existent speaker', async ({ page }) => {
    await page.goto(`/team/${team.slug}/${event.slug}/speakers/non-existent-id`);
    await expect(page.getByText(/404|Not Found/i)).toBeVisible();
  });

  test('navigates to proposal creation with speaker preselected', async ({ page }) => {
    const speakerPage = new SpeakerPage(page);
    await speakerPage.goto(team.slug, event.slug, eventSpeaker.id);

    await speakerPage.clickNewProposal();

    await expect(page).toHaveURL(`/team/${team.slug}/${event.slug}/proposals/new?speaker=${eventSpeaker.id}`);

    const newProposalPage = new NewProposalPage(page);
    await newProposalPage.waitFor();

    await expect(page.getByText('Alice Johnson')).toBeVisible();
  });

  test('allows creating proposal with preselected speaker', async ({ page }) => {
    const speakerPage = new SpeakerPage(page);
    await speakerPage.goto(team.slug, event.slug, eventSpeaker.id);

    await speakerPage.clickNewProposal();

    const newProposalPage = new NewProposalPage(page);
    await newProposalPage.waitFor();

    await newProposalPage.talkForm.fillForm(
      'Speaker Preselected Proposal',
      'This proposal was created with a preselected speaker',
      'intermediate',
      'English',
      'https://example.com/references',
    );

    await newProposalPage.submitProposal();
    await expect(newProposalPage.toast).toHaveText('Proposal created successfully.');

    await expect(page.getByRole('heading', { name: 'Speaker Preselected Proposal' })).toBeVisible();
    await expect(page.getByText('Alice Johnson')).toBeVisible();
    await expect(page.getByText('Tech Corp')).toBeVisible();
  });
});

test.describe('New Proposal Button Permissions', () => {
  test.describe('As a reviewer', () => {
    let team: Team;
    let event: Event;
    let speaker: User;
    let eventSpeaker: EventSpeaker;

    test.beforeEach(async ({ context }) => {
      const reviewer = await userLoggedFactory(context);
      team = await teamFactory({ reviewers: [reviewer] });
      event = await eventFactory({ team, traits: ['conference-cfp-open'] });
      speaker = await userFactory();
      eventSpeaker = await eventSpeakerFactory({ event, user: speaker });
    });

    test('does not display new proposal button for reviewers', async ({ page }) => {
      const speakerPage = new SpeakerPage(page);
      await speakerPage.goto(team.slug, event.slug, eventSpeaker.id);

      await expect(speakerPage.newProposalButton).not.toBeVisible();
    });
  });
});
