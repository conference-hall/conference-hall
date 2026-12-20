import { eventCategoryFactory } from 'tests/factories/categories.ts';
import { conversationMessageFactory } from 'tests/factories/conversation-messages.ts';
import { conversationFactory } from 'tests/factories/conversations.ts';
import { eventFactory } from 'tests/factories/events.ts';
import { eventFormatFactory } from 'tests/factories/formats.ts';
import { eventProposalTagFactory } from 'tests/factories/proposal-tags.ts';
import { type ProposalFactory, proposalFactory } from 'tests/factories/proposals.ts';
import { reviewFactory } from 'tests/factories/reviews.ts';
import { surveyFactory } from 'tests/factories/surveys.ts';
import { talkFactory } from 'tests/factories/talks.ts';
import { teamFactory } from 'tests/factories/team.ts';
import { userFactory } from 'tests/factories/users.ts';
import { flags } from '~/shared/feature-flags/flags.server.ts';
import { formatMention } from '~/shared/mentions/mentions.ts';
import type { Event, Team, User } from '../../../prisma/generated/client.ts';
import { MessageBlockComponent } from '../../common/message-block.component.ts';
import { expect, test } from '../../fixtures.ts';
import { userLoggedFactory } from '../../helpers.ts';
import { ProposalPage } from './proposal.page.ts';
import { ProposalsListPage } from './proposals-list.page.ts';

test.describe('As owner', () => {
  let user: User;
  let team: Team;
  let event: Event;
  let event2: Event;
  let reviewer: User;
  let speaker1: User;
  let proposal: ProposalFactory;
  let proposal2: ProposalFactory;

  test.beforeEach(async ({ context }) => {
    user = await userLoggedFactory(context, { traits: ['clark-kent'] });
    reviewer = await userFactory({ traits: ['bruce-wayne'] });
    team = await teamFactory({ owners: [user], reviewers: [reviewer] });

    event = await eventFactory({ team, traits: ['conference-cfp-open', 'withSurveyConfig'] });
    const format1 = await eventFormatFactory({ event, attributes: { name: 'Format 1' } });
    const format2 = await eventFormatFactory({ event, attributes: { name: 'Format 2' } });
    const category1 = await eventCategoryFactory({ event, attributes: { name: 'Category 1' } });
    const category2 = await eventCategoryFactory({ event, attributes: { name: 'Category 2' } });
    const tag1 = await eventProposalTagFactory({ event, attributes: { name: 'Tag 1' } });
    await eventProposalTagFactory({ event, attributes: { name: 'Tag 2' } });

    speaker1 = await userFactory({
      attributes: {
        name: 'Marie Jane',
        email: 'marie@example.com',
        bio: 'MJ Bio',
        references: 'MJ References',
        location: 'Nantes',
        company: 'MJ Corp',
        socialLinks: ['https://github.com/mj'],
      },
    });
    const speaker2 = await userFactory({ attributes: { name: 'Robin' } });

    proposal = await proposalFactory({
      event,
      formats: [format1],
      categories: [category1],
      tags: [tag1],
      talk: await talkFactory({
        attributes: {
          title: 'Talk 1',
          abstract: 'Talk description',
          level: 'ADVANCED',
          references: 'My talk references',
          languages: ['fr'],
        },
        speakers: [speaker1, speaker2],
      }),
    });
    await proposalFactory({
      event,
      traits: ['accepted'],
      formats: [format2],
      categories: [category2],
      talk: await talkFactory({ attributes: { title: 'Talk 2' }, speakers: [speaker2] }),
    });

    await surveyFactory({
      event,
      user: speaker1,
      attributes: { answers: { accomodation: 'yes', transports: ['taxi', 'train'], info: 'Love you' } },
    });

    await reviewFactory({ proposal, user: reviewer, attributes: { note: 3, feeling: 'NEUTRAL' } });
    const reviewConversation = await conversationFactory({
      event,
      proposalId: proposal.id,
      type: 'PROPOSAL_REVIEW_COMMENTS',
    });
    await conversationMessageFactory({
      conversation: reviewConversation,
      sender: reviewer,
      attributes: { content: 'Hello world' },
      traits: ['withReaction'],
    });

    event2 = await eventFactory({
      team,
      attributes: {
        displayProposalsReviews: false,
        displayProposalsSpeakers: false,
        reviewEnabled: false,
        speakersConversationEnabled: false,
      },
    });
    proposal2 = await proposalFactory({
      attributes: { id: 'proposal-2' },
      event: event2,
      traits: ['accepted'],
      talk: await talkFactory({ attributes: { title: 'Talk 3' }, speakers: [speaker1, speaker2] }),
    });
  });

  test('mentions a team member in a comment', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await proposalPage.commentInput.pressSequentially('Hello @Bru');
    await expect(proposalPage.mentionSuggestions).toBeVisible();
    await expect(proposalPage.mentionOptions).toHaveCount(1);
    await expect(proposalPage.mentionOptions.first()).toContainText('Bruce Wayne');
    await expect(proposalPage.mentionOptions.first()).toContainText('Reviewer');

    await page.keyboard.press('Enter');
    await expect(proposalPage.mentionSuggestions).toBeHidden();
    await proposalPage.commentInput.pressSequentially('what do you think?');
    await proposalPage.commentButton.click();

    await expect(proposalPage.comments).toHaveCount(2);
    const newComment = proposalPage.comments.nth(1);
    await expect(newComment).toContainText('Hello @Bruce Wayne what do you think?');
    await expect(newComment).not.toContainText('@[Bruce Wayne]');
  });

  test('shows the comments mentioning the organizer until the proposal is opened', async ({ page }) => {
    const mentionedProposal = await proposalFactory({
      event,
      talk: await talkFactory({ attributes: { title: 'Talk mentioned' }, speakers: [speaker1] }),
    });
    const conversation = await conversationFactory({
      event,
      proposalId: mentionedProposal.id,
      type: 'PROPOSAL_REVIEW_COMMENTS',
    });
    await conversationMessageFactory({
      conversation,
      sender: reviewer,
      mentions: [user],
      attributes: { content: `${formatMention({ userId: user.id, name: user.name })} can you review this talk?` },
    });

    const proposalsPage = new ProposalsListPage(page);
    await proposalsPage.goto(team.slug, event.slug);
    await expect(proposalsPage.mentionedIndicator).toHaveCount(1);
    await expect(
      proposalsPage.proposals.filter({ hasText: 'Talk mentioned' }).getByText('You were mentioned'),
    ).toBeAttached();

    await proposalsPage.mentionsLink.click();
    await expect(page).toHaveURL(/messages=mentions/);
    await expect(proposalsPage.proposals).toHaveCount(1);
    await expect(proposalsPage.proposal('Talk mentioned')).toBeVisible();

    await proposalsPage.clickOnProposal('Talk mentioned');
    const proposalPage = new ProposalPage(page);
    await proposalPage.waitFor('Talk mentioned');
    await expect(proposalPage.mentionedButton).toBeVisible();
    await expect(proposalPage.comments).toHaveCount(1);
    await expect(proposalPage.comments.first()).toContainText('Mentioned you');
    await expect(proposalPage.comments.first()).toContainText(`@${user.name} can you review this talk?`);

    await proposalsPage.goto(team.slug, event.slug);
    await expect(proposalsPage.mentionedIndicator).toHaveCount(0);
    await expect(proposalsPage.mentionsLink).toBeHidden();
  });

  test('reviews the proposal with a keyboard shortcut', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await expect(page.getByLabel('Global review = 3')).toBeVisible();
    await proposalPage.pressReviewShortcut('1');
    await expect(page.getByLabel('Global review = 2')).toBeVisible();

    await page.reload();
    await proposalPage.waitFor(proposal.title);
    await expect(page.getByLabel('Global review = 2')).toBeVisible();
  });

  test('keeps the selected tab after an action and resets it on navigation', async ({ page }) => {
    await reviewFactory({ proposal, user, attributes: { note: 4, feeling: 'POSITIVE' } });

    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await proposalPage.reviewsTab.click();
    await expect(proposalPage.reviewsTab).toHaveAccessibleName('Reviews 2');

    await proposalPage.dismissReviewButton('Bruce Wayne').click();
    await expect(proposalPage.reviewsTab).toHaveAccessibleName('Reviews 1');
    await expect(proposalPage.reviewsTab).toHaveAttribute('aria-selected', 'true');

    await proposalPage.previousProposal.click();
    await expect(proposalPage.proposalTitle('Talk 2')).toBeVisible();
    await expect(proposalPage.teamTab).toHaveAttribute('aria-selected', 'true');
  });

  test('switches tabs with the keyboard and keeps hotkeys working', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await proposalPage.teamTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(proposalPage.reviewsTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.reviewsTab).toBeFocused();

    await proposalPage.pressReviewShortcut('1');
    await expect(proposalPage.globalReview(2)).toHaveCount(2);

    await proposalPage.pressReviewShortcut('p');
    await expect(proposalPage.proposalTitle('Talk 2')).toBeVisible();
  });

  test('opens the Reviews tab from the reviews link of the sidebar', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await expect(proposalPage.teamTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.reviewsLink).toHaveText('1 review');

    await proposalPage.reviewsLink.click();
    await expect(proposalPage.reviewsTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.reviews.filter({ hasText: 'Bruce Wayne' })).toBeVisible();
    await expect(proposalPage.discussionPanel).toBeInViewport();
  });

  test('displays proposal data and review the proposal', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Check proposal values
    await expect(page.getByText(proposal.title)).toBeVisible();
    await expect(page.getByText('Advanced')).toBeVisible();
    await expect(page.getByText('French')).toBeVisible();
    await expect(page.getByText('Talk description')).toBeVisible();
    await expect(page.getByText('Format 1')).toBeVisible();
    await expect(page.getByText('Category 1')).toBeVisible();
    await expect(page.getByText('Marie Jane')).toBeVisible();
    await expect(page.getByText('Robin')).toBeVisible();
    await proposalPage.referencesToggle.click();
    await expect(page.getByText('My talk references')).toBeVisible();
    await proposalPage.otherProposalsToggle.click();
    await expect(page.getByText('Talk 2')).toBeVisible();

    // Review proposal
    await expect(page.getByLabel('Global review = 3')).toBeVisible();
    await page.getByRole('button', { name: 'Favorite' }).click();
    await expect(page.getByLabel('Global review = 4')).toBeVisible();

    // Clear review by clicking active marker again
    await page.getByRole('button', { name: 'Favorite' }).click();
    await expect(page.getByLabel('Global review = 3')).toBeVisible();

    // Re-review after clearing
    await page.getByRole('button', { name: 'Favorite' }).click();
    await expect(page.getByLabel('Global review = 4')).toBeVisible();

    await expect(proposalPage.teamTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.teamTab).toHaveAccessibleName('Team 1');
    await expect(proposalPage.comments).toHaveCount(1);
    const commentEntry = proposalPage.comments.first();
    await expect(commentEntry).toContainText('Bruce Wayne');
    await expect(commentEntry).toContainText('Hello world');

    // Add a reaction on comment
    await commentEntry.getByRole('button', { name: 'Select a reaction' }).click();
    await page.getByRole('button', { name: 'Thumbs up' }).click();
    await expect(commentEntry.getByRole('button', { name: 'Thumbs up' })).toBeVisible();

    // Add a comment
    await proposalPage.fill(proposalPage.commentInput, 'This is a new comment');
    await proposalPage.commentButton.click();
    await expect(proposalPage.comments).toHaveCount(2);
    await expect(proposalPage.teamTab).toHaveAccessibleName('Team 2');
    await expect(proposalPage.teamTab).toHaveAttribute('aria-selected', 'true');
    const newComment = proposalPage.comments.nth(1);
    await expect(newComment).toContainText('Clark Kent');
    await expect(newComment).toContainText('This is a new comment');

    // Delete a comment
    const comment = new MessageBlockComponent(newComment, page);
    await comment.clickDelete();
    await expect(proposalPage.comments).toHaveCount(1);
    await expect(proposalPage.teamTab).toHaveAccessibleName('Team 1');

    await proposalPage.reviewsTab.click();
    await expect(proposalPage.reviewsTab).toHaveAccessibleName('Reviews 2');
    await expect(proposalPage.reviews).toHaveCount(3);
    await expect(proposalPage.reviews.filter({ hasText: 'Bruce Wayne' })).toBeVisible();
    await expect(proposalPage.reviews.filter({ hasText: 'Clark Kent' })).toBeVisible();
    await expect(proposalPage.reviews.last()).toContainText('Global review');

    // Check speaker profile
    const speakerDrawer = await proposalPage.clickOnSpeaker('Marie Jane');

    await expect(speakerDrawer.getByRole('heading', { name: 'Marie Jane' })).toBeVisible();
    await expect(speakerDrawer.getByText('MJ Corp')).toBeVisible();
    await expect(speakerDrawer.getByText('marie@example.com')).toBeVisible();
    await expect(speakerDrawer.getByText('MJ Bio')).toBeVisible();
    await expect(speakerDrawer.getByText('MJ References')).toBeVisible();
    await expect(speakerDrawer.getByText('Nantes')).toBeVisible();
    await expect(speakerDrawer.getByText('Yes')).toBeVisible();
    await expect(speakerDrawer.getByText('Taxi, Train')).toBeVisible();
    await expect(speakerDrawer.getByText('Love you')).toBeVisible();
    await speakerDrawer.getByRole('button', { name: 'Close' }).click();
  });

  test('navigates between proposals', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Previous proposal
    await proposalPage.previousProposal.click();
    await expect(page.getByText('1/2')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Talk 2' })).toBeVisible();

    // Next proposal
    await proposalPage.nextProposal.click();
    await expect(page.getByText('2/2')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Talk 1' })).toBeVisible();
  });

  test('navigates proposal with proposal id in URL', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.id, proposal.title);

    // Previous proposal
    await proposalPage.previousProposal.click();
    await expect(page.getByText('1/2')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Talk 2' })).toBeVisible();

    // Next proposal
    await proposalPage.nextProposal.click();
    await expect(page.getByText('2/2')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Talk 1' })).toBeVisible();
  });

  test('deliberates the proposal', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Default deliberation status
    await expect(proposalPage.deliberationStatus).toContainText('Pending');
    await expect(proposalPage.publishButton).not.toBeVisible();

    // Deliberate as accepted
    await proposalPage.deliberationStatus.click();
    await page.getByRole('option', { name: 'Accepted' }).click();
    await expect(proposalPage.deliberationStatus).toContainText('Accepted');
    await expect(proposalPage.publishButton).toBeVisible();

    // Publish accepted result
    await proposalPage.publishButton.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish result to speakers' }).click();
    await expect(proposalPage.deliberationStatus).toContainText('Waiting for confirmation');

    // Deliberate as rejected - handle confirmation dialog for published proposals
    page.on('dialog', (dialog) => dialog.accept());
    await proposalPage.deliberationStatus.click();
    await page.getByRole('option', { name: 'Rejected' }).click();
    await expect(proposalPage.deliberationStatus).toContainText('Rejected');
    await expect(proposalPage.publishButton).toBeVisible();

    // Publish rejected result
    await proposalPage.publishButton.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish result to speakers' }).click();
    await expect(proposalPage.deliberationStatus).toContainText('Rejected');
  });

  test('manage tags', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Check default tags
    await expect(page.getByText('Tag 1')).toBeVisible();
    await expect(page.getByText('Tag 2')).not.toBeVisible();

    // Select tags
    await proposalPage.tagsButton.click();
    await page.getByRole('listbox').waitFor();
    await page.getByRole('option', { name: 'Tag 1' }).click();
    await page.getByRole('option', { name: 'Tag 2' }).click();
    await proposalPage.tagsButton.click();

    // Check updated tags
    await expect(page.getByText('Tag 1')).not.toBeVisible();
    await expect(page.getByText('Tag 2')).toBeVisible();
  });

  test('manage speakers', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Check default speakers
    await expect(page.getByText('Marie Jane')).toBeVisible();
    await expect(page.getByText('Robin')).toBeVisible();

    // Remove a speaker and add it back
    await proposalPage.speakerPanel.togglePanel();
    await page.getByRole('listbox').waitFor();
    await page.getByRole('option', { name: 'Marie Jane' }).click();
    await proposalPage.speakerPanel.togglePanel();

    // Check speaker removed
    await expect(page.getByText('Marie Jane')).not.toBeVisible();
    await expect(page.getByText('Robin')).toBeVisible();

    // Add speaker back
    await proposalPage.speakerPanel.togglePanel();
    await page.getByRole('listbox').waitFor();
    await page.getByPlaceholder('Search...').fill('Marie');
    await page.getByRole('option', { name: 'Marie Jane' }).click();
    await proposalPage.speakerPanel.togglePanel();

    // Check speaker added back
    await expect(page.getByText('Marie Jane')).toBeVisible();
    await expect(page.getByText('Robin')).toBeVisible();

    // Create a speaker
    await proposalPage.speakerPanel.togglePanel();
    const createSpeakerModal = await proposalPage.speakerPanel.clickCreateSpeaker();
    await createSpeakerModal.emailInput.fill('new.speaker@example.com');
    await createSpeakerModal.nameInput.fill('Jane New Speaker');
    await createSpeakerModal.companyInput.fill('New Speaker Company');
    await createSpeakerModal.bioInput.fill('This is a bio for the new speaker');
    await createSpeakerModal.createSpeaker();
    await expect(page.getByText('Jane New Speaker')).toBeVisible();
  });

  test('manage formats', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Check default format
    await expect(page.getByText('Format 1')).toBeVisible();
    await expect(page.getByText('Format 2')).not.toBeVisible();

    // Change format
    await proposalPage.formatsButton.click();
    await page.getByRole('listbox').waitFor();
    await page.getByRole('option', { name: 'Format 1' }).click();
    await page.getByRole('option', { name: 'Format 2' }).click();
    await proposalPage.formatsButton.click();

    // Check format changed
    await expect(page.getByText('Format 1')).not.toBeVisible();
    await expect(page.getByText('Format 2')).toBeVisible();
  });

  test('manage categories', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Check default category
    await expect(page.getByText('Category 1')).toBeVisible();
    await expect(page.getByText('Category 2')).not.toBeVisible();

    // Change category
    await proposalPage.categoriesButton.click();
    await page.getByRole('listbox').waitFor();
    await page.getByRole('option', { name: 'Category 1' }).click();
    await page.getByRole('option', { name: 'Category 2' }).click();
    await proposalPage.categoriesButton.click();

    // Check category changed
    await expect(page.getByText('Category 1')).not.toBeVisible();
    await expect(page.getByText('Category 2')).toBeVisible();
  });

  test('edit proposal', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    const talkEdit = await proposalPage.clickOnEdit();
    await talkEdit.waitFor();

    // check original talk values'
    await expect(talkEdit.titleInput).toHaveValue(proposal.title);
    await expect(talkEdit.abstractInput).toHaveValue(proposal.abstract);
    await expect(talkEdit.languageSelect.selected('French')).toBeVisible();

    // edits the talk
    await talkEdit.waitFor();
    await talkEdit.fillForm('New title', 'New abstract', 'BEGINNER', 'English', 'New references');
    await talkEdit.save();
    await expect(talkEdit.toast).toHaveText('Proposal saved.');

    // checks edited talk values
    await expect(page.getByRole('main').getByRole('heading', { name: 'New title' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('paragraph').filter({ hasText: 'New abstract' })).toBeVisible();
    await expect(page.getByRole('main').getByText('Beginner')).toBeVisible();
    await expect(page.getByRole('main').getByText('French')).toBeVisible();
    await expect(page.getByRole('main').getByText('English')).toBeVisible();

    await proposalPage.referencesToggle.click();
    await expect(page.getByText('New references')).toBeVisible();
  });

  test('hides reviews, speakers following event settings', async ({ page }) => {
    await flags.set('speakersCommunication', true);

    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event2.slug, proposal2.routeId, proposal2.title);

    await expect(page.getByRole('heading', { name: 'Global review' })).not.toBeVisible();
    await expect(page.getByText('Marie Jane')).not.toBeVisible();
    await expect(page.getByText('Robin')).not.toBeVisible();
    await expect(proposalPage.teamTab).toBeVisible();
    await expect(proposalPage.reviewsTab).not.toBeVisible();
    await expect(proposalPage.speakersTab).not.toBeVisible();
    await expect(proposalPage.reviewsLink).not.toBeVisible();
  });

  test('opens speaker details and edit pages from drawer', async ({ page }) => {
    const proposalPage = new ProposalPage(page);

    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);
    const speakerDrawer = await proposalPage.clickOnSpeaker('Marie Jane');

    const detailsButton = speakerDrawer.getByRole('link', { name: 'Details' });
    await expect(detailsButton).toBeVisible();
    await detailsButton.click();
    await expect(page.getByRole('heading', { name: 'Marie Jane' })).toBeVisible();

    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);
    const speakerDrawer2 = await proposalPage.clickOnSpeaker('Marie Jane');

    const editButton = speakerDrawer2.getByRole('link', { name: 'Edit' });
    await expect(editButton).toBeVisible();
    await editButton.click();
    await expect(page.getByRole('heading', { name: 'Edit speaker Marie Jane' })).toBeVisible();
  });

  test('stacks the blocks on a mobile viewport', async ({ page }) => {
    await flags.set('speakersCommunication', true);
    await page.setViewportSize({ width: 390, height: 900 });

    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    const talkY = await proposalPage.top(proposalPage.proposalTitle('Talk 1'));
    const metadataY = await proposalPage.top(proposalPage.tagsButton);
    const reviewY = await proposalPage.top(proposalPage.yourReviewHeading);
    const discussionY = await proposalPage.top(proposalPage.tablist);
    expect(talkY).toBeLessThan(metadataY);
    expect(metadataY).toBeLessThan(reviewY);
    expect(reviewY).toBeLessThan(discussionY);

    const tabsY = await Promise.all(
      [proposalPage.teamTab, proposalPage.reviewsTab, proposalPage.speakersTab].map((tab) => proposalPage.top(tab)),
    );
    expect(new Set(tabsY).size).toBe(1);
    await expect(proposalPage.teamTab).toHaveAccessibleName('Team 1 1 new message');
  });

  test('keeps the page usable on a very narrow viewport', async ({ page }) => {
    await flags.set('speakersCommunication', true);
    await page.setViewportSize({ width: 340, height: 900 });

    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    expect(await proposalPage.hasHorizontalScroll()).toBe(false);
    const tabsY = await Promise.all(
      [proposalPage.teamTab, proposalPage.reviewsTab, proposalPage.speakersTab].map((tab) => proposalPage.top(tab)),
    );
    expect(new Set(tabsY).size).toBe(1);
    await expect(proposalPage.teamTab).toHaveAccessibleName('Team 1 new message');
  });

  test('shows the new speaker message from the new messages pill', async ({ page }) => {
    await flags.set('speakersCommunication', true);
    await page.setViewportSize({ width: 1280, height: 400 });

    const otherProposal = await proposalFactory({
      event,
      talk: await talkFactory({ attributes: { title: 'Talk 4' }, speakers: [speaker1] }),
    });
    const conversation = await conversationFactory({
      event,
      proposalId: otherProposal.id,
      type: 'PROPOSAL_SPEAKER_CONVERSATION',
    });
    await conversationMessageFactory({
      conversation,
      sender: speaker1,
      role: 'SPEAKER',
      attributes: { content: 'Hello from speaker' },
    });

    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, otherProposal.routeId, otherProposal.title);

    await expect(proposalPage.newMessagesPill).toHaveText('1 new message');
    await expect(proposalPage.tablist).not.toBeInViewport();

    await proposalPage.newMessagesPill.click();
    await expect(proposalPage.speakersTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.speakerMessage('Hello from speaker')).toBeInViewport();
  });

  test('manages speaker conversation in the speakers tab', async ({ page }) => {
    await flags.set('speakersCommunication', true);

    const proposalPage = new ProposalPage(page);
    const conversation = await conversationFactory({
      event,
      proposalId: proposal.id,
      type: 'PROPOSAL_SPEAKER_CONVERSATION',
    });
    await conversationMessageFactory({
      conversation,
      sender: speaker1,
      role: 'SPEAKER',
      attributes: { content: 'Hello from speaker' },
    });
    await conversationMessageFactory({
      conversation,
      sender: user,
      role: 'ORGANIZER',
      attributes: { content: 'Hello from organizer' },
    });

    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await proposalPage.speakersTab.click();
    await expect(proposalPage.speakersTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.speakersTab).toHaveAccessibleName('Speakers 2 1 new message');
    const panel = proposalPage.discussionPanel;
    await expect(panel.getByText('Hello from speaker')).toBeVisible();
    await expect(panel.getByText('Hello from organizer')).toBeVisible();

    await proposalPage.sendSpeakerMessage('New message from organizer');
    await expect(panel.getByText('New message from organizer')).toBeVisible();
    await expect(proposalPage.speakersTab).toHaveAccessibleName('Speakers 3');

    // We test edit and delete on second message because optimistic rendering
    // make it flaky with playwright automation tests
    const messages = await proposalPage.getSpeakerMessages();

    await messages[1].editMessage('Updated message from organizer');
    await expect(panel.getByText('Updated message from organizer')).toBeVisible();
    await expect(proposalPage.speakersTab).toHaveAttribute('aria-selected', 'true');

    await messages[1].clickDelete();
    await expect(panel.getByText('Updated message from organizer')).not.toBeVisible();
    await expect(proposalPage.speakersTab).toHaveAttribute('aria-selected', 'true');
    await expect(proposalPage.speakersTab).toHaveAccessibleName('Speakers 2');
  });

  test('archives and restores a proposal', async ({ page }) => {
    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    // Verify proposal is not archived initially
    await expect(page.getByText(/Archived at/)).not.toBeVisible();
    await expect(proposalPage.deliberationStatus).toBeEnabled();

    // Archive the proposal
    await proposalPage.archiveProposal();
    await expect(page.getByText('Proposal archived.')).toBeVisible();

    // Verify proposal is archived
    await expect(page.getByText(/Archived at/)).toBeVisible();
    await expect(proposalPage.deliberationStatus).toBeDisabled();

    // Restore the proposal
    await proposalPage.restoreProposal();
    await expect(page.getByText('Proposal restored.')).toBeVisible();

    // Wait for archived indicator to disappear (ensures page has updated)
    await expect(page.getByText(/Archived at/)).not.toBeVisible();
    await expect(proposalPage.deliberationStatus).toBeEnabled();
  });
});

test.describe('As reviewer', () => {
  test('does not show proposal status panel', async ({ page, context }) => {
    const reviewer = await userLoggedFactory(context);
    const team = await teamFactory({ reviewers: [reviewer] });
    const event = await eventFactory({ team, traits: ['conference-cfp-open', 'withSurveyConfig'] });
    const proposal = await proposalFactory({ event, talk: await talkFactory({ speakers: [reviewer] }) });

    const proposalPage = new ProposalPage(page);
    await proposalPage.goto(team.slug, event.slug, proposal.routeId, proposal.title);

    await expect(page.getByRole('heading', { name: 'Proposal status' })).not.toBeVisible();
  });
});
