import type { KeyboardEvent, RefObject } from 'react';
import { useRef, useState } from 'react';
import { decodeMentions, encodeMentions, type MentionRange } from '~/shared/mentions/mentions.ts';
import type { MentionableMember } from '~/shared/types/conversation.types.ts';
import { filterMembers, getMentionQuery, type MentionQuery, updateMentionRanges } from '../models/mention-input.ts';

type Options = {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  members: Array<MentionableMember>;
  content: string;
};

/**
 * Autocompletes team members in a textarea. The textarea holds the text as it reads (`@Name`), the positions of the
 * mentions are tracked aside and put back in the content with `encode`.
 */
export function useMentionInput({ textareaRef, members, content }: Options) {
  const [initial] = useState(() => decodeMentions(content));
  const textRef = useRef(initial.text);
  const rangesRef = useRef<Array<MentionRange>>(initial.ranges);
  const dismissedStartRef = useRef<number | null>(null);

  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const suggestions = query ? filterMembers(members, query.text) : [];
  const isOpen = suggestions.length > 0;

  const updateQuery = () => {
    const textarea = textareaRef.current;
    if (!textarea || members.length === 0) return;

    const { value, selectionStart, selectionEnd } = textarea;
    const next = selectionStart === selectionEnd ? getMentionQuery(value, selectionStart, rangesRef.current) : null;
    if (next?.start === query?.start && next?.text === query?.text) return;

    if (next?.start !== dismissedStartRef.current) dismissedStartRef.current = null;
    setQuery(dismissedStartRef.current === null ? next : null);
    setActiveIndex(0);
  };

  const onTextChange = () => {
    const text = textareaRef.current?.value ?? '';
    rangesRef.current = updateMentionRanges(textRef.current, text, rangesRef.current);
    textRef.current = text;
    updateQuery();
  };

  const close = () => setQuery(null);

  const dismiss = () => {
    dismissedStartRef.current = query?.start ?? null;
    close();
  };

  const select = (member: MentionableMember) => {
    const textarea = textareaRef.current;
    if (!textarea || !query) return;

    const { start } = query;
    const label = `@${member.name}`;
    const end = start + 1 + query.text.length;
    const followedBySpace = textarea.value[end] === ' ';
    const replacement = `${label} `;
    const replacedEnd = followedBySpace ? end + 1 : end;
    const length = textarea.value.length - (replacedEnd - start) + replacement.length;
    if (textarea.maxLength >= 0 && length > textarea.maxLength) return close();

    textarea.focus();
    textarea.setRangeText(replacement, start, replacedEnd, 'end');
    // Fires `onChange`, so the form is updated as if the mention had been typed.
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    rangesRef.current = [
      ...rangesRef.current,
      { userId: member.userId, name: member.name, start, end: start + label.length },
    ];
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isOpen || event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;

    switch (event.key) {
      case 'ArrowDown':
        setActiveIndex((activeIndex + 1) % suggestions.length);
        break;
      case 'ArrowUp':
        setActiveIndex((activeIndex - 1 + suggestions.length) % suggestions.length);
        break;
      case 'Enter':
      case 'Tab':
        if (event.shiftKey) return;
        select(suggestions[activeIndex]);
        break;
      case 'Escape':
        dismiss();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const encode = () => encodeMentions(textRef.current, rangesRef.current);

  const reset = () => {
    textRef.current = initial.text;
    rangesRef.current = initial.ranges;
    dismissedStartRef.current = null;
    close();
  };

  return {
    initialText: initial.text,
    isOpen,
    suggestions,
    activeIndex,
    start: query?.start ?? 0,
    setActiveIndex,
    select,
    encode,
    reset,
    onTextChange,
    onSelectionChange: updateQuery,
    onKeyDown,
    onBlur: close,
  };
}
