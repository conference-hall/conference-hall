import { eventFactory } from 'tests/factories/events.ts';
import { eventFormatFactory } from 'tests/factories/formats.ts';
import { teamFactory } from 'tests/factories/team.ts';
import { expect, test } from '../../../fixtures.ts';
import { userLoggedFactory } from '../../../helpers.ts';
import { TracksSettingsPage } from './tracks-settings.page.ts';

const DEFAULT_COLOR_NAME = 'Color: #F3F4F6';

test('adds, edits and removes a format', async ({ context, page }) => {
  const user = await userLoggedFactory(context);
  const team = await teamFactory({ owners: [user] });
  const event = await eventFactory({ team, traits: ['conference-cfp-open'] });

  const tracksPage = new TracksSettingsPage(page);
  await tracksPage.goto(team.slug, event.slug);

  // New track format
  await tracksPage.newFormatButton.click();
  await tracksPage.formatModal.waitFor();
  await tracksPage.fill(tracksPage.nameInput, 'Quickie');
  await tracksPage.fill(tracksPage.descriptionInput, 'A short talk');
  await tracksPage.fill(tracksPage.durationInput, '15');
  await expect(tracksPage.colorButton).toHaveAccessibleName(DEFAULT_COLOR_NAME);
  await tracksPage.colorButton.click();
  await tracksPage.colorOption('Red').click();
  await expect(tracksPage.colorButton).toHaveAccessibleName('Color: Red');
  await tracksPage.saveFormatButton.click();

  // Check the new track format
  await expect(tracksPage.formatsList).toHaveCount(1);
  const format = tracksPage.formatsList.first();
  await expect(format).toContainText('Quickie');
  await expect(format).toContainText('A short talk');
  await expect(format).toContainText('15m');

  // Edit the track format
  await format.getByRole('button', { name: 'Edit' }).click();
  await tracksPage.formatModal.waitFor();
  await expect(tracksPage.nameInput).toHaveValue('Quickie');
  await expect(tracksPage.descriptionInput).toHaveValue('A short talk');
  await expect(tracksPage.durationInput).toHaveValue('15');
  await expect(tracksPage.colorButton).toHaveAccessibleName('Color: Red');
  await tracksPage.colorButton.click();
  await tracksPage.colorOption('Blue').click();
  await expect(tracksPage.colorButton).toHaveAccessibleName('Color: Blue');
  await tracksPage.fill(tracksPage.nameInput, 'Conference');
  await tracksPage.fill(tracksPage.descriptionInput, 'A long talk');
  await tracksPage.fill(tracksPage.durationInput, '45');
  await tracksPage.saveFormatButton.click();

  // Change the format settings
  await tracksPage.formatsRequiredSwitch.click();
  await expect(tracksPage.toast).toContainText('Track setting updated.');
  await tracksPage.formatsAllowMultipleSwitch.click();
  await expect(tracksPage.toast).toContainText('Track setting updated.');

  // Check the updated format settings
  await expect(tracksPage.formatsList).toHaveCount(1);
  await expect(format).toContainText('Conference');
  await expect(format).toContainText('A long talk');
  await expect(format).toContainText('45m');
  await expect(tracksPage.formatsRequiredSwitch).toBeChecked();
  await expect(tracksPage.formatsAllowMultipleSwitch).toBeChecked();

  // Delete a format
  await format.getByRole('button', { name: 'Delete' }).click();
  await expect(tracksPage.toast).toContainText('Track setting updated.');
  await expect(tracksPage.formatsList).toHaveCount(0);
});

test('adds, edits and removes a category', async ({ context, page }) => {
  const user = await userLoggedFactory(context);
  const team = await teamFactory({ owners: [user] });
  const event = await eventFactory({ team, traits: ['conference-cfp-open'] });

  const tracksPage = new TracksSettingsPage(page);
  await tracksPage.goto(team.slug, event.slug);

  // New track category
  await tracksPage.newCategoryButton.click();
  await tracksPage.categoryModal.waitFor();
  await tracksPage.fill(tracksPage.nameInput, 'Beginner');
  await tracksPage.fill(tracksPage.descriptionInput, 'For beginners');
  await expect(tracksPage.colorButton).toHaveAccessibleName(DEFAULT_COLOR_NAME);
  await tracksPage.colorButton.click();
  await tracksPage.colorOption('Red').click();
  await expect(tracksPage.colorButton).toHaveAccessibleName('Color: Red');
  await tracksPage.saveCategoryButton.click();

  // Check the new track category
  await expect(tracksPage.categoriesList).toHaveCount(1);
  const category = tracksPage.categoriesList.first();
  await expect(category).toContainText('Beginner');
  await expect(category).toContainText('For beginners');

  // Edit the track category
  await category.getByRole('button', { name: 'Edit' }).click();
  await tracksPage.categoryModal.waitFor();
  await expect(tracksPage.nameInput).toHaveValue('Beginner');
  await expect(tracksPage.descriptionInput).toHaveValue('For beginners');
  await expect(tracksPage.colorButton).toHaveAccessibleName('Color: Red');
  await tracksPage.colorButton.click();
  await tracksPage.colorOption('Blue').click();
  await expect(tracksPage.colorButton).toHaveAccessibleName('Color: Blue');
  await tracksPage.fill(tracksPage.nameInput, 'Intermediate');
  await tracksPage.fill(tracksPage.descriptionInput, 'For intermediates');
  await tracksPage.saveCategoryButton.click();

  // Change the category settings
  await tracksPage.categoriesRequiredSwitch.click();
  await expect(tracksPage.toast).toContainText('Track setting updated.');
  await tracksPage.categoriesAllowMultipleSwitch.click();
  await expect(tracksPage.toast).toContainText('Track setting updated.');

  // Check the updated category settings
  await expect(tracksPage.categoriesList).toHaveCount(1);
  await expect(category).toContainText('Intermediate');
  await expect(category).toContainText('For intermediates');
  await expect(tracksPage.categoriesRequiredSwitch).toBeChecked();
  await expect(tracksPage.categoriesAllowMultipleSwitch).toBeChecked();

  // Delete a category
  await category.getByRole('button', { name: 'Delete' }).click();
  await expect(tracksPage.toast).toContainText('Track setting updated.');
  await expect(tracksPage.formatsList).toHaveCount(0);
});

test('keeps format settings when toggled in quick succession', async ({ context, page }) => {
  const user = await userLoggedFactory(context);
  const team = await teamFactory({ owners: [user] });
  const event = await eventFactory({ team, traits: ['conference-cfp-open'] });
  await eventFormatFactory({ event });

  const tracksPage = new TracksSettingsPage(page);
  await tracksPage.goto(team.slug, event.slug);

  await page.route('**/settings/tracks.data', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await page.waitForTimeout(500);
    await route.continue().catch(() => {});
  });

  await tracksPage.formatsAllowMultipleSwitch.click();
  await tracksPage.formatsRequiredSwitch.click();
  await expect(tracksPage.formatsAllowMultipleSwitch).toBeChecked();
  await expect(tracksPage.formatsRequiredSwitch).toBeChecked();
  await expect(tracksPage.toast).toContainText('Track setting updated.');

  await page.reload();
  await expect(tracksPage.formatsAllowMultipleSwitch).toBeChecked();
  await expect(tracksPage.formatsRequiredSwitch).toBeChecked();
});
