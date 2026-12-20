import type { Pagination } from '~/shared/pagination/pagination.ts';
import type { Languages } from '~/shared/types/proposals.types.ts';
import { db } from '../../../../../prisma/db.server.ts';
import {
  ConfirmationStatus,
  DeliberationStatus,
  type Event,
  Prisma,
  PublicationStatus,
  ReviewFeeling,
  TalkLevel,
} from '../../../../../prisma/generated/client.ts';
import type {
  ConfirmationFilter,
  StatusFilter,
  ProposalsFilters,
  ReviewsFilter,
} from './proposal-search-builder.schema.server.ts';

type SearchOptions = {
  withSpeakers: boolean;
  withReviews: boolean;
  withMessages?: boolean;
  withCategories?: boolean;
};

type QueryParseResult =
  | { type: 'proposal-number'; number: number }
  | { type: 'text-search'; query: string }
  | { type: 'empty' };

type ProposalRow = {
  id: string;
  routeId: string;
  title: string;
  abstract: string;
  references: string | null;
  level: TalkLevel | null;
  languages: Languages;
  proposalNumber: number | null;
  deliberationStatus: DeliberationStatus;
  publicationStatus: PublicationStatus;
  confirmationStatus: ConfirmationStatus | null;
  archivedAt: Date | null;
  submittedAt: Date;
  avgRating: number | null;
  positiveCount: number;
  negativeCount: number;
  userReviewNote: number | null;
  userReviewFeeling: ReviewFeeling | null;
  commentCount: number;
  hasNewMessages: boolean;
  hasNewMentions: boolean;
};

type StatisticsRow = { total: bigint; reviewed: bigint };

export class ProposalSearchBuilder {
  eventId: string;
  userId: string;
  filters: ProposalsFilters;
  options: SearchOptions;

  private constructor(
    eventId: string,
    userId: string,
    filters: ProposalsFilters,
    options?: SearchOptions,
    readonly filteredSpeaker: { name: string } | null = null,
    readonly speakersFilterIgnored = false,
  ) {
    this.eventId = eventId;
    this.userId = userId;
    this.filters = filters;
    this.options = options || { withSpeakers: true, withReviews: true };
  }

  static with(eventId: string, userId: string, filters: ProposalsFilters, options?: SearchOptions) {
    return new ProposalSearchBuilder(eventId, userId, filters, options);
  }

  static async withValidatedSpeaker(
    event: Pick<Event, 'id' | 'displayProposalsSpeakers'>,
    userId: string,
    filters: ProposalsFilters,
    options?: SearchOptions,
  ) {
    const { speakers, ...otherFilters } = filters;
    const filteredSpeaker =
      speakers && event.displayProposalsSpeakers
        ? await db.eventSpeaker.findFirst({ where: { id: speakers, eventId: event.id }, select: { name: true } })
        : null;

    return new ProposalSearchBuilder(
      event.id,
      userId,
      filteredSpeaker ? filters : otherFilters,
      options,
      filteredSpeaker,
      Boolean(speakers) && !filteredSpeaker,
    );
  }

  async statistics() {
    const conditions = this.buildWhereConditions();
    const rows = await db.$queryRaw<StatisticsRow[]>(
      Prisma.sql`
        SELECT COUNT(*) AS total, COUNT(r.id) AS reviewed
        FROM proposals p
        LEFT JOIN reviews r ON r."proposalId" = p.id AND r."userId" = ${this.userId} AND r."dismissedAt" IS NULL
        WHERE ${Prisma.join(conditions, ' AND ')}
      `,
    );
    const row = rows[0];
    return { total: Number(row.total), reviewed: Number(row.reviewed) };
  }

  async proposalsByPage(pagination: Pagination) {
    const rows = await this.executeMainQuery(pagination);
    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.id);
    const [speakersMap, tagsMap, categoriesMap] = await Promise.all([
      this.options.withSpeakers ? this.fetchSpeakers(ids) : new Map(),
      this.fetchTags(ids),
      this.options.withCategories ? this.fetchCategories(ids) : new Map(),
    ]);

    return rows.map((row) => this.mapProposalRow(row, speakersMap, tagsMap, undefined, categoriesMap));
  }

  async proposals() {
    const rows = await this.executeMainQuery();
    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.id);
    const [speakersMap, tagsMap, formatsMap, categoriesMap] = await Promise.all([
      this.options.withSpeakers ? this.fetchSpeakers(ids) : new Map(),
      this.fetchTags(ids),
      this.fetchFormats(ids),
      this.fetchCategories(ids),
    ]);

    return rows.map((row) => this.mapProposalRow(row, speakersMap, tagsMap, formatsMap, categoriesMap));
  }

  async proposalIds() {
    const conditions = this.buildWhereConditions();
    const orderBy = this.buildOrderByClause();
    const sortJoins = this.buildSortJoins();

    const rows = await db.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`
        SELECT p.id
        FROM proposals p
        ${sortJoins}
        WHERE ${Prisma.join(conditions, ' AND ')}
        ORDER BY ${orderBy}
      `,
    );
    return rows.map(({ id }) => id);
  }

  async proposalRouteIds() {
    const conditions = this.buildWhereConditions();
    const orderBy = this.buildOrderByClause();
    const sortJoins = this.buildSortJoins();

    return db.$queryRaw<Array<{ id: string; routeId: string }>>(
      Prisma.sql`
        SELECT p.id, COALESCE(CAST(p."proposalNumber" AS TEXT), p.id) AS "routeId"
        FROM proposals p
        ${sortJoins}
        WHERE ${Prisma.join(conditions, ' AND ')}
        ORDER BY ${orderBy}
      `,
    );
  }

  /// Private methods

  private async executeMainQuery(pagination?: Pagination) {
    const conditions = this.buildWhereConditions();
    const orderBy = this.buildOrderByClause();

    const needsReviewAgg = this.options.withReviews || this.filters.sort === 'reviews';
    const needsUserReview = this.options.withReviews || this.filters.sort === 'my-review';
    const reviewAggJoin = needsReviewAgg ? this.buildReviewAggJoin() : Prisma.empty;
    const userReviewJoin = needsUserReview ? this.buildUserReviewJoin() : Prisma.empty;
    const commentCountJoin = this.buildCommentCountJoin();
    const newMessagesJoin = this.options.withMessages ? this.buildNewMessagesJoin() : Prisma.empty;
    const reviewSelect = this.buildReviewSelectColumns();

    const limitOffset = pagination
      ? Prisma.sql`LIMIT ${pagination.pageSize} OFFSET ${pagination.pageIndex * pagination.pageSize}`
      : Prisma.empty;

    return db.$queryRaw<ProposalRow[]>(
      Prisma.sql`
        SELECT
          p.id,
          COALESCE(CAST(p."proposalNumber" AS TEXT), p.id) AS "routeId",
          p.title,
          p.abstract,
          p.references,
          p.level,
          p.languages,
          p."proposalNumber",
          p."deliberationStatus",
          p."publicationStatus",
          p."confirmationStatus",
          p."archivedAt",
          p."submittedAt",
          ${reviewSelect},
          COALESCE(comment_count.count, 0)::INTEGER AS "commentCount",
          ${this.options.withMessages ? Prisma.sql`COALESCE(new_messages.has_new, false)` : Prisma.sql`false`} AS "hasNewMessages",
          ${this.options.withMessages ? this.buildNewMentionsCondition() : Prisma.sql`false`} AS "hasNewMentions"
        FROM proposals p
        ${reviewAggJoin}
        ${userReviewJoin}
        ${commentCountJoin}
        ${newMessagesJoin}
        WHERE ${Prisma.join(conditions, ' AND ')}
        ORDER BY ${orderBy}
        ${limitOffset}
      `,
    );
  }

  private buildWhereConditions(): Prisma.Sql[] {
    const { query, reviews, formats, categories, tags, speakers, status, confirmation } = this.filters;
    const conditions: Prisma.Sql[] = [];

    conditions.push(Prisma.sql`p."eventId" = ${this.eventId}`);
    conditions.push(Prisma.sql`p."isDraft" IS FALSE`);

    if (status === 'archived') {
      conditions.push(Prisma.sql`p."archivedAt" IS NOT NULL`);
    } else {
      conditions.push(Prisma.sql`p."archivedAt" IS NULL`);
    }

    const statusCondition = this.buildStatusCondition(status);
    if (statusCondition) conditions.push(statusCondition);

    const confirmationCondition = this.buildConfirmationCondition(confirmation);
    if (confirmationCondition) conditions.push(confirmationCondition);

    const searchCondition = this.buildSearchCondition(query);
    if (searchCondition) conditions.push(searchCondition);

    if (formats) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "_proposals_formats" pf WHERE pf."B" = p.id AND pf."A" = ${formats})`,
      );
    }
    if (categories) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "_proposals_categories" pc WHERE pc."B" = p.id AND pc."A" = ${categories})`,
      );
    }
    if (tags) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "_proposal_to_event_proposal_tags" pt WHERE pt."B" = p.id AND pt."A" = ${tags})`,
      );
    }
    if (speakers) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "_proposals_speakers" ps WHERE ps."B" = p.id AND ps."A" = ${speakers})`,
      );
    }

    const reviewCondition = this.buildReviewFilterCondition(reviews);
    if (reviewCondition) conditions.push(reviewCondition);

    const messagesCondition = this.buildMessagesCondition();
    if (messagesCondition) conditions.push(messagesCondition);

    return conditions;
  }

  private buildStatusCondition(status?: StatusFilter): Prisma.Sql | null {
    switch (status) {
      case 'pending':
        return Prisma.sql`p."deliberationStatus" = 'PENDING'`;
      case 'accepted':
        return Prisma.sql`p."deliberationStatus" = 'ACCEPTED'`;
      case 'rejected':
        return Prisma.sql`p."deliberationStatus" = 'REJECTED'`;
      default:
        return null;
    }
  }

  private buildConfirmationCondition(confirmation?: ConfirmationFilter): Prisma.Sql | null {
    switch (confirmation) {
      case 'not-answered':
        return Prisma.sql`(p."deliberationStatus" = 'ACCEPTED' AND p."confirmationStatus" = 'PENDING')`;
      case 'confirmed':
        return Prisma.sql`(p."deliberationStatus" = 'ACCEPTED' AND p."confirmationStatus" = 'CONFIRMED')`;
      case 'declined':
        return Prisma.sql`(p."deliberationStatus" = 'ACCEPTED' AND p."confirmationStatus" = 'DECLINED')`;
      default:
        return null;
    }
  }

  private buildMessagesCondition(): Prisma.Sql | null {
    if (this.filters.messages === 'mentions') return this.buildNewMentionsCondition();
    if (this.filters.messages !== 'new') return null;
    return Prisma.sql`(
      EXISTS (
        SELECT 1
        FROM conversations c
        INNER JOIN conversation_messages cm ON cm."conversationId" = c.id
        LEFT JOIN conversation_participants cp ON cp."conversationId" = c.id AND cp."userId" = ${this.userId}
        WHERE c."proposalId" = p.id
          AND c."type" = 'PROPOSAL_SPEAKER_CONVERSATION'
          AND cm."senderId" != ${this.userId}
          AND (cp.id IS NULL OR cp."lastSeenAt" IS NULL OR cm."createdAt" > cp."lastSeenAt")
      )
      OR EXISTS (
        SELECT 1
        FROM conversations c
        INNER JOIN conversation_messages cm ON cm."conversationId" = c.id
        INNER JOIN conversation_participants cp ON cp."conversationId" = c.id AND cp."userId" = ${this.userId}
        WHERE c."proposalId" = p.id
          AND c."type" = 'PROPOSAL_REVIEW_COMMENTS'
          AND cm."senderId" != ${this.userId}
          AND (cp."lastSeenAt" IS NULL OR cm."createdAt" > cp."lastSeenAt")
      )
    )`;
  }

  private buildNewMentionsCondition(): Prisma.Sql {
    return Prisma.sql`EXISTS (
      SELECT 1
      FROM conversations c
      INNER JOIN conversation_messages cm ON cm."conversationId" = c.id
      INNER JOIN conversation_mentions mention ON mention."messageId" = cm.id AND mention."userId" = ${this.userId}
      LEFT JOIN conversation_participants cp ON cp."conversationId" = c.id AND cp."userId" = ${this.userId}
      WHERE c."proposalId" = p.id
        AND c."type" = 'PROPOSAL_REVIEW_COMMENTS'
        AND (cp."lastSeenAt" IS NULL OR mention."createdAt" > cp."lastSeenAt")
    )`;
  }

  private parseSearchQuery(query?: string): QueryParseResult {
    const trimmedQuery = query?.trim();
    if (!trimmedQuery) return { type: 'empty' };

    const withoutHash = trimmedQuery.startsWith('#') ? trimmedQuery.slice(1) : trimmedQuery;
    if (/^\d+$/.test(withoutHash)) {
      return { type: 'proposal-number', number: Number(withoutHash) };
    }
    return { type: 'text-search', query: trimmedQuery };
  }

  private buildSearchCondition(query?: string): Prisma.Sql | null {
    const parsed = this.parseSearchQuery(query);
    if (parsed.type === 'empty') return null;

    const searchValue = parsed.type === 'proposal-number' ? String(parsed.number) : parsed.query;
    const escapedValue = searchValue.replace(/[%_\\]/g, '\\$&');
    const clauses: Prisma.Sql[] = [];

    if (parsed.type === 'proposal-number') {
      clauses.push(Prisma.sql`p."proposalNumber" = ${parsed.number}`);
    }
    clauses.push(Prisma.sql`p.title ILIKE ${'%' + escapedValue + '%'}`);

    if (this.options.withSpeakers) {
      clauses.push(
        Prisma.sql`EXISTS (
          SELECT 1 FROM "_proposals_speakers" ps
          JOIN event_speakers es ON es.id = ps."A"
          WHERE ps."B" = p.id AND es."eventId" = ${this.eventId} AND es.name ILIKE ${'%' + escapedValue + '%'}
        )`,
      );
    }

    return Prisma.sql`(${Prisma.join(clauses, ' OR ')})`;
  }

  private buildReviewFilterCondition(reviews?: ReviewsFilter): Prisma.Sql | null {
    if (!reviews || reviews.length === 0) return null;

    const conditions = reviews.map((review) => this.buildSingleReviewCondition(review)).filter((c) => c !== null);
    if (conditions.length === 0) return null;
    if (conditions.length === 1) return conditions[0];
    return Prisma.sql`(${Prisma.join(conditions, ' OR ')})`;
  }

  private buildSingleReviewCondition(review: string): Prisma.Sql | null {
    switch (review) {
      case 'not-reviewed':
        return Prisma.sql`NOT EXISTS (SELECT 1 FROM reviews r WHERE r."proposalId" = p.id AND r."userId" = ${this.userId} AND r."dismissedAt" IS NULL)`;
      case 'no-opinion':
        return Prisma.sql`EXISTS (SELECT 1 FROM reviews r WHERE r."proposalId" = p.id AND r."userId" = ${this.userId} AND r."dismissedAt" IS NULL AND r.feeling = 'NO_OPINION' AND r.note IS NULL)`;
      case 'negative':
        return Prisma.sql`EXISTS (SELECT 1 FROM reviews r WHERE r."proposalId" = p.id AND r."userId" = ${this.userId} AND r."dismissedAt" IS NULL AND r.feeling = 'NEGATIVE' AND r.note = 0)`;
      case 'neutral-1':
      case 'neutral-2':
      case 'neutral-3':
      case 'neutral-4':
      case 'neutral-5': {
        const note = Number(review.split('-')[1]);
        return Prisma.sql`EXISTS (SELECT 1 FROM reviews r WHERE r."proposalId" = p.id AND r."userId" = ${this.userId} AND r."dismissedAt" IS NULL AND r.feeling = 'NEUTRAL' AND r.note = ${note})`;
      }
      case 'positive':
        return Prisma.sql`EXISTS (SELECT 1 FROM reviews r WHERE r."proposalId" = p.id AND r."userId" = ${this.userId} AND r."dismissedAt" IS NULL AND r.feeling = 'POSITIVE')`;
      default:
        return null;
    }
  }

  private buildOrderByClause(): Prisma.Sql {
    const order = this.filters.order ?? 'desc';
    switch (this.filters.sort) {
      case 'reviews':
        return order === 'asc'
          ? Prisma.sql`review_agg.avg_rating ASC NULLS LAST, p.title ASC`
          : Prisma.sql`review_agg.avg_rating DESC NULLS LAST, p.title ASC`;
      case 'favorites':
        return order === 'asc'
          ? Prisma.sql`review_agg.positive_count ASC NULLS LAST, review_agg.avg_rating ASC NULLS LAST, p.title ASC`
          : Prisma.sql`review_agg.positive_count DESC NULLS LAST, review_agg.avg_rating DESC NULLS LAST, p.title ASC`;
      case 'comments':
        return order === 'asc'
          ? Prisma.sql`comment_count.count ASC, p.title ASC`
          : Prisma.sql`comment_count.count DESC, p.title ASC`;
      case 'my-review':
        return order === 'asc'
          ? Prisma.sql`
              CASE user_review.feeling
                WHEN 'POSITIVE' THEN 3
                WHEN 'NEUTRAL' THEN 2
                WHEN 'NEGATIVE' THEN 1
                WHEN 'NO_OPINION' THEN 0
                ELSE 4
              END ASC,
              COALESCE(user_review.note, 6) ASC,
              p.title ASC`
          : Prisma.sql`
              CASE user_review.feeling
                WHEN 'POSITIVE' THEN 3
                WHEN 'NEUTRAL' THEN 2
                WHEN 'NEGATIVE' THEN 1
                WHEN 'NO_OPINION' THEN 0
                ELSE -1
              END DESC,
              COALESCE(user_review.note, -1) DESC,
              p.title ASC`;
      default:
        return order === 'asc'
          ? Prisma.sql`p."submittedAt" ASC, p.title ASC`
          : Prisma.sql`p."submittedAt" DESC, p.title ASC`;
    }
  }

  private buildReviewAggJoin(): Prisma.Sql {
    return Prisma.sql`
      LEFT JOIN LATERAL (
        SELECT
          (AVG(note) FILTER (WHERE feeling != 'NO_OPINION'))::DOUBLE PRECISION AS avg_rating,
          COUNT(*) FILTER (WHERE feeling = 'POSITIVE') AS positive_count,
          COUNT(*) FILTER (WHERE feeling = 'NEGATIVE') AS negative_count
        FROM reviews
        WHERE "proposalId" = p.id AND "dismissedAt" IS NULL
      ) review_agg ON true
    `;
  }

  private buildUserReviewJoin(): Prisma.Sql {
    return Prisma.sql`
      LEFT JOIN reviews user_review
        ON user_review."proposalId" = p.id AND user_review."userId" = ${this.userId} AND user_review."dismissedAt" IS NULL
    `;
  }

  private buildCommentCountJoin(): Prisma.Sql {
    return Prisma.sql`
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS count
        FROM conversations c
        INNER JOIN conversation_messages cm ON cm."conversationId" = c.id
        WHERE c."proposalId" = p.id AND c."type" = 'PROPOSAL_REVIEW_COMMENTS'
      ) comment_count ON true
    `;
  }

  private buildNewMessagesJoin(): Prisma.Sql {
    return Prisma.sql`
      LEFT JOIN LATERAL (
        SELECT
          CASE WHEN EXISTS (
            SELECT 1
            FROM conversations c
            INNER JOIN conversation_messages cm ON cm."conversationId" = c.id
            LEFT JOIN conversation_participants cp ON cp."conversationId" = c.id AND cp."userId" = ${this.userId}
            WHERE c."proposalId" = p.id
              AND c."type" = 'PROPOSAL_SPEAKER_CONVERSATION'
              AND cm."senderId" != ${this.userId}
              AND (cp.id IS NULL OR cp."lastSeenAt" IS NULL OR cm."createdAt" > cp."lastSeenAt")
          ) OR EXISTS (
            SELECT 1
            FROM conversations c
            INNER JOIN conversation_messages cm ON cm."conversationId" = c.id
            INNER JOIN conversation_participants cp ON cp."conversationId" = c.id AND cp."userId" = ${this.userId}
            WHERE c."proposalId" = p.id
              AND c."type" = 'PROPOSAL_REVIEW_COMMENTS'
              AND cm."senderId" != ${this.userId}
              AND (cp."lastSeenAt" IS NULL OR cm."createdAt" > cp."lastSeenAt")
          ) THEN true ELSE false END AS has_new
      ) new_messages ON true
    `;
  }

  private buildSortJoins(): Prisma.Sql {
    const sort = this.filters.sort;
    const parts: Prisma.Sql[] = [];

    if (sort === 'reviews' || sort === 'favorites') {
      parts.push(this.buildReviewAggJoin());
    }
    if (sort === 'comments') {
      parts.push(this.buildCommentCountJoin());
    }
    if (sort === 'my-review') {
      parts.push(this.buildUserReviewJoin());
    }

    if (parts.length === 0) return Prisma.empty;
    return Prisma.join(parts, ' ');
  }

  private buildReviewSelectColumns(): Prisma.Sql {
    if (this.options.withReviews) {
      return Prisma.sql`
        review_agg.avg_rating AS "avgRating",
        COALESCE(review_agg.positive_count, 0)::INTEGER AS "positiveCount",
        COALESCE(review_agg.negative_count, 0)::INTEGER AS "negativeCount",
        user_review.note AS "userReviewNote",
        user_review.feeling::TEXT AS "userReviewFeeling"
      `;
    }
    return Prisma.sql`
      NULL::DOUBLE PRECISION AS "avgRating",
      0::INTEGER AS "positiveCount",
      0::INTEGER AS "negativeCount",
      NULL::INTEGER AS "userReviewNote",
      NULL::TEXT AS "userReviewFeeling"
    `;
  }

  // Batch-fetch helpers

  private async fetchSpeakers(proposalIds: string[]) {
    const proposals = await db.proposal.findMany({
      where: { id: { in: proposalIds } },
      select: { id: true, speakers: { orderBy: { name: 'asc' } } },
    });
    return new Map(proposals.map((p): [string, typeof p.speakers] => [p.id, p.speakers]));
  }

  private async fetchTags(proposalIds: string[]) {
    const proposals = await db.proposal.findMany({
      where: { id: { in: proposalIds } },
      select: { id: true, tags: { orderBy: { name: 'asc' } } },
    });
    return new Map(proposals.map((p): [string, typeof p.tags] => [p.id, p.tags]));
  }

  private async fetchFormats(proposalIds: string[]) {
    const proposals = await db.proposal.findMany({
      where: { id: { in: proposalIds } },
      select: { id: true, formats: { orderBy: { name: 'asc' } } },
    });
    return new Map(proposals.map((p): [string, typeof p.formats] => [p.id, p.formats]));
  }

  private async fetchCategories(proposalIds: string[]) {
    const proposals = await db.proposal.findMany({
      where: { id: { in: proposalIds } },
      select: { id: true, categories: { orderBy: { name: 'asc' } } },
    });
    return new Map(proposals.map((p): [string, typeof p.categories] => [p.id, p.categories]));
  }

  private mapProposalRow<S, T, F, C>(
    row: ProposalRow,
    speakersMap: Map<string, S[]>,
    tagsMap: Map<string, T[]>,
    formatsMap?: Map<string, F[]>,
    categoriesMap?: Map<string, C[]>,
  ) {
    return {
      id: row.id,
      routeId: row.routeId,
      title: row.title,
      abstract: row.abstract,
      references: row.references,
      level: row.level,
      languages: row.languages,
      proposalNumber: row.proposalNumber,
      deliberationStatus: row.deliberationStatus,
      publicationStatus: row.publicationStatus,
      confirmationStatus: row.confirmationStatus,
      archivedAt: row.archivedAt,
      submittedAt: row.submittedAt,
      speakers: speakersMap.get(row.id) ?? [],
      tags: tagsMap.get(row.id) ?? [],
      formats: formatsMap?.get(row.id) ?? [],
      categories: categoriesMap?.get(row.id) ?? [],
      reviews: {
        summary: this.options.withReviews
          ? { average: row.avgRating, positives: row.positiveCount, negatives: row.negativeCount }
          : undefined,
        you: this.options.withReviews
          ? { note: row.userReviewNote, feeling: row.userReviewFeeling }
          : { note: null, feeling: null },
      },
      commentCount: row.commentCount,
      hasNewMessages: row.hasNewMessages,
      hasNewMentions: row.hasNewMentions,
    };
  }
}
