import { z } from 'zod';
import { SurveyConfig } from '~/features/event-management/settings/models/survey-config.ts';
import { EventNotFoundError } from '~/shared/errors.server.ts';
import { getCfpState, isCfpOpen } from '~/shared/models/cfp-state.ts';
import { resolveStorageUrl } from '~/shared/storage/storage-utils.ts';
import { TracksMandatorySchema, TracksOptionalSchema } from '~/shared/types/speaker-talk.types.ts';
import { db } from '../../../../../prisma/db.server.ts';

export class EventPage {
  constructor(private slug: string) {}

  static of(slug: string) {
    return new EventPage(slug);
  }

  async get() {
    const event = await db.event.findUnique({
      where: { slug: this.slug },
      include: {
        team: true,
        formats: { orderBy: { order: 'asc' } },
        categories: { orderBy: { order: 'asc' } },
      },
    });

    if (!event) throw new EventNotFoundError();

    const { isActiveForEvent } = new SurveyConfig(event.surveyConfig);

    return {
      id: event.id,
      slug: event.slug,
      type: event.type,
      name: event.name,
      teamName: event.team.name,
      teamSlug: event.team.slug,
      description: event.description,
      onlineEvent: event.onlineEvent,
      location: event.location,
      timezone: event.timezone,
      conferenceStart: event.conferenceStart,
      conferenceEnd: event.conferenceEnd,
      cfpStart: event.cfpStart,
      cfpEnd: event.cfpEnd,
      cfpState: getCfpState(event),
      isCfpOpen: isCfpOpen(event),
      websiteUrl: event.websiteUrl,
      contactEmail: event.contactEmail,
      codeOfConductUrl: event.codeOfConductUrl,
      logoUrl: resolveStorageUrl(event.logo),
      maxProposals: event.maxProposals,
      maxSpeakersPerProposal: event.maxSpeakersPerProposal,
      hasSurvey: isActiveForEvent,
      hasTracks: event.categories.length > 0 || event.formats.length > 0,
      formats: event.formats.map((f) => ({
        id: f.id,
        name: f.name,
        description: f.description,
        durationInMinutes: f.durationInMinutes,
      })),
      formatsRequired: event.formatsRequired,
      formatsAllowMultiple: event.formatsAllowMultiple,
      categories: event.categories.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
      })),
      categoriesRequired: event.categoriesRequired,
      categoriesAllowMultiple: event.categoriesAllowMultiple,
      speakersConversationEnabled: event.speakersConversationEnabled,
    };
  }

  async getTracksSchema() {
    const { formatsRequired, categoriesRequired, formats, categories } = await this.get();
    return z.object({
      formats: formatsRequired && formats.length > 0 ? TracksMandatorySchema : TracksOptionalSchema,
      categories: categoriesRequired && categories.length > 0 ? TracksMandatorySchema : TracksOptionalSchema,
    });
  }

  static async getByLegacyId(legacyId: string) {
    const event = await db.event.findFirst({ where: { migrationId: legacyId } });
    if (!event) throw new EventNotFoundError();

    return event;
  }
}
