import Constants from 'expo-constants';

/** Set only in a school's own (white-label) app; see app.config.ts. */
export type WhiteLabel = {
  code: string;
  appName: string;
  colors?: { primary?: string; accent?: string };
  supportEmail?: string;
  privacyPolicyUrl?: string;
  /** The one school this app opens, in the Control Centre feed format. */
  school: Record<string, unknown>;
};
type Extra = { apiUrl?: string; webUrl?: string; school?: string; schoolsUrl?: string; brand?: WhiteLabel };
const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

const trim = (url: string) => url.trim().replace(/\/+$/, '');

/** FastAPI base URL, e.g. https://api.example.com/api/v1 (push registration). */
export const API_URL = trim(process.env.EXPO_PUBLIC_API_URL || extra.apiUrl || '');
/**
 * Hosted web portal the app shows, e.g. https://portal.example.com.
 * Only the origin is kept: the web repo's MOBILE_SERVER_URL may include a
 * start path such as /login/student, and the shell adds its own paths.
 */
const toOrigin = (url: string) => {
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return url;
  }
};
export const WEB_URL = toOrigin(trim(process.env.EXPO_PUBLIC_WEB_URL || extra.webUrl || ''));

/** Online list of schools for the "Find your school" screen (schools/*.json). */
export const SCHOOLS_URL = trim(process.env.EXPO_PUBLIC_SCHOOLS_URL || extra.schoolsUrl || '');

/** A school's own app (no school picker), or null in the shared Edureone Teacher app. */
export const WHITE_LABEL: WhiteLabel | null = extra.brand?.school ? extra.brand : null;

export const BRAND = {
  product: WHITE_LABEL?.appName || 'Edureone Teacher',
  school: extra.school || "Mother's Public School",
  poweredBy: 'Powered by Edureone Campus',
  company: 'Seereon Consulting & IT Services Pvt. Ltd.',
  supportEmail: WHITE_LABEL?.supportEmail || 'sales@seereon.co.in',
  privacyPolicyUrl: WHITE_LABEL?.privacyPolicyUrl || 'https://edureonecampus.com/privacy-policy',
};

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
