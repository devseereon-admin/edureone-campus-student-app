import type { ExpoConfig } from 'expo/config';

/**
 * Edureone Campus Teacher — the staff app (teachers, admins, accounts, super admins).
 * React Native / Expo hybrid shell around the User (staff) side of each school's portal.
 *
 * Everything that differs per school or per release comes from environment
 * variables, so CI can build without editing this file:
 *
 *   EXPO_PUBLIC_WEB_URL      hosted web portal the app shows, e.g. https://portal.example.com
 *   EXPO_PUBLIC_API_URL      FastAPI base of the built-in school (push tokens)
 *   EXPO_PUBLIC_SCHOOLS_URL  school list from the Seereon Control Centre (Find your school)
 *   APP_VERSION              marketing version shown in the stores (1.0.0)
 *   APP_BUILD_NUMBER         Android versionCode / iOS build number, +1 every upload
 *   APP_BUNDLE_ID            defaults to com.seereon.edureon.teacher (its own store
 *                            listings, separate from the student app)
 */
const VERSION = process.env.APP_VERSION || '1.0.0';
const BUILD = Number(process.env.APP_BUILD_NUMBER || '1');
const BUNDLE_ID = process.env.APP_BUNDLE_ID || 'com.seereon.edureon.teacher';

const config: ExpoConfig = {
  name: 'Edureone Teacher',
  slug: 'edureone-campus-teacher',
  version: VERSION,
  orientation: 'portrait',
  icon: './assets/brand/icon.png',
  scheme: 'edureonteacher',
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
      NSFaceIDUsageDescription: 'Use Face ID to unlock Edureone Teacher quickly and keep school data private.',
      NSCameraUsageDescription: 'Edureone Teacher uses the camera when you attach a photo, for example to an assignment, notice or gallery.',
      NSMicrophoneUsageDescription: 'Edureone Teacher uses the microphone only if you record a video to attach.',
      NSPhotoLibraryUsageDescription: 'Edureone Teacher needs your photo library so you can attach images, for example to assignments, notices or the gallery.',
      UIBackgroundModes: ['remote-notification'],
    },
    entitlements: { 'aps-environment': 'production' },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: BUILD,
    adaptiveIcon: {
      // Navy behind the gold logo: tells the staff app apart from the (white) student app.
      backgroundColor: '#1C2540',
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
        data: [{ scheme: 'edureonteacher' }],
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
        backgroundColor: '#ffffff',
        image: './assets/brand/splash-logo.png',
        imageWidth: 156,
        resizeMode: 'contain',
      },
    ],
    'expo-secure-store',
    [
      'expo-local-authentication',
      { faceIDPermission: 'Use Face ID to unlock Edureone Teacher quickly and keep school data private.' },
    ],
    [
      'expo-notifications',
      { color: '#1C2540', defaultChannel: 'edureon_default' },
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
    school: "Mother's Public School",
  },
};

export default config;
