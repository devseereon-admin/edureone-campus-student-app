import type { ExpoConfig } from 'expo/config';

/**
 * Edureone Campus — student app (React Native / Expo hybrid shell).
 *
 * Everything that differs per school or per release comes from environment
 * variables, so CI can build without editing this file:
 *
 *   EXPO_PUBLIC_WEB_URL      hosted web portal the app shows, e.g. https://portal.example.com
 *   EXPO_PUBLIC_API_URL      FastAPI base of the built-in school (push tokens)
 *   EXPO_PUBLIC_SCHOOLS_URL  school list from the Seereon Control Centre (Find your school)
 *   APP_VERSION              marketing version shown in the stores (1.0.0)
 *   APP_BUILD_NUMBER         Android versionCode / iOS build number, +1 every upload
 *   APP_BUNDLE_ID            defaults to com.seereon.edureon (same id as the current
 *                            Capacitor app, so this build ships as an UPDATE to the
 *                            existing store listings)
 */
const VERSION = process.env.APP_VERSION || '1.0.0';
const BUILD = Number(process.env.APP_BUILD_NUMBER || '1');

/**
 * White label: APP_BRAND=tsg (set by white-label/apply-brand.py in the
 * "Build school app" workflow) turns this into that school's own app: its
 * name, ids, colours and ONE fixed school (no school picker). Without
 * APP_BRAND this is the shared Edureone Campus app, unchanged.
 */
type BrandApp = { appName: string; bundleId: string; scheme: string; loginPath?: string };
type Brand = {
  code: string;
  schoolName: string;
  shortName?: string;
  city?: string;
  student: BrandApp;
  colors?: { primary?: string; accent?: string; splashBackground?: string; iconBackground?: string };
  staging?: { web?: string; api?: string };
  live?: { web?: string; api?: string };
  logoUrl?: string;
  branches?: unknown[];
  supportEmail?: string;
  privacyPolicyUrl?: string;
};
const BRAND_ID = (process.env.APP_BRAND || '').trim().toLowerCase();
const brand: Brand | null = BRAND_ID
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require(`./white-label/brands/${BRAND_ID}/brand.json`) as Brand)
  : null;
const TARGET = process.env.APP_TARGET === 'live' ? 'live' : 'staging';

const APP_NAME = brand?.student.appName || 'Edureone Campus';
const BUNDLE_ID = brand?.student.bundleId || process.env.APP_BUNDLE_ID || 'com.seereon.edureon';
const SCHEME = brand?.student.scheme || 'edureon';
const PRIMARY = brand?.colors?.primary || '#1C2540';
const SPLASH_BG = brand?.colors?.splashBackground || '#ffffff';
const ICON_BG = brand?.colors?.iconBackground || '#FFFFFF';
const FACE_ID = `Use Face ID to unlock ${APP_NAME} quickly and keep your student data private.`;

const config: ExpoConfig = {
  name: APP_NAME,
  slug: brand ? `school-app-${BRAND_ID}` : 'edureone-campus-student',
  version: VERSION,
  orientation: 'portrait',
  icon: './assets/brand/icon.png',
  scheme: SCHEME,
  userInterfaceStyle: 'light',
  backgroundColor: '#ffffff',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: String(BUILD),
    // iPhone only: avoids the iPad screenshot + iPad layout review requirements.
    supportsTablet: false,
    deploymentTarget: '16.4',
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      NSFaceIDUsageDescription: FACE_ID,
      NSCameraUsageDescription: `${APP_NAME} uses the camera when you attach a photo to an assignment.`,
      NSMicrophoneUsageDescription: `${APP_NAME} uses the microphone only if you record a video to attach to an assignment.`,
      NSPhotoLibraryUsageDescription: `${APP_NAME} needs your photo library so you can attach images to assignments.`,
      UIBackgroundModes: ['remote-notification'],
    },
    entitlements: { 'aps-environment': 'production' },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: BUILD,
    adaptiveIcon: {
      backgroundColor: ICON_BG,
      foregroundImage: './assets/brand/adaptive-foreground.png',
      monochromeImage: './assets/brand/monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Only what the app actually uses (Play Console asks you to justify extras).
    permissions: ['android.permission.USE_BIOMETRIC', 'android.permission.POST_NOTIFICATIONS'],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    // google-services.json is written by CI from the GOOGLE_SERVICES_JSON secret
    // (enables FCM push). Without it the app builds and runs; push stays off.
    ...(process.env.GOOGLE_SERVICES_FILE ? { googleServicesFile: process.env.GOOGLE_SERVICES_FILE } : {}),
    intentFilters: [
      {
        action: 'VIEW',
        category: ['BROWSABLE', 'DEFAULT'],
        data: [{ scheme: SCHEME }],
      },
    ],
  },
  web: { favicon: './assets/brand/favicon.png' },
  plugins: [
    'expo-router',
    './plugins/with-android-release-signing',
    [
      'expo-splash-screen',
      {
        // Edureone Campus logo, centred, never stretched. 156dp keeps the whole
        // logo inside Android 12+'s circular splash-icon mask.
        backgroundColor: SPLASH_BG,
        image: './assets/brand/splash-logo.png',
        imageWidth: 156,
        resizeMode: 'contain',
      },
    ],
    'expo-secure-store',
    [
      'expo-local-authentication',
      { faceIDPermission: FACE_ID },
    ],
    [
      'expo-notifications',
      { color: PRIMARY, defaultChannel: 'edureon_default' },
    ],
    'expo-sharing',
    [
      'expo-build-properties',
      {
        android: { usesCleartextTraffic: false },
        // React Native Firebase (iOS push token): Firebase 13+ ships only as
        // Swift packages, which need dynamic frameworks.
        ios: { useFrameworks: 'dynamic' },
      },
    ],
    // Firebase on iOS only, when GoogleService-Info.plist is provided (CI secret).
    './plugins/with-ios-firebase',
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL || '',
    webUrl: process.env.EXPO_PUBLIC_WEB_URL || '',
    schoolsUrl: process.env.EXPO_PUBLIC_SCHOOLS_URL || '',
    school: brand?.schoolName || "Mother's Public School",
    // Present only in a school's own (white-label) app.
    ...(brand
      ? {
          brand: {
            code: brand.code,
            appName: APP_NAME,
            colors: { primary: PRIMARY, accent: brand.colors?.accent || '#2073B8' },
            supportEmail: brand.supportEmail || 'sales@seereon.co.in',
            privacyPolicyUrl: brand.privacyPolicyUrl || undefined,
            school: {
              code: brand.code,
              name: brand.schoolName,
              short_name: brand.shortName,
              city: brand.city,
              logo_url: brand.logoUrl || undefined,
              web_url: brand[TARGET]?.web,
              api_url: brand[TARGET]?.api,
              login_path: brand.student.loginPath || '/login/student',
              branches: brand.branches || [],
            },
          },
        }
      : {}),
  },
};

export default config;
