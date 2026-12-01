import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, useColors } from '@/components/ui';
import { type MenuGroup, iconForModule } from '@/lib/portal-nav';
import { useShell } from '@/lib/shell';

/**
 * Every module this person may open, as cards grouped like the portal's side
 * menu. The list comes from the portal itself (it filters the menu by the
 * person's roles and permissions), so a teacher who is also given Accounts
 * sees Accounts here too, with no app update.
 */
export default function Modules() {
  const shell = useShell();
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [waited, setWaited] = useState(false);

  // Not read yet (just signed in, or switched branch): ask the portal for it.
  useEffect(() => {
    if (shell.menu.length) return;
    shell.send({ kind: 'readMenu' });
    const t = setTimeout(() => setWaited(true), 6000);
    return () => clearTimeout(t);
  }, [shell, shell.menu.length]);

  const groups: MenuGroup[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return shell.menu;
    return shell.menu
      .map((g) => ({
        label: g.label,
        items: g.items.filter((i) => i.title.toLowerCase().includes(q) || g.label.toLowerCase().includes(q)),
      }))
      .filter((g) => g.items.length);
  }, [shell.menu, query]);

  const open = (path: string) => {
    Haptics.selectionAsync().catch(() => null);
    router.back();
    shell.send({ kind: 'navigate', path });
  };

  if (!shell.user) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <Ionicons name="lock-closed-outline" size={40} color={colors.muted} />
        <Text style={[styles.hint, { color: colors.muted }]}>Sign in to see your modules.</Text>
      </View>
    );
  }

  if (!shell.menu.length) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        {!waited ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="apps-outline" size={40} color={colors.muted} />}
        <Text style={[styles.hint, { color: colors.muted }]}>
          {waited ? 'Your modules could not be read yet. You can open the menu instead.' : 'Loading your modules…'}
        </Text>
        {waited ? (
          <View style={{ alignSelf: 'stretch', gap: 8 }}>
            <Button
              title="Open menu"
              icon="menu"
              onPress={() => {
                router.back();
                shell.send({ kind: 'openMenu' });
              }}
            />
            <Button
              title="Try again"
              icon="refresh"
              variant="outline"
              onPress={() => {
                setWaited(false);
                shell.send({ kind: 'readMenu' });
                setTimeout(() => setWaited(true), 6000);
              }}
            />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 6 }}>
      <View style={[styles.search, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search modules"
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, { color: colors.text }]}
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
      </View>
      {groups.length === 0 ? (
        <Text style={[styles.hint, { color: colors.muted, marginTop: 24 }]}>No module matches “{query}”.</Text>
      ) : null}
      {groups.map((g) => (
        <View key={g.label} style={{ marginTop: 14 }}>
          <Text style={[styles.groupLabel, { color: colors.muted }]}>{g.label}</Text>
          <View style={styles.grid}>
            {g.items.map((item) => {
              const current = shell.path === item.path.split('?')[0];
              return (
                <Pressable
                  key={item.path}
                  onPress={() => open(item.path)}
                  style={({ pressed }) => [
                    styles.tile,
                    { backgroundColor: colors.card, borderColor: current ? colors.accent : colors.border },
                    pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={item.title}>
                  <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
                    <Ionicons name={iconForModule(item.title)} size={20} color={colors.primary} />
                  </View>
                  <Text style={[styles.tileText, { color: colors.text }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 },
  hint: { fontSize: 14, textAlign: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 15.5, paddingVertical: 0 },
  groupLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8, marginLeft: 2 },
  // Two cards per row: never wider than the phone, no sideways scrolling.
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48.5%',
    flexGrow: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    minHeight: 64,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tileText: { flex: 1, fontSize: 14, fontWeight: '600', lineHeight: 18 },
});
