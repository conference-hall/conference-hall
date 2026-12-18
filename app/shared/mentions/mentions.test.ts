import {
  decodeMentions,
  encodeMentions,
  formatMention,
  getMentionedUserIds,
  normalizeMentions,
  parseMentions,
} from './mentions.ts';

describe('mentions', () => {
  describe('formatMention', () => {
    it('encodes the name and the user id', () => {
      expect(formatMention({ userId: 'user-1', name: 'Bruce Wayne' })).toBe('@[Bruce Wayne](user-1)');
    });

    it('removes the brackets from the name so it can be parsed back', () => {
      const content = formatMention({ userId: 'user-1', name: 'Bruce [Batman] Wayne' });

      expect(parseMentions(content)).toEqual([{ type: 'mention', userId: 'user-1', name: 'Bruce Batman Wayne' }]);
    });
  });

  describe('parseMentions', () => {
    it('splits the content into texts and mentions', () => {
      expect(parseMentions('Hello @[Bruce Wayne](user-1), see @[Diana](user-2)')).toEqual([
        { type: 'text', text: 'Hello ' },
        { type: 'mention', userId: 'user-1', name: 'Bruce Wayne' },
        { type: 'text', text: ', see ' },
        { type: 'mention', userId: 'user-2', name: 'Diana' },
      ]);
    });

    it('keeps markdown links, emails and unfinished mentions as text', () => {
      const content = '[docs](https://example.com) bruce@example.com @Bruce @[Bruce](';

      expect(parseMentions(content)).toEqual([{ type: 'text', text: content }]);
    });
  });

  describe('getMentionedUserIds', () => {
    it('returns each user once', () => {
      expect(getMentionedUserIds('@[A](user-1) @[B](user-2) @[A](user-1)')).toEqual(['user-1', 'user-2']);
    });
  });

  describe('normalizeMentions', () => {
    it('uses the current name of the users and flattens the mentions of the others', () => {
      const content = 'Hi @[Old name](user-1) and @[Stranger](user-2)';

      expect(normalizeMentions(content, [{ userId: 'user-1', name: 'Bruce' }])).toBe(
        'Hi @[Bruce](user-1) and @Stranger',
      );
    });
  });

  describe('decodeMentions and encodeMentions', () => {
    it('decodes a content to its plain text and mention positions', () => {
      expect(decodeMentions('Hi @[Bruce](user-1)!')).toEqual({
        text: 'Hi @Bruce!',
        ranges: [{ userId: 'user-1', name: 'Bruce', start: 3, end: 9 }],
      });
    });

    it('encodes back to the same content', () => {
      const content = '@[Bruce](user-1) and @[Diana](user-2)\n@[Bruce](user-1)';
      const { text, ranges } = decodeMentions(content);

      expect(encodeMentions(text, ranges.toReversed())).toBe(content);
    });
  });
});
