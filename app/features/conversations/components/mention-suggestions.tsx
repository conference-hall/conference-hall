// `useFloating` exposes callback refs (`refs.setFloating`), none of which read `.current` during render.
// oxlint-disable react/refs
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { cx } from 'class-variance-authority';
import type { RefObject } from 'react';
import { useEffect, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '~/design-system/avatar.tsx';
import { Badge } from '~/design-system/badges.tsx';
import type { MentionableMember } from '~/shared/types/conversation.types.ts';
import { getCharacterRect } from './get-character-rect.ts';

type Props = {
  id: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  start: number;
  members: Array<MentionableMember>;
  activeIndex: number;
  onActivate: (index: number) => void;
  onSelect: (member: MentionableMember) => void;
};

export function MentionSuggestions({ id, textareaRef, start, members, activeIndex, onActivate, onSelect }: Props) {
  const { t } = useTranslation();

  const { refs, floatingStyles } = useFloating({
    placement: 'bottom-start',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setPositionReference } = refs;

  // Anchors the list to the `@` character.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    setPositionReference({
      contextElement: textarea,
      getBoundingClientRect: () => getCharacterRect(textarea, start),
    });
  }, [textareaRef, start, setPositionReference]);

  const activeId = getMentionOptionId(id, activeIndex);
  useEffect(() => {
    document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  return (
    <div
      ref={refs.setFloating}
      id={id}
      role="listbox"
      aria-label={t('common.conversation.mention.suggestions')}
      style={floatingStyles}
      className="z-40 max-h-60 w-70 max-w-full overflow-y-auto rounded-xl bg-white p-2 shadow-lg ring-1 ring-black/5"
    >
      {members.map((member, index) => (
        // The keyboard is handled by the textarea, which keeps the focus.
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
        <div
          key={member.userId}
          id={getMentionOptionId(id, index)}
          role="option"
          tabIndex={-1}
          aria-selected={index === activeIndex}
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => onActivate(index)}
          onClick={() => onSelect(member)}
          className={cx(
            'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium',
            index === activeIndex ? 'bg-gray-100 text-gray-900' : 'text-gray-700',
          )}
        >
          <span aria-hidden>
            <Avatar picture={member.picture} name={member.name} size="xs" aria-hidden />
          </span>
          <span className="grow truncate">{member.name}</span>
          <Badge compact>{t(`common.member.role.label.${member.role}`)}</Badge>
        </div>
      ))}
    </div>
  );
}

export function getMentionOptionId(listId: string, index: number) {
  return `${listId}-option-${index}`;
}
