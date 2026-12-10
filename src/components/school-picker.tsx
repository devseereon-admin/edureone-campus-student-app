import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type Branch, FIXED_SCHOOL, type Place, type School, type SearchHit, loadSchools, placeFor, searchSchools } from '@/lib/schools';
import { Button, colors } from './ui';

/**
 * Step 1: search or pick the school. Step 2: pick the branch (only when the
 * school lists more than one). The school's own login page comes next.
 */
export function SchoolPicker({
  onPicked,
  onCancel,
  title = 'Find your school',
  initialSchool,
}: {
  onPicked: (p: Place) => void;
  onCancel?: () => void;
  title?: string;
  /** Open on this school's branch list (when changing a wrong branch). */
  initialSchool?: string | null;
}) {
  const insets = useSafeAreaInsets();
  const [schools, setSchools] = useState<School[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [school, setSchool] = useState<School | null>(null);

  const fetchList = useCallback(
    () =>
      loadSchools()
        .then((r) => {
          setSchools(r.schools.length ? r.schools : null);
          setFailed(!r.schools.length);
          // A school's own app: no school list. Straight in, or its branches.
          if (FIXED_SCHOOL) {
            const own = r.schools[0];
            if (own && own.branches.length > 1) setSchool(own);
            else if (own) onPicked(placeFor(own, own.branches[0]));
            return;
          }
          const start = initialSchool ? r.schools.find((x) => x.code === initialSchool) : undefined;
          if (start && start.branches.length > 1) setSchool(start);
        })
        .catch(() => setFailed(true)),
    // onPicked is a fresh function each render; reading the list once is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialSchool],
  );
  useEffect(() => {
    fetchList();
  }, [fetchList]);
  const load = () => {
    setFailed(false);
    fetchList();
  };

  const hits = useMemo(() => (schools ? searchSchools(schools, query) : []), [schools, query]);

  const pick = (hit: SearchHit) => {
    Haptics.selectionAsync().catch(() => null);
    if (!hit.branch && hit.school.branches.length > 1) {
      setSchool(hit.school);
      return;
    }
    onPicked(placeFor(hit.school, hit.branch));
  };
  const pickBranch = (b: Branch) => {
    if (!school) return;
    Haptics.selectionAsync().catch(() => null);
    onPicked(placeFor(school, b));
  };

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <View style={styles.topRow}>
        {school && !FIXED_SCHOOL ? (
          <Pressable onPress={() => setSchool(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back to schools">
            <Ionicons name="chevron-back" size={26} color={colors.primary} />
          </Pressable>
        ) : (
          <Image source={require('@/assets/brand/edureone-logo.png')} style={styles.brand} contentFit="contain" />
        )}
        {onCancel ? (
          <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button">
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
      {school ? (
        <>
          <Text style={styles.title}>Choose your branch</Text>
          <Text style={styles.sub}>{school.name}</Text>
        </>
      ) : (
        <>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.sub}>Search by school, branch or code</Text>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="e.g. Mother's, Puri, SAMET"
              placeholderTextColor="#94A3B8"
              style={styles.input}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
              accessibilityLabel="Search schools"
            />
          </View>
        </>
      )}
    </View>
  );

  if (FIXED_SCHOOL && !school) {
    // A school's own app is opening its school (no list to show).
    return (
      <View style={[styles.fill, styles.center, { justifyContent: 'center', alignItems: 'center' }]}>
        <Image source={require('@/assets/brand/edureone-logo.png')} style={{ width: 180, height: 110 }} contentFit="contain" />
        <ActivityIndicator style={{ marginTop: 16 }} color={colors.primary} />
      </View>
    );
  }

  if (!schools) {
    return (
      <View style={styles.fill}>
        {header}
        {failed ? (
          <View style={styles.center}>
            <Text style={styles.empty}>Could not load the list of schools. Check your internet connection.</Text>
            <Button title="Try again" onPress={load} />
          </View>
        ) : (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
        )}
      </View>
    );
  }

  if (school) {
    return (
      <View style={styles.fill}>
        {header}
        <FlatList
          data={school.branches}
          keyExtractor={(b) => b.code}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
          renderItem={({ item }) => (
            <Row school={school} title={item.name} subtitle={item.city} onPress={() => pickBranch(item)} />
          )}
        />
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {header}
      <FlatList
        data={hits}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(h) => `${h.school.code}/${h.branch?.code ?? ''}`}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        ListEmptyComponent={<Text style={styles.empty}>No school matches “{query.trim()}”.</Text>}
        renderItem={({ item }) => (
          <Row
            school={item.school}
            title={item.branch ? `${item.school.name}, ${item.branch.name}` : item.school.name}
            subtitle={
              item.branch
                ? [item.branch.city, 'Branch'].filter(Boolean).join(' · ')
                : item.school.branches.length > 1
                  ? `${item.school.branches.length} branches`
                  : item.school.city
            }
            chevron={!item.branch && item.school.branches.length > 1}
            onPress={() => pick(item)}
          />
        )}
      />
    </View>
  );
}

function Row({
  school,
  title,
  subtitle,
  chevron,
  onPress,
}: {
  school: School;
  title: string;
  subtitle?: string;
  chevron?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <SchoolBadge school={school} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name={chevron ? 'chevron-forward' : 'arrow-forward'} size={18} color={colors.muted} />
    </Pressable>
  );
}

export function SchoolBadge({ school, size = 42 }: { school: { logo?: string; shortName?: string; name: string }; size?: number }) {
  const short = school.shortName && school.shortName.length <= 4 ? school.shortName.toUpperCase() : null;
  const initials = short ?? school.name
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
  if (school.logo) {
    return <Image source={{ uri: school.logo }} style={[styles.badge, { width: size, height: size }]} contentFit="contain" />;
  }
  return (
    <View style={[styles.badge, styles.badgeText, { width: size, height: size }]}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.3 }}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingBottom: 12, gap: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, marginBottom: 8 },
  brand: { width: 132, height: 40 },
  cancel: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  sub: { color: colors.muted, fontSize: 14, marginBottom: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 12,
    height: 48,
  },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 0 },
  list: { paddingHorizontal: 16, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  rowTitle: { fontSize: 15.5, fontWeight: '600', color: colors.text },
  rowSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  badge: { borderRadius: 12, backgroundColor: '#fff' },
  badgeText: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  center: { padding: 24, gap: 16, alignItems: 'stretch' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24, fontSize: 14 },
});
