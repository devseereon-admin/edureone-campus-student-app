import Ionicons from '@expo/vector-icons/Ionicons';
import NetInfo from '@react-native-community/netinfo';
import { BlurView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import { Directory, File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import * as Print from 'expo-print';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View, AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation, type WebViewProps } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { Button, colors } from '@/components/ui';
import { SIGN_OUT_SCRIPT, TOGGLE_THEME_SCRIPT, injectedBeforeLoad, navigateScript, parseBridgeMessage } from '@/lib/bridge';
import { SchoolPicker } from '@/components/school-picker';
import { BRAND } from '@/lib/config';
import { FIXED_SCHOOL, type Place, layoutOf, placeKey } from '@/lib/schools';
import { openLocalFile } from '@/lib/files';
import { START_SIGNED_IN, START_SIGNED_OUT, TABS, activeTab, showsTabBar } from '@/lib/portal-nav';
import { useShell } from '@/lib/shell';

// react-native-webview's class typings resolve to `never` under TypeScript 6;
// describe the bits we use.
type WebViewHandle = { injectJavaScript: (js: string) => void; reload: () => void; goBack: () => void };
const PortalWebView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewHandle> }>;

const PILL_HEIGHT = 62;
const PILL_PAD = 5;
/** Tells the portal how much room to leave under its pages for the tab bar. */
const reserveScript = (px: number) =>
  `document.documentElement.style.setProperty('--edureone-tabbar', '${Math.round(px)}px'); true;`;

const safeName = (name: string) => name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'download';

function downloadsDir() {
  const dir = new Directory(Paths.cache, 'downloads');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

async function saveBase64(name: string, mime: string, base64: string) {
  const file = new File(downloadsDir(), safeName(name));
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  await openLocalFile(file.uri, mime);
}

/** Saves a file for the in-app viewer and returns its local address. */
function saveForViewing(name: string, base64: string) {
  const file = new File(downloadsDir(), safeName(name));
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  return file.uri;
}

/** Sites whose pages belong in their own apps (links tapped inside the school's social feed). */
const SOCIAL_HOSTS = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|x\.com|twitter\.com|t\.co|youtube\.com|youtu\.be|threads\.net|whatsapp\.com|wa\.me)$/i;
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

async function saveFromUrl(url: string, name: string, token?: string | null) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const target = new File(downloadsDir(), safeName(name));
  const file = await File.downloadFileAsync(url, target, { headers, idempotent: true });
  await openLocalFile(file.uri, file.type || undefined);
}

const openExternal = (url: string) =>
  WebBrowser.openBrowserAsync(url, {
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    controlsColor: colors.primary,
  }).catch(() => Linking.openURL(url));

/** First the school (and branch) screen, then that school's portal. */
export default function Home() {
  const shell = useShell();
  if (!shell.place) {
    return (
      <SchoolPicker
        onPicked={shell.choosePlace}
        initialSchool={shell.pickerSchool}
        onCancel={shell.previousPlace ? shell.restorePlace : undefined}
      />
    );
  }
  // A new portal (and WebView) per school: each keeps its own sign-in.
  return <Portal key={placeKey(shell.place)} place={shell.place} />;
}

const insetScript = (top: number) => `window.__edureoneInsets && window.__edureoneInsets(${Math.round(top)}); true;`;

function Portal({ place }: { place: Place }) {
  const shell = useShell();
  const { setUser, setPath, onCommand, setDark, dark, setMenuPaths } = shell;
  const insets = useSafeAreaInsets();
  const web = useRef<WebViewHandle>(null);
  const WEB_URL = place.school.web;
  const WEB_ORIGIN = place.school.web;
  const schoolApi = place.school.api;
  const schoolCode = place.school.code;
  const loginPath = place.school.loginPath || START_SIGNED_OUT;
  const INJECTED = useMemo(
    () =>
      injectedBeforeLoad(WEB_ORIGIN, {
        name: place.school.name,
        short: place.school.shortName,
        branch: place.branch?.name,
        logo: place.school.logo,
        api: place.school.api,
        layout: layoutOf(place.school.layout),
        top: insets.top,
        // iPhone: swipe from the left edge goes back (the app's own page list).
        edgeBack: Platform.OS === 'ios',
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- insets.top only seeds the first page; the effect below keeps it current.
    [WEB_ORIGIN, place.school.name, place.school.shortName, place.branch?.name, place.school.logo, place.school.api, place.school.layout],
  );
  // A side menu, popup or sheet is covering the page: hide the tab bar.
  const [overlay, setOverlay] = useState(false);
  const [pageBg, setPageBg] = useState<string | null>(null);
  const bg = pageBg || (dark ? '#040913' : '#fff');
  const [startPath] = useState(() => (shell.signedInBefore(place.school.code) ? START_SIGNED_IN : loginPath));
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [offline, setOffline] = useState(false);
  const canBackRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<{ uri: string; name: string; mime: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [keyboard, setKeyboard] = useState(0);
  const [firstPath] = useState(() => shell.takePendingPath());
  const pendingPath = useRef<string | null>(firstPath);
  const loadedOnce = useRef(false);
  const [loaded, setLoaded] = useState(false);

  const tabBar = Boolean(shell.user && showsTabBar(shell.path) && keyboard === 0);
  const pillBottom = Math.max(insets.bottom, 12);
  // Room the portal leaves under its pages for the floating tab bar.
  const reserve = tabBar ? PILL_HEIGHT + pillBottom + 8 : 0;
  const reserveRef = useRef(reserve);
  useEffect(() => {
    reserveRef.current = reserve;
    if (loaded) web.current?.injectJavaScript(reserveScript(reserve));
  }, [reserve, loaded]);

  // iOS-style capsule that glides to the selected tab.
  const [pillWidth, setPillWidth] = useState(0);
  const [capsuleX] = useState(() => new Animated.Value(0));
  const activeIndex = (() => {
    const k = activeTab(shell.path);
    return k === 'more' ? TABS.length : TABS.findIndex((t) => t.key === k);
  })();
  useEffect(() => {
    if (pillWidth <= 0 || activeIndex < 0) return;
    const w = (pillWidth - PILL_PAD * 2) / (TABS.length + 1);
    Animated.spring(capsuleX, { toValue: activeIndex * w, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [activeIndex, pillWidth, capsuleX]);

  const go = useCallback((path: string) => {
    if (!loadedOnce.current) {
      pendingPath.current = path;
      return;
    }
    web.current?.injectJavaScript(navigateScript(path));
  }, []);

  // Commands from native screens (More, push taps).
  useEffect(
    () =>
      onCommand((c) => {
        if (c.kind === 'navigate') go(c.path);
        if (c.kind === 'reload') web.current?.reload();
        if (c.kind === 'signOut') web.current?.injectJavaScript(SIGN_OUT_SCRIPT);
        if (c.kind === 'toggleTheme') web.current?.injectJavaScript(TOGGLE_THEME_SCRIPT);
      }),
    [onCommand, go],
  );

  useEffect(
    () =>
      NetInfo.addEventListener((s) => {
        const isOff = s.isConnected === false;
        setOffline(isOff);
        if (!isOff && failed) {
          setFailed(false);
          web.current?.reload();
        }
      }),
    [failed],
  );

  // Android 15+ draws edge-to-edge, so the window no longer shrinks for the
  // keyboard and a WebView's inputs would sit behind it. Lift the portal
  // above the keyboard ourselves (iOS's WKWebView already does this).
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Android back button: back through the pages seen in the app, then leave
  // the app. (The portal's raw history also holds login / student-selection
  // steps that bounce straight back, which made back loop.)
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canBackRef.current) return false;
      web.current?.injectJavaScript('window.__edureoneBack && window.__edureoneBack(); true;');
      return true;
    });
    return () => sub.remove();
  }, []);

  const onMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      const msg = parseBridgeMessage(event.nativeEvent.data);
      if (!msg) return;
      switch (msg.type) {
        case 'route':
          canBackRef.current = !!msg.canBack;
          setPath(msg.path);
          break;
        case 'session':
          setUser(msg.token ? { token: msg.token, institute: msg.institute, name: msg.name, role: msg.role, api: schoolApi } : null);
          break;
        case 'external':
          openExternal(msg.url);
          break;
        case 'overlay':
          setOverlay(msg.open);
          break;
        case 'menu':
          if (Array.isArray(msg.paths)) setMenuPaths(schoolCode, msg.paths);
          break;
        case 'print':
          // Print / receipt pages: the phone's own print screen (also saves as PDF).
          Print.printAsync({ html: msg.html }).catch(() => null);
          break;
        case 'theme':
          setDark(msg.dark);
          setPageBg(msg.bg && /^rgb\(\d+,\d+,\d+\)$/.test(msg.bg) ? msg.bg : null);
          break;
        case 'view':
          // A receipt to look at: iPhone shows it in the app's viewer, Android
          // in the system print preview (which can also save it as PDF).
          try {
            const uri = saveForViewing(msg.name, msg.base64);
            if (Platform.OS === 'ios') setViewer({ uri, name: msg.name, mime: msg.mime });
            else await Print.printAsync({ uri });
          } catch {
            await saveBase64(msg.name, msg.mime, msg.base64).catch(() => null);
          }
          break;
        case 'download':
        case 'downloadUrl':
          setBusy(true);
          try {
            if (msg.type === 'download') await saveBase64(msg.name, msg.mime, msg.base64);
            else await saveFromUrl(msg.url, msg.name, msg.token);
          } catch {
            if (msg.type === 'downloadUrl') openExternal(msg.url);
          } finally {
            setBusy(false);
          }
          break;
      }
    },
    [setPath, setUser, setDark, schoolApi, setMenuPaths, schoolCode],
  );

  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    const url = req.url || '';
    // A file (PDF, image) the portal tries to show in place of the page: open
    // it as a file instead, so the portal stays and there is a way back.
    if (/^(blob:|data:)/i.test(url) && req.isTopFrame !== false) {
      web.current?.injectJavaScript(`window.__edureoneSendBlob && window.__edureoneSendBlob(${JSON.stringify(url)}); true;`);
      return false;
    }
    // A post or profile opened from the school's social feed: open it in the
    // Facebook / Instagram / X app (or browser), never in place of the portal.
    if (req.isTopFrame !== false && /^https?:/i.test(url) && SOCIAL_HOSTS.test(hostOf(url))) {
      Linking.openURL(url).catch(() => null);
      return false;
    }
    if (/^(https?:|about:|blob:|data:|javascript:)/i.test(url)) return true;
    // upi://, tel:, mailto:, intent:, whatsapp: ... belong to other apps.
    Linking.openURL(url).catch(() => null);
    return false;
  }, []);

  const onNavState = useCallback(
    (nav: WebViewNavigation) => {
      // Payment gateway or another site: no tab bar until we are back on the portal.
      if (WEB_ORIGIN && nav.url && !nav.url.startsWith(WEB_ORIGIN)) setPath('#external');
    },
    [setPath, WEB_ORIGIN],
  );

  // Back to the front: the page checks for a new portal version (and reloads
  // after a long break) so features the school adds show up without a manual refresh.
  useEffect(() => {
    let since = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const away = since ? Date.now() - since : 0;
        since = 0;
        web.current?.injectJavaScript(`window.__edureoneResume && window.__edureoneResume(${away}); true;`);
      } else if (!since) since = Date.now();
    });
    return () => sub.remove();
  }, []);

  const topRef = useRef(insets.top);
  useEffect(() => {
    topRef.current = insets.top;
    web.current?.injectJavaScript(insetScript(insets.top));
  }, [insets.top]);

  // The school's layout changed in the Control Centre while the app is open.
  const layout = layoutOf(place.school.layout);
  useEffect(() => {
    web.current?.injectJavaScript(`window.__edureoneSetLayout && window.__edureoneSetLayout(${JSON.stringify(layout)}); true;`);
  }, [layout]);

  const onLoadEnd = useCallback(() => {
    setLoading(false);
    web.current?.injectJavaScript(reserveScript(reserveRef.current));
    web.current?.injectJavaScript(insetScript(topRef.current));
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      setLoaded(true);
      if (pendingPath.current) {
        web.current?.injectJavaScript(navigateScript(pendingPath.current));
        pendingPath.current = null;
      }
    }
  }, []);

  if (!WEB_URL) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.title}>Portal address missing</Text>
        <Text style={styles.body}>This build was made without EXPO_PUBLIC_WEB_URL.</Text>
      </View>
    );
  }

  const tab = activeTab(shell.path);
  const tabIndex = tab === 'more' ? TABS.length : TABS.findIndex((t) => t.key === tab);
  const tabWidth = pillWidth > 0 ? (pillWidth - PILL_PAD * 2) / (TABS.length + 1) : 0;

  return (
    // Full screen: the page is drawn under the status bar / notch / Dynamic
    // Island and pads its own content by --eapp-top (see bridge.ts).
    <View style={{ flex: 1, backgroundColor: bg, paddingBottom: keyboard }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {progress > 0 && progress < 1 && loaded ? (
        <View style={[styles.progress, { top: insets.top, width: `${Math.round(progress * 100)}%` }]} />
      ) : null}
      <PortalWebView
        ref={web}
        source={{ uri: `${WEB_URL}${startPath}` }}
        style={{ flex: 1 }}
        originWhitelist={['*']}
        injectedJavaScriptBeforeContentLoaded={INJECTED}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={onShouldStart}
        onNavigationStateChange={onNavState}
        onLoadEnd={onLoadEnd}
        onLoadProgress={(e) => setProgress(e.nativeEvent.progress)}
        overScrollMode="never"
        cacheEnabled
        onError={() => setFailed(true)}
        onHttpError={(e) => {
          if (e.nativeEvent.statusCode >= 500 && e.nativeEvent.url.startsWith(WEB_ORIGIN)) setFailed(true);
        }}
        onContentProcessDidTerminate={() => web.current?.reload()}
        onRenderProcessGone={() => web.current?.reload()}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        // Off: the browser's own back list loops through login steps. The
        // bridge gives iPhone a left-edge swipe that uses the app's page list.
        allowsBackForwardNavigationGestures={false}
        pullToRefreshEnabled
        allowsInlineMediaPlayback
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        mixedContentMode="never"
        textZoom={100}
        // A number, not "normal": the Android view manager casts this prop to a
        // Double and crashes on a string (iOS "normal" scrolling = 0.998).
        decelerationRate={0.998}
        applicationNameForUserAgent="EdureoneCampusApp/1"
        webviewDebuggingEnabled={__DEV__}
      />

      {tabBar && !overlay ? (
        <View style={[styles.pillShadow, dark && styles.pillShadowDark, { bottom: pillBottom }]} pointerEvents="box-none">
          <View style={[styles.pill, dark && styles.pillDark]} onLayout={(e) => setPillWidth(e.nativeEvent.layout.width)}>
            {Platform.OS === 'ios' ? (
              <BlurView tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} intensity={90} style={StyleSheet.absoluteFill} />
            ) : null}
            {pillWidth > 0 && tabIndex >= 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.capsule,
                  dark && styles.capsuleDark,
                  { left: PILL_PAD + 3, width: tabWidth - 6, transform: [{ translateX: capsuleX }] },
                ]}
              />
            ) : null}
            {TABS.map((t) => (
              <TabButton
                key={t.key}
                icon={t.icon}
                title={t.title}
                active={tab === t.key}
                dark={dark}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => null);
                  go(t.path);
                }}
              />
            ))}
            <TabButton
              icon="grid-outline"
              title="More"
              active={tab === 'more'}
              dark={dark}
              onPress={() => {
                Haptics.selectionAsync().catch(() => null);
                router.push('/more');
              }}
            />
          </View>
        </View>
      ) : (
        <View style={{ height: keyboard ? 0 : insets.bottom, backgroundColor: bg }} />
      )}

      {!shell.user && loaded && /^\/(login|otp|forgot|verify)/.test(shell.path) && (!FIXED_SCHOOL || place.branch) ? (
        // Not signed in yet: a way back to the school / branch screens.
        <Pressable
          onPress={shell.changePlace}
          hitSlop={8}
          style={({ pressed }) => [styles.changePill, { top: insets.top + 10 }, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="Change school or branch">
          <Ionicons name="chevron-back" size={18} color={colors.primary} />
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.changeTitle} numberOfLines={1}>
              {FIXED_SCHOOL ? 'Change branch' : place.branch ? 'Change school or branch' : 'Change school'}
            </Text>
            <Text style={styles.changeSub} numberOfLines={1}>
              {[place.school.shortName || place.school.name, place.branch?.name].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {loading && !loaded ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Image source={require('@/assets/brand/edureone-logo.png')} style={{ width: 180, height: 110 }} contentFit="contain" />
          <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />
        </View>
      ) : null}

      {failed || (offline && !loaded) ? (
        <View style={[StyleSheet.absoluteFill, styles.center, { paddingTop: insets.top }]}>
          <Ionicons name="cloud-offline-outline" size={56} color={colors.muted} />
          <Text style={styles.title}>{offline ? 'You are offline' : `Could not reach ${BRAND.product}`}</Text>
          <Text style={styles.body}>Check your internet connection and try again. The app reconnects automatically.</Text>
          <View style={{ alignSelf: 'stretch', marginTop: 12 }}>
            <Button
              title="Try again"
              icon="refresh"
              onPress={() => {
                setFailed(false);
                web.current?.reload();
              }}
            />
          </View>
        </View>
      ) : null}

      {offline && loaded && !failed ? (
        <View style={[styles.banner, { top: insets.top }]}>
          <Text style={styles.bannerText}>You are offline</Text>
        </View>
      ) : null}

      {busy ? (
        <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: 'rgba(255,255,255,0.6)' }]}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={[styles.body, { marginTop: 8 }]}>Preparing file…</Text>
        </View>
      ) : null}

      <Modal visible={!!viewer} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setViewer(null)}>
        {viewer ? (
          <View style={{ flex: 1, backgroundColor: '#fff' }}>
            <View style={styles.viewerBar}>
              <Pressable onPress={() => setViewer(null)} hitSlop={10} accessibilityRole="button">
                <Text style={styles.viewerBtn}>Done</Text>
              </Pressable>
              <Text style={styles.viewerTitle} numberOfLines={1}>{viewer.name.replace(/\.pdf$/i, '')}</Text>
              <Pressable onPress={() => { openLocalFile(viewer.uri, viewer.mime).catch(() => null); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Share or save">
                <Ionicons name="share-outline" size={22} color={colors.primary} />
              </Pressable>
            </View>
            <WebView
              source={{ uri: viewer.uri }}
              originWhitelist={['file://*']}
              allowingReadAccessToURL={viewer.uri}
              allowFileAccess
              style={{ flex: 1 }}
            />
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

function TabButton({
  icon,
  title,
  active,
  dark,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  active: boolean;
  dark?: boolean;
  onPress: () => void;
}) {
  const on = dark ? '#F1F5F9' : colors.primary;
  const off = dark ? '#94A3B8' : colors.muted;
  const filled = (active ? String(icon).replace('-outline', '') : icon) as React.ComponentProps<typeof Ionicons>['name'];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && { transform: [{ scale: 0.94 }] }]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={title}>
      <View style={styles.tabInner}>
        <Ionicons name={filled} size={21} color={active ? on : off} />
        <Text numberOfLines={1} style={[styles.tabText, { color: active ? on : off, fontWeight: active ? '700' : '500' }]}>{title}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  viewerBtn: { color: colors.primary, fontSize: 17, fontWeight: '600' },
  viewerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: '#0F172A' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#fff', gap: 8 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text, textAlign: 'center', marginTop: 8 },
  body: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  // Floating pill tab bar: frosted glass on iOS, translucent white on Android.
  pillShadow: {
    position: 'absolute',
    left: 14,
    right: 14,
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    shadowColor: '#0B1024',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    backgroundColor: Platform.OS === 'ios' ? 'transparent' : 'rgba(255,255,255,0.94)',
  },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: PILL_PAD,
    borderRadius: PILL_HEIGHT / 2,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(28,37,64,0.10)',
    backgroundColor: Platform.OS === 'ios' ? 'rgba(255,255,255,0.35)' : 'transparent',
  },
  pillShadowDark: { backgroundColor: Platform.OS === 'ios' ? 'transparent' : 'rgba(17,24,39,0.96)', shadowOpacity: 0.4 },
  pillDark: { borderColor: 'rgba(255,255,255,0.10)', backgroundColor: Platform.OS === 'ios' ? 'rgba(15,23,42,0.35)' : 'transparent' },
  capsuleDark: { backgroundColor: 'rgba(255,255,255,0.12)' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
  tabInner: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  // Soft, fully rounded capsule behind the selected tab (no hard box edges).
  capsule: {
    position: 'absolute',
    left: 0,
    top: 5,
    bottom: 5,
    borderRadius: 999,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(28,37,64,0.10)' : 'rgba(28,37,64,0.08)',
  },
  tabText: { fontSize: 10.5 },
  changePill: {
    position: 'absolute',
    left: 14,
    maxWidth: '80%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingLeft: 8,
    paddingRight: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(28,37,64,0.12)',
    shadowColor: '#0B1024',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  changeTitle: { fontSize: 13.5, fontWeight: '700', color: colors.primary },
  changeSub: { fontSize: 11.5, color: colors.muted },
  progress: { position: 'absolute', left: 0, height: 2, backgroundColor: colors.accent, zIndex: 10 },
  banner: { position: 'absolute', left: 0, right: 0, backgroundColor: colors.amber, paddingVertical: 4 },
  bannerText: { color: '#fff', textAlign: 'center', fontWeight: '600', fontSize: 12 },
});
