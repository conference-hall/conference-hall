import { Tab, TabGroup, TabList } from '@headlessui/react';
import { useRef } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { i18nTest } from 'tests/i18n-helpers.ts';
import { page, userEvent } from 'vitest/browser';
import type { Message } from '~/shared/types/conversation.types.ts';
import type { DiscussionTab } from './discussion/discussion-card.tsx';
import { NavigationHeader } from './navigation-header.tsx';

describe('NavigationHeader', () => {
  const message = (id: string, isNew: boolean): Message => ({
    id,
    sender: { userId: 'u1', name: 'Bruce Wayne', picture: null },
    content: 'Hello',
    reactions: [],
    sentAt: new Date(),
    isNew,
  });

  const renderComponent = (
    activity: [Array<Message>, Array<Message>] = [[], []],
    onSelectDiscussionTab: (tab: DiscussionTab) => void = vi.fn(),
    speakersConversationEnabled = true,
    { next, previous }: { next?: string; previous?: string } = { next: 'p3', previous: 'p1' },
  ) => {
    const activityPromise = Promise.resolve(activity);

    function Page() {
      const pageRef = useRef<HTMLElement>(null);
      return (
        <I18nextProvider i18n={i18nTest}>
          <main ref={pageRef}>
            <NavigationHeader
              team="t1"
              event="e1"
              current={2}
              total={3}
              reviewed={1}
              next={next}
              previous={previous}
              pageRef={pageRef}
              activityPromise={activityPromise}
              speakersConversationEnabled={speakersConversationEnabled}
              onSelectDiscussionTab={onSelectDiscussionTab}
            />
            <TabGroup>
              <TabList>
                <Tab>First tab</Tab>
                <Tab>Second tab</Tab>
              </TabList>
            </TabGroup>
          </main>
          <button type="button">Outside</button>
        </I18nextProvider>
      );
    }
    const RouteStub = createRoutesStub([
      { path: '/team/:team/:event/proposals/p2', Component: Page },
      { path: '/team/:team/:event/proposals/p3', Component: () => <h1>Next proposal</h1> },
      { path: '/team/:team/:event/proposals/p1', Component: () => <h1>Previous proposal</h1> },
    ]);
    return page.render(<RouteStub initialEntries={['/team/t1/e1/proposals/p2']} />);
  };

  it('goes to the next proposal with n', async () => {
    await renderComponent();

    await userEvent.keyboard('n');

    await expect.element(page.getByRole('heading', { name: 'Next proposal' })).toBeInTheDocument();
  });

  it('goes to the previous proposal with p', async () => {
    await renderComponent();

    await userEvent.keyboard('p');

    await expect.element(page.getByRole('heading', { name: 'Previous proposal' })).toBeInTheDocument();
  });

  it('goes to the next proposal with the right arrow', async () => {
    await renderComponent();

    await userEvent.keyboard('{ArrowRight}');

    await expect.element(page.getByRole('heading', { name: 'Next proposal' })).toBeInTheDocument();
  });

  it('goes to the previous proposal with the left arrow', async () => {
    await renderComponent();

    await userEvent.keyboard('{ArrowLeft}');

    await expect.element(page.getByRole('heading', { name: 'Previous proposal' })).toBeInTheDocument();
  });

  it('stays on the proposal with the arrows when there is no next or previous proposal', async () => {
    await renderComponent([[], []], vi.fn(), true, {});

    await userEvent.keyboard('{ArrowRight}{ArrowLeft}');

    await expect.element(page.getByText('2/3')).toBeInTheDocument();
  });

  it('ignores the arrows with a modifier key', async () => {
    await renderComponent();

    await userEvent.keyboard('{Alt>}{ArrowLeft}{/Alt}{Shift>}{ArrowRight}{/Shift}');

    await expect.element(page.getByText('2/3')).toBeInTheDocument();
  });

  it('lets the focused tab handle the arrows', async () => {
    await renderComponent();
    (page.getByRole('tab', { name: 'First tab' }).element() as HTMLElement).focus();

    await userEvent.keyboard('{ArrowRight}');

    await expect.element(page.getByRole('tab', { name: 'Second tab' })).toHaveFocus();
    await expect.element(page.getByText('2/3')).toBeInTheDocument();
  });

  it('moves only once while a navigation key is held down', async () => {
    await renderComponent();

    const keydown = (repeat: boolean) =>
      new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', repeat, bubbles: true, cancelable: true });
    const press = keydown(false);
    const autoRepeat = keydown(true);
    document.body.dispatchEvent(press);
    document.body.dispatchEvent(autoRepeat);

    expect(press.defaultPrevented).toBe(true);
    expect(autoRepeat.defaultPrevented).toBe(false);
  });

  it('lets keys through when the focus is outside the page', async () => {
    await renderComponent();
    const outside = page.getByRole('button', { name: 'Outside' }).element() as HTMLElement;
    outside.focus();

    const event = new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', bubbles: true, cancelable: true });
    outside.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    await expect.element(page.getByRole('button', { name: 'Outside' })).toBeInTheDocument();
  });

  it('selects the Team tab from the new messages pill when a review comment is new', async () => {
    const onSelectDiscussionTab = vi.fn();
    await renderComponent([[message('c1', true)], [message('m1', true)]], onSelectDiscussionTab);

    await page.getByRole('button', { name: '2 new messages' }).click();

    expect(onSelectDiscussionTab).toHaveBeenCalledWith('comments');
  });

  it('selects the Speakers tab from the new messages pill when only speaker messages are new', async () => {
    const onSelectDiscussionTab = vi.fn();
    await renderComponent([[message('c1', false)], [message('m1', true)]], onSelectDiscussionTab);

    await page.getByRole('button', { name: '1 new message' }).click();

    expect(onSelectDiscussionTab).toHaveBeenCalledWith('speakers');
  });

  it('ignores new speaker messages when the Speakers tab is hidden', async () => {
    const onSelectDiscussionTab = vi.fn();
    await renderComponent([[message('c1', true)], [message('m1', true)]], onSelectDiscussionTab, false);

    await page.getByRole('button', { name: '1 new message' }).click();

    expect(onSelectDiscussionTab).toHaveBeenCalledWith('comments');
  });

  it('shows no new messages pill when only speaker messages are new and the Speakers tab is hidden', async () => {
    await renderComponent([[message('c1', false)], [message('m1', true)]], vi.fn(), false);

    await expect.element(page.getByText('2/3')).toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: /new message/ })).not.toBeInTheDocument();
  });
});
