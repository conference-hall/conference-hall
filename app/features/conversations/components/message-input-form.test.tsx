import { I18nextProvider } from 'react-i18next';
import { createRoutesStub } from 'react-router';
import { i18nTest } from 'tests/i18n-helpers.ts';
import { page, userEvent } from 'vitest/browser';
import { MESSAGE_MAX_LENGTH, type MentionableMember, type Message } from '~/shared/types/conversation.types.ts';
import { MessageInputForm } from './message-input-form.tsx';

describe('MessageInputForm component', () => {
  const onSubmit = vi.fn();
  const renderComponent = (props = {}) => {
    const RouteStub = createRoutesStub([
      {
        path: '/',
        action: async ({ request }) => {
          onSubmit(Object.fromEntries(await request.formData()));
          return null;
        },
        Component: () => (
          <I18nextProvider i18n={i18nTest}>
            <MessageInputForm channel="speaker" placeholder="Type a message..." inputLabel="Message input" {...props} />
          </I18nextProvider>
        ),
      },
    ]);
    return page.render(<RouteStub initialEntries={['/']} />);
  };

  it('renders form with textarea and submit button', async () => {
    await renderComponent({ buttonLabel: 'Send' });

    await expect.element(page.getByRole('textbox', { name: 'Message input' })).toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Send', exact: false })).toBeInTheDocument();
  });

  it('renders with default value when editing message', async () => {
    const message: Message = {
      id: 'msg-1',
      sender: { userId: 'user-1', name: 'John Doe', picture: null },
      content: 'Existing message',
      reactions: [],
      sentAt: new Date(),
    };

    await renderComponent({ message });

    const textarea = page.getByRole('textbox', { name: 'Message input' });
    expect(textarea).toHaveValue('Existing message');
  });

  it('caps the textarea to the maximum message length', async () => {
    await renderComponent();

    const textarea = page.getByRole('textbox', { name: 'Message input' });
    expect(textarea.element()).toHaveAttribute('maxlength', String(MESSAGE_MAX_LENGTH));
  });

  it('renders a live character counter that updates while typing', async () => {
    await renderComponent();

    await expect.element(page.getByText(`0 / ${MESSAGE_MAX_LENGTH}`)).toBeInTheDocument();

    await page.getByRole('textbox', { name: 'Message input' }).fill('hello');
    await expect.element(page.getByText(`5 / ${MESSAGE_MAX_LENGTH}`)).toBeInTheDocument();
  });

  it('initializes the character counter from an existing message', async () => {
    const message: Message = {
      id: 'msg-1',
      sender: { userId: 'user-1', name: 'John Doe', picture: null },
      content: 'Existing message',
      reactions: [],
      sentAt: new Date(),
    };

    await renderComponent({ message });

    await expect.element(page.getByText(`16 / ${MESSAGE_MAX_LENGTH}`)).toBeInTheDocument();
  });

  it('renders cancel button when onClose is provided', async () => {
    const onClose = vi.fn();
    await renderComponent({ onClose, buttonLabel: 'Save' });

    await expect.element(page.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Save', exact: false })).toBeInTheDocument();

    const cancelButton = page.getByRole('button', { name: 'Cancel' });
    await cancelButton.click();
    expect(onClose).toHaveBeenCalledOnce();
  });

  describe('mentions', () => {
    const mentionableMembers: Array<MentionableMember> = [
      { userId: 'user-1', name: 'Peter Parker', picture: null, role: 'REVIEWER' },
      { userId: 'user-2', name: 'Pepper Potts', picture: null, role: 'OWNER' },
      { userId: 'user-3', name: 'Diana Prince', picture: null, role: 'MEMBER' },
    ];

    const textarea = page.getByRole('textbox', { name: 'Message input' });
    const options = page.getByRole('option');

    it('suggests the members matching the text typed after @', async () => {
      await renderComponent({ mentionableMembers });
      await userEvent.type(textarea, 'Adding @pe');

      await expect.element(page.getByRole('listbox', { name: 'Team members to mention' })).toBeInTheDocument();
      expect(options.elements().map((option) => option.textContent)).toEqual([
        expect.stringContaining('Peter ParkerReviewer'),
        expect.stringContaining('Pepper PottsOwner'),
      ]);
    });

    it('selects a member with the keyboard and submits the encoded mention', async () => {
      await renderComponent({ mentionableMembers, buttonLabel: 'Send' });
      await userEvent.type(textarea, 'Adding @pe');
      await expect.element(options.nth(0)).toHaveAttribute('aria-selected', 'true');

      await userEvent.keyboard('{ArrowDown}');
      await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'true');
      await expect.element(textarea).toHaveAttribute('aria-activedescendant', options.nth(1).element().id);

      await userEvent.keyboard('{Enter}');
      await expect.element(textarea).toHaveValue('Adding @Pepper Potts ');
      await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
      await expect.element(page.getByText(`21 / ${MESSAGE_MAX_LENGTH}`)).toBeInTheDocument();

      await userEvent.keyboard('hello');
      await page.getByRole('button', { name: 'Send', exact: false }).click();

      await vi.waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'Adding @[Pepper Potts](user-2) hello' }),
        ),
      );
      await expect.element(textarea).toHaveValue('');
    });

    it('selects a member with the mouse and keeps the focus in the textarea', async () => {
      await renderComponent({ mentionableMembers });
      await userEvent.type(textarea, '@');

      await page.getByRole('option', { name: /Diana Prince/ }).click();

      await expect.element(textarea).toHaveValue('@Diana Prince ');
      await expect.element(textarea).toHaveFocus();
    });

    it('closes the suggestions with Escape without closing the form', async () => {
      const onClose = vi.fn();
      await renderComponent({ mentionableMembers, onClose });
      await userEvent.type(textarea, '@pe');
      await expect.element(page.getByRole('listbox')).toBeInTheDocument();

      await userEvent.keyboard('{Escape}');
      await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      await userEvent.keyboard('{Escape}');
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('submits plain text once the text of a mention is edited', async () => {
      await renderComponent({ mentionableMembers, buttonLabel: 'Send' });
      await userEvent.type(textarea, '@diana');
      await userEvent.keyboard('{Enter}{Backspace}{Backspace}');
      await page.getByRole('button', { name: 'Send', exact: false }).click();

      await vi.waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ message: '@Diana Princ' })),
      );
    });

    it('shows the mentions of an edited message by name and submits them encoded', async () => {
      const message: Message = {
        id: 'msg-1',
        sender: { userId: 'user-9', name: 'John Doe', picture: null },
        content: 'Hi @[Diana Prince](user-3)',
        mentions: [{ userId: 'user-3', name: 'Diana Prince' }],
        reactions: [],
        sentAt: new Date(),
      };
      await renderComponent({ mentionableMembers, message, buttonLabel: 'Send' });
      await expect.element(textarea).toHaveValue('Hi @Diana Prince');

      await userEvent.click(textarea);
      await userEvent.keyboard('{End}!');
      await page.getByRole('button', { name: 'Send', exact: false }).click();

      await vi.waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith(
          expect.objectContaining({ id: 'msg-1', message: 'Hi @[Diana Prince](user-3)!' }),
        ),
      );
    });

    it('does not suggest anything without mentionable members', async () => {
      await renderComponent();
      await userEvent.type(textarea, '@pe');

      await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
    });
  });
});
