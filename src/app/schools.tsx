import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SchoolBadge, SchoolPicker } from '@/components/school-picker';
import { Row, SectionTitle, colors as lightColors, useColors } from '@/components/ui';
import { type Place, placeKey, placeSubtitle, placeTitle } from '@/lib/schools';
import { useShell } from '@/lib/shell';

/**
 * "My schools": switch between the schools added on this phone (for families
 * with children in more than one school), add another, or remove one.
 * Each school keeps its own sign-in, so switching back needs no new OTP.
 */
export default function Schools() {
  const shell = useShell();
  const colors = useColors();
  const [adding, setAdding] = useState(false);
  const activeKey = shell.place ? placeKey(shell.place) : null;

  const open = (p: Place) => {
    if (placeKey(p) !== activeKey) shell.choosePlace(p);
    router.back();
  };
  const remove = (p: Place) =>
    Alert.alert('Remove school?', `${placeTitle(p)} will be removed from this phone. You can add it again any time.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => shell.removePlace(placeKey(p)) },
    ]);

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        <SectionTitle>Schools on this phone</SectionTitle>
        {shell.places.map((p) => {
          const active = placeKey(p) === activeKey;
          return (
            <Pressable
              key={placeKey(p)}
              onPress={() => open(p)}
              onLongPress={() => remove(p)}
              style={({ pressed }) => [styles.card, { backgroundColor: colors.card, borderColor: colors.border }, active && styles.active, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}>
              <SchoolBadge school={p.school} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                  {placeTitle(p)}
                </Text>
                <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
                  {[placeSubtitle(p), shell.signedInBefore(p.school.code) ? 'Signed in' : 'Not signed in'].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {active ? <Ionicons name="checkmark-circle" size={22} color={colors.green} /> : null}
              <Pressable onPress={() => remove(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${placeTitle(p)}`}>
                <Ionicons name="close-circle-outline" size={22} color={colors.muted} />
              </Pressable>
            </Pressable>
          );
        })}
        <Row icon="add-circle-outline" title="Add another school" subtitle="For a child in a different school" onPress={() => setAdding(true)} />
        <Text style={[styles.note, { color: colors.muted }]}>
          Each school keeps its own sign-in. Brothers and sisters in the same school are switched from the student switcher inside the
          school&apos;s pages.
        </Text>
      </ScrollView>
      <Modal visible={adding} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAdding(false)}>
        <SchoolPicker
          title="Add a school"
          onCancel={() => setAdding(false)}
          onPicked={(p) => {
            setAdding(false);
            shell.choosePlace(p);
            router.back();
          }}
        />
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  active: { borderColor: lightColors.green, borderWidth: 1.5 },
  title: { fontSize: 15.5, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 2 },
  note: { fontSize: 12.5, marginTop: 8, lineHeight: 18 },
});
