import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SchoolBadge } from '@/components/school-picker';
import { Row, SectionTitle, useColors } from '@/components/ui';
import { APP_VERSION, BRAND } from '@/lib/config';
import { moreLinks } from '@/lib/portal-nav';
import { type PushStatus, getPushStatus, onPushStatus } from '@/lib/push';
import { FIXED_SCHOOL, layoutOf, placeSubtitle, placeTitle } from '@/lib/schools';
import { useShell } from '@/lib/shell';

const PRIVACY_URL = BRAND.privacyPolicyUrl;

function pushText(s: PushStatus): string {
  switch (s.state) {
    case 'registered': return 'On. This phone is registered for school notifications.';
    case 'working': return 'Registering this phone...';
    case 'denied': return 'Off. Notifications are not allowed for this app. Tap "Notification settings" to allow them.';
    case 'unsupported': return `Not available (${s.reason}).`;
    case 'failed': return `Could not register: ${s.reason}`;
    default: return 'Sign in to turn on notifications.';
  }
}

function usePushStatus() {
  const [s, set] = useState<PushStatus>(getPushStatus());
  useEffect(() => onPushStatus(set), []);
  return s;
}

export default function More() {
  const shell = useShell();
  const colors = useColors();
  const push = usePushStatus();
  const simple = layoutOf(shell.place?.school.layout) === 'simple';
  const open = (path: string) => {
    router.back();
    shell.send({ kind: 'navigate', path });
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      // Keeps the first rows clear of the see-through iOS header.
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
      {/* Simple layout: no school card above the modules (MPS feedback). */}
      {shell.place && !simple ? (
        <Pressable
          // A school's own app has one school: nothing to switch to.
          disabled={!!FIXED_SCHOOL}
          onPress={() => {
            router.back();
            router.push('/schools');
          }}
          style={({ pressed }) => [styles.school, { backgroundColor: colors.card, borderColor: colors.border }, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Switch or add school">
          <SchoolBadge school={shell.place.school} size={46} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.schoolName, { color: colors.text }]} numberOfLines={2}>
              {placeTitle(shell.place)}
            </Text>
            {placeSubtitle(shell.place) ? (
              <Text style={[styles.schoolSub, { color: colors.muted }]} numberOfLines={1}>
                {placeSubtitle(shell.place)}
              </Text>
            ) : null}
            {shell.user?.name ? (
              <Text style={[styles.schoolSub, { color: colors.muted }]} numberOfLines={1}>
                Signed in as {shell.user.name}
              </Text>
            ) : null}
            {FIXED_SCHOOL ? null : <Text style={[styles.switchText, { color: colors.accent }]}>Switch or add school</Text>}
          </View>
          {FIXED_SCHOOL ? null : <Ionicons name="chevron-forward" size={18} color={colors.muted} />}
        </Pressable>
      ) : null}

      {shell.user ? (
        <>
          <SectionTitle>Modules</SectionTitle>
          <View style={styles.grid}>
            {moreLinks(layoutOf(shell.place?.school.layout), shell.menuPaths).map((l) => (
              <Pressable
                key={l.path}
                onPress={() => open(l.path)}
                accessibilityRole="button"
                accessibilityLabel={l.title}
                style={({ pressed }) => [
                  styles.tile,
                  { backgroundColor: colors.card, borderColor: colors.border },
                  pressed && { transform: [{ scale: 0.96 }], opacity: 0.9 },
                ]}>
                <View style={[styles.tileIcon, { backgroundColor: `${l.tint}1F` }]}>
                  <Ionicons name={l.icon} size={24} color={l.tint} />
                </View>
                <Text style={[styles.tileText, { color: colors.text }]} numberOfLines={2}>
                  {l.title}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <SectionTitle>App</SectionTitle>
      {shell.user ? (
        <Row
          icon="moon-outline"
          title="Dark mode"
          right={<Switch value={shell.dark} onValueChange={() => shell.send({ kind: 'toggleTheme' })} />}
        />
      ) : null}
      {shell.biometricAvailable ? (
        <Row
          icon="finger-print"
          title="Biometric unlock"
          subtitle="Ask for Face ID / fingerprint when opening the app"
          right={<Switch value={shell.biometricEnabled} onValueChange={(on) => { shell.setBiometricEnabled(on).catch(() => undefined); }} />}
        />
      ) : null}
      <SectionTitle>Notifications</SectionTitle>
      <Text style={{ color: push.state === 'failed' || push.state === 'denied' ? colors.red : colors.muted, fontSize: 13 }}>{pushText(push)}</Text>
      <Row icon="notifications-outline" title="Notification settings" onPress={() => Linking.openSettings()} />

      <SectionTitle>{'Account & support'}</SectionTitle>
      <Row icon="refresh-outline" title="Reload" onPress={() => { router.back(); shell.send({ kind: 'reload' }); }} />
      <Row icon="lock-closed-outline" title="Privacy policy" onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
      <Row icon="help-circle-outline" title="Help & support" subtitle={BRAND.supportEmail} onPress={() => Linking.openURL(`mailto:${BRAND.supportEmail}`)} />
      {shell.user ? (
        <Row
          icon="log-out-outline"
          title="Sign out"
          onPress={() =>
            Alert.alert('Sign out?', 'You will need to sign in again.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Sign out',
                style: 'destructive',
                onPress: () => {
                  router.back();
                  shell.send({ kind: 'signOut' });
                },
              },
            ])
          }
        />
      ) : null}

      <View style={{ alignItems: 'center', marginTop: 16, gap: 2 }}>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{BRAND.product} {APP_VERSION}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{BRAND.company}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    // Three cards a row on phones (16 + 16 padding, two 10 gaps).
    width: '31.4%',
    flexGrow: 0,
    minHeight: 104,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tileIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tileText: { fontSize: 12.5, fontWeight: '600', textAlign: 'center', lineHeight: 16 },
  school: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  schoolName: { fontSize: 16.5, fontWeight: '700' },
  schoolSub: { fontSize: 13, marginTop: 2 },
  switchText: { fontSize: 13.5, fontWeight: '600', marginTop: 6 },
});
