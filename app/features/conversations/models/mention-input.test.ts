import { decodeMentions, encodeMentions } from '~/shared/mentions/mentions.ts';
import type { MentionableMember } from '~/shared/types/conversation.types.ts';
import { filterMembers, getMentionQuery, updateMentionRanges } from './mention-input.ts';

const member = (name: string): MentionableMember => ({ userId: name, name, picture: null, role: 'MEMBER' });

describe('getMentionQuery', () => {
  it('returns the text typed after the @', () => {
    expect(getMentionQuery('Adding @pe', 10, [])).toEqual({ start: 7, text: 'pe' });
    expect(getMentionQuery('@', 1, [])).toEqual({ start: 0, text: '' });
    expect(getMentionQuery('(@peter pa', 10, [])).toEqual({ start: 1, text: 'peter pa' });
  });

  it('only reads the text before the caret', () => {
    expect(getMentionQuery('@peter is here', 3, [])).toEqual({ start: 0, text: 'pe' });
  });

  it('returns null without an @, inside an email or on another line', () => {
    expect(getMentionQuery('Hello', 5, [])).toBeNull();
    expect(getMentionQuery('bruce@wayne', 11, [])).toBeNull();
    expect(getMentionQuery('@peter\nhello', 12, [])).toBeNull();
  });

  it('returns null on an existing mention', () => {
    const { text, ranges } = decodeMentions('@[Peter](user-1)');

    expect(getMentionQuery(text, text.length, ranges)).toBeNull();
  });
});

describe('filterMembers', () => {
  const members = [member('Peter Parker'), member('Pepper Potts'), member('Éloïse Martin')];

  it('matches the start of any word of the name', () => {
    expect(filterMembers(members, 'pe').map(({ name }) => name)).toEqual(['Peter Parker', 'Pepper Potts']);
    expect(filterMembers(members, 'park').map(({ name }) => name)).toEqual(['Peter Parker']);
    expect(filterMembers(members, 'peter p').map(({ name }) => name)).toEqual(['Peter Parker']);
    expect(filterMembers(members, 'arker')).toEqual([]);
  });

  it('ignores the case and the accents', () => {
    expect(filterMembers(members, 'ELOI').map(({ name }) => name)).toEqual(['Éloïse Martin']);
  });

  it('returns every member for an empty query', () => {
    expect(filterMembers(members, '')).toEqual(members);
  });
});

describe('updateMentionRanges', () => {
  const edit = (content: string, next: string) => {
    const { text, ranges } = decodeMentions(content);
    return encodeMentions(next, updateMentionRanges(text, next, ranges));
  };

  it('keeps the mentions when the text around them changes', () => {
    expect(edit('Hi @[Bruce](user-1) ok', 'Hello @Bruce ok')).toBe('Hello @[Bruce](user-1) ok');
    expect(edit('Hi @[Bruce](user-1) ok', 'Hi @Bruce great')).toBe('Hi @[Bruce](user-1) great');
    expect(edit('@[Bruce](user-1)', "@Bruce's")).toBe("@[Bruce](user-1)'s");
  });

  it('drops a mention when its own text changes', () => {
    expect(edit('Hi @[Bruce](user-1) ok', 'Hi @Bruc ok')).toBe('Hi @Bruc ok');
    expect(edit('Hi @[Bruce](user-1) ok', 'Hi @BrXuce ok')).toBe('Hi @BrXuce ok');
    expect(edit('Hi @[Bruce](user-1) ok', '')).toBe('');
  });

  it('only drops the edited mention', () => {
    expect(edit('@[Sam](user-1) @[Sam](user-2)', '@Sa @Sam')).toBe('@Sa @[Sam](user-2)');
  });
});
