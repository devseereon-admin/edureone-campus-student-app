import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { Button, Field, SectionTitle, useColors } from '@/components/ui';
import { placeTitle } from '@/lib/schools';
import { useShell } from '@/lib/shell';

/**
 * School admins set the Facebook, Instagram, YouTube and website links that
 * the student app shows on its home page ("Follow us"). Saved on the school's
 * own API (add-on app_links_api.py), per branch or for all branches.
 */

type Links = { facebook: string; instagram: string; x: string; youtube: string; website: string };
const EMPTY: Links = { facebook: '', instagram: '', x: '', youtube: '', website: '' };
const FIELDS: { key: keyof Links; label: string; hint: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'facebook', label: 'Facebook', hint: 'https://facebook.com/yourschool', icon: 'logo-facebook' },
  { key: 'instagram', label: 'Instagram', hint: 'https://instagram.com/yourschool', icon: 'logo-instagram' },
  { key: 'x', label: 'X (Twitter)', hint: 'https://x.com/yourschool', icon: 'logo-twitter' },
  { key: 'youtube', label: 'YouTube', hint: 'https://youtube.com/@yourschool', icon: 'logo-youtube' },
  { key: 'website', label: 'School website', hint: 'https://yourschool.edu.in', icon: 'globe-outline' },
];

function tokenInstitute(token: string): string | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
    return typeof payload?.institute_uuid === 'string' ? payload.institute_uuid : null;
  } catch {
    return null;
  }
}

function errorText(body: unknown, fallback: string): string {
  const d = (body as { detail?: unknown })?.detail;
  if (typeof d === 'string') return d;
  if (d && typeof d === 'object' && typeof (d as { message?: unknown }).message === 'string') return (d as { message: string }).message;
  return fallback;
}

export default function SocialLinks() {
  const shell = useShell();
  const colors = useColors();
  const user = shell.user;
  const base = user?.api || shell.place?.school.api || '';
  const institute = (user && (tokenInstitute(user.token) || user.institute)) || shell.place?.branch?.institute || null;
  const isSuper = /SUPER/.test(String(user?.role || '').toUpperCase());

  const [links, setLinks] = useState<Links>(EMPTY);
  const [allBranches, setAllBranches] = useState(false);
  const [scope, setScope] = useState<string>('none');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!base || !institute || institute === '__all__') {
      setError('Open a branch first (More → Switch branch), then come back here.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${base}/branding/app-links?institute_uuid=${encodeURIComponent(institute)}`, { headers: { Accept: 'application/json' } });
      const body = await res.json().catch(() => ({}));
      if (res.status === 404) throw new Error("This school's server does not have the social links add-on yet. Please ask Seereon to install it.");
      if (!res.ok) throw new Error(errorText(body, 'Could not load the links.'));
      const d = body?.data || {};
      setLinks({ facebook: d.facebook || '', instagram: d.instagram || '', x: d.x || '', youtube: d.youtube || '', website: d.website || '' });
      setScope(d.scope || 'none');
      setAllBranches(d.scope === 'all' && isSuper);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the links.');
    } finally {
      setLoading(false);
    }
  }, [base, institute, isSuper]);

  useEffect(() => {
    // Started after this render, so the screen shows "Loading" first.
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const save = async () => {
    if (!user || !institute) return;
    setSaving(true);
    try {
      const res = await fetch(`${base}/branding/app-links`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${user.token}`,
          'X-Institute-UUID': institute,
        },
        body: JSON.stringify({ ...links, all_branches: allBranches }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorText(body, res.status === 403 ? 'Only school admins can change these links.' : 'Could not save the links.'));
      Alert.alert('Saved', 'Students will see the new links on their home page within a few minutes.', [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error ? e.message : 'Could not save the links.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>
          These links fill &quot;School Updates&quot; on the home page of the student app (one tab per network)
          {shell.place ? ` for ${placeTitle(shell.place)}` : ''}. Leave a box empty to hide that button.
        </Text>
        {loading ? (
          <Text style={{ color: colors.muted }}>Loading…</Text>
        ) : error ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: colors.red }}>{error}</Text>
            <Button title="Try again" variant="outline" onPress={load} />
          </View>
        ) : (
          <>
            <SectionTitle>Links</SectionTitle>
            {FIELDS.map((f) => (
              <Field
                key={f.key}
                label={f.label}
                right={<Ionicons name={f.icon} size={18} color={colors.muted} />}
                value={links[f.key]}
                onChangeText={(v) => setLinks((l) => ({ ...l, [f.key]: v }))}
                placeholder={f.hint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                textContentType="URL"
              />
            ))}
            {isSuper ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>Use for all branches</Text>
                  <Text style={{ color: colors.muted, fontSize: 13 }}>Branches without their own links show these.</Text>
                </View>
                <Switch value={allBranches} onValueChange={setAllBranches} />
              </View>
            ) : null}
            {scope === 'all' && !allBranches ? (
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                These are the links of all branches. Saving here gives this branch its own links.
              </Text>
            ) : null}
            <Button title="Save links" icon="checkmark" loading={saving} onPress={save} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
