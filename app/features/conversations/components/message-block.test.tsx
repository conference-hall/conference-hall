import { I18nextProvider } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { i18nTest } from 'tests/i18n-helpers.ts';
import { page } from 'vitest/browser';
import { UserProvider } from '~/app-platform/components/user-context.tsx';
import type { Message } from '~/shared/types/conversation.types.ts';
import type { AuthenticatedUser } from '~/shared/types/user.types.ts';
import { MessageBlock } from './message-block.tsx';

describe('MessageBlock component', () => {
  const mockUser: AuthenticatedUser = {
    id: 'user-1',
    uid: 'user-uid-1',
    name: 'John Doe',
    email: 'john@example.com',
    picture: null,
    role: 'user',
    notificationsUnreadCount: 0,
    hasTeamAccess: true,
    teams: [],
  };

  const message: Message = {
    id: 'msg-1',
    sender: { userId: 'user-1', name: 'John Doe', picture: null, role: 'SPEAKER' },
    content: 'Test message content',
    reactions: [],
    sentAt: new Date('2023-01-01T10:00:00Z'),
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2023-01-01T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderComponent = (props = {}, user = mockUser) => {
    const RouteStub = createRoutesStub([
      {
        path: '/',
        action: async () => null,
        Component: () => (
          <UserProvider user={user}>
            <I18nextProvider i18n={i18nTest}>
              <MessageBlock message={message} channel="speaker" {...props} />
            </I18nextProvider>
          </UserProvider>
        ),
      },
    ]);
    return page.render(<RouteStub initialEntries={['/']} />);
  };

  it('renders message content and sender', async () => {
    await renderComponent();

    await expect.element(page.getByText('John Doe')).toBeInTheDocument();
    await expect.element(page.getByText('Test message content')).toBeInTheDocument();
    await expect.element(page.getByText('SPEAKER')).toBeInTheDocument();
  });

  it('hides role badge when showRoleBadge is false', async () => {
    await renderComponent({ showRoleBadge: false });

    await expect.element(page.getByText('John Doe')).toBeInTheDocument();
    await expect.element(page.getByText('SPEAKER')).not.toBeInTheDocument();
  });

  it('applies blue ring when isNew is true', async () => {
    await renderComponent({ isNew: true });

    const messageEl = page.getByText('Test message content').element().closest(`#${message.id}`);
    expect(messageEl?.className).toContain('ring-blue-400');
    expect(messageEl?.className).not.toContain('ring-gray-200');
  });

  it('applies gray ring when isNew is false', async () => {
    await renderComponent({ isNew: false });

    const messageEl = page.getByText('Test message content').element().closest(`#${message.id}`);
    expect(messageEl?.className).toContain('ring-gray-200');
    expect(messageEl?.className).not.toContain('ring-blue-400');
  });

  it('drops the ring and labels a new message when plain', async () => {
    await renderComponent({ plain: true, isNew: true });

    const messageEl = page.getByText('Test message content').element().closest(`#${message.id}`);
    expect(messageEl?.className).not.toContain('ring-');
    await expect.element(page.getByText('New', { exact: true })).toBeInTheDocument();
  });

  it('renders mentions with the current name of the users', async () => {
    const mentions = [{ userId: 'user-2', name: 'Bruce Wayne' }];
    await renderComponent({ message: { ...message, content: 'Ask @[Old name](user-2) please', mentions } });

    await expect.element(page.getByText('@Bruce Wayne')).toHaveClass('font-semibold');
    await expect.element(page.getByText('Ask @Bruce Wayne please')).toBeInTheDocument();
    await expect.element(page.getByText('Mentioned you')).not.toBeInTheDocument();
  });

  it('highlights a mention of the current user', async () => {
    const mentions = [{ userId: 'user-1', name: 'John Doe' }];
    await renderComponent({ message: { ...message, content: 'Ask @[John Doe](user-1)', mentions } });

    await expect.element(page.getByText('@John Doe')).toHaveClass('bg-indigo-100');
    await expect.element(page.getByText('Mentioned you')).toBeInTheDocument();
  });

  it('renders the content as is when the message has no mentions', async () => {
    await renderComponent({ message: { ...message, content: 'See @[types](node)' } });

    await expect.element(page.getByText('See @[types](node)')).toBeInTheDocument();
  });

  it('renders message with reactions', async () => {
    const messageWithReactions: Message = {
      ...message,
      reactions: [
        {
          code: 'tada',
          reacted: true,
          reactedBy: [{ userId: 'user-1', name: 'John Doe' }],
        },
      ],
    };

    await renderComponent({ message: messageWithReactions });

    await expect.element(page.getByText('🎉')).toBeInTheDocument();
  });
});
