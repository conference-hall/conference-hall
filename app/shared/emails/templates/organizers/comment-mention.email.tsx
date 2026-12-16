import { Button, Heading, Section, Text } from 'react-email';
import type { LocaleEmailData } from '~/shared/emails/email.types.ts';
import type { EmailPayload } from '~/shared/emails/send-email.job.ts';
import { buildReviewProposalUrl } from '~/shared/emails/utils/urls.ts';
import { getEmailI18n } from '~/shared/i18n/i18n.emails.ts';
import { parseMentions } from '~/shared/mentions/mentions.ts';
import { resolveStorageUrl } from '~/shared/storage/storage-utils.ts';
import BaseEventEmail from '../base-event.email.tsx';
import { styles } from '../base.email.tsx';

export type TemplateData = {
  event: { slug: string; name: string; logo: string | null; team: { slug: string } };
  proposal: { id: string; routeId: string; title: string; speakers: Array<{ name: string }> };
  author: { name: string };
  recipient: { email: string };
  comment: string;
};

type EmailProps = TemplateData & LocaleEmailData;

export default function CommentMentionEmail({ event, proposal, author, comment, locale }: EmailProps) {
  const t = getEmailI18n(locale);

  return (
    <BaseEventEmail locale={locale} logoUrl={resolveStorageUrl(event.logo)}>
      <Heading className={styles.h1}>{t('organizers.comment-mention.body.title')}</Heading>

      <Text>
        {t('organizers.comment-mention.body.text1', { name: author.name, interpolation: { escapeValue: false } })}
      </Text>

      <Section className={styles.card}>
        <Text>
          <strong>{proposal.title}</strong>
          {proposal.speakers.length > 0 ? (
            <>
              <br />
              <i>{t('common.by', { names: proposal.speakers.map((speaker) => speaker.name) })}</i>
            </>
          ) : null}
        </Text>

        <Text className="whitespace-pre-line text-gray-700">
          “
          {parseMentions(comment).map((segment, index) =>
            segment.type === 'mention' ? <strong key={index}>@{segment.name}</strong> : segment.text,
          )}
          ”
        </Text>
      </Section>

      <Section className="my-8 text-center">
        <Button href={buildReviewProposalUrl(event.team.slug, event.slug, proposal.routeId)} className={styles.button}>
          {t('organizers.comment-mention.body.cta')}
        </Button>
      </Section>
    </BaseEventEmail>
  );
}

CommentMentionEmail.buildPayload = (data: TemplateData, locale = 'en'): EmailPayload => {
  const t = getEmailI18n(locale);
  return {
    template: 'organizers-comment-mention',
    subject: t('organizers.comment-mention.subject', {
      event: data.event.name,
      name: data.author.name,
      interpolation: { escapeValue: false },
    }),
    from: t('common.email.from.event', { event: data.event.name, interpolation: { escapeValue: false } }),
    to: [data.recipient.email],
    data,
    locale,
  };
};

CommentMentionEmail.PreviewProps = {
  event: {
    slug: 'awesome-event',
    name: 'Awesome event',
    logo: 'seed/123/128.png',
    team: { slug: 'awesome-team' },
  },
  proposal: { id: '123', routeId: '123', title: 'My awesome proposal', speakers: [{ name: 'John Doe' }] },
  author: { name: 'Clark Kent' },
  recipient: { email: 'bruce@example.com' },
  comment: 'Agreed. @[Bruce Wayne](user-1) you saw this speaker at a meetup, what did you think?',
  locale: 'en',
} as EmailProps;
