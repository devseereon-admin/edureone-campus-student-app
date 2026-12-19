import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LockScreen } from '@/components/lock-screen';
import { ThemeProvider, colors, darkColors } from '@/components/ui';
import { ensureChannel, pathForPushData, schoolHintForPushData } from '@/lib/push';
import { placeKey } from '@/lib/schools';
import { ShellProvider, useShell } from '@/lib/shell';

// Keep the native splash up until the shell is ready.
SplashScreen.preventAutoHideAsync().catch(() => null);
SplashScreen.setOptions({ fade: true, duration: 250 });
// Channels must exist before the first push arrives, even before sign-in.
ensureChannel().catch(() => null);

/**
 * Tapping a push opens the page it points to (data.url, e.g. /teacher/notices),
 * in the school it came from (data.school, or the host of a full data.url).
 */
function usePushNavigation(enabled: boolean) {
  const { send, places, place, choosePlace, setPendingPath } = useShell();
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!enabled || !last) return;
    const data = last.notification.request.content.data as Record<string, unknown> | null;
    const path = pathForPushData(data);
    const hint = schoolHintForPushData(data);
    const target = places.find((p) => (hint.code && p.school.code === hint.code) || (hint.origin && p.school.web === hint.origin));
    if (target && place && placeKey(target) !== placeKey(place)) {
      setPendingPath(path);
      choosePlace(target);
      return;
    }
    if (path) send({ kind: 'navigate', path });
    // Only react to a new tap, not to the school list changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, last]);
}

function Root() {
  const shell = useShell();
  const { ready, locked } = shell;
  const c = shell.dark ? darkColors : colors;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => null);
  }, [ready]);
  usePushNavigation(ready && !locked);
  if (!ready) return null;
  return (
    <>
      <ThemeProvider value={shell.dark}>
      <Stack
        screenOptions={{
          headerTintColor: c.primary,
          headerTitleStyle: { fontWeight: '700', color: c.text },
          headerStyle: { backgroundColor: c.bg },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: c.bg },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="modules" options={{ title: 'Modules', presentation: 'modal' }} />
        <Stack.Screen name="more" options={{ title: 'More', presentation: 'modal' }} />
        <Stack.Screen name="schools" options={{ title: 'My schools', presentation: 'modal' }} />
        <Stack.Screen name="social-links" options={{ title: 'School social links', presentation: 'modal' }} />
      </Stack>
      </ThemeProvider>
      {locked ? <LockScreen /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ShellProvider>
        <StatusBar style="dark" />
        <Root />
      </ShellProvider>
    </SafeAreaProvider>
  );
}
