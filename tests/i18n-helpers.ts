import i18next from 'i18next';
import { i18nResources } from '~/shared/i18n/i18n.resources.ts';
import { i18nConfig } from '~/shared/i18n/i18n.ts';

// i18next instance for testing
// Returns 'en' language for the translation keys
const i18nTest = i18next.createInstance();
void i18nTest.init({ ...i18nConfig, lng: 'en', resources: i18nResources });

export { i18nTest };
