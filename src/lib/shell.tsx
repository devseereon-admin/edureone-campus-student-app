import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { BRAND } from './config';
import { registerForPush, unregisterPush, type WebSession } from './push';
import { BUILT_IN, type Place, layoutOf, loadSchools, placeFor, placeKey } from './schools';
import { KEYS, getItem, getJSON, removeItem, setItem, setJSON } from './storage';

/**
 * Native state around the portal: who is signed in (as reported by the
 * portal), the Face ID / fingerprint lock, and a small command channel so
 * native screens (More, push taps) can drive the portal WebView.
 */

export type PortalUser = WebSession & { name?: string | null; role?: string | null };

type Command = { kind: 'navigate'; path: string } | { kind: 'signOut' } | { kind: 'reload' } | { kind: 'toggleTheme' };

type ShellState = {
  ready: boolean;
  /** True when the portal had a signed-in user the last time the app ran. */
  hadSession: boolean;
  /** The school (and branch) whose portal is showing; null = ask first. */
  place: Place | null;
  /** Schools this phone has added ("My schools"), for switching. */
  places: Place[];
  choosePlace: (p: Place) => void;
  removePlace: (key: string) => void;
  /** Back to the school / branch screens (e.g. a wrong pick, from the login page). */
  changePlace: () => void;
  /** School whose branch list the picker opens on, after changePlace. */
  pickerSchool: string | null;
  /** The school that was open before changePlace, to cancel back to. */
  previousPlace: Place | null;
  restorePlace: () => void;
  /** Was someone signed in to this school's portal last time? */
  signedInBefore: (schoolCode: string) => boolean;
  /** A page to open once the portal of the chosen school has loaded. */
  setPendingPath: (path: string | null) => void;
  takePendingPath: () => string | null;
  user: PortalUser | null;
  path: string;
  locked: boolean;
  biometricAvailable: boolean;
  biometricEnabled: boolean;
  /** The portal is showing its dark theme. */
  dark: boolean;
  setDark: (on: boolean) => void;
  setUser: (u: PortalUser | null) => void;
  setPath: (p: string) => void;
  unlock: () => Promise<boolean>;
  setBiometricEnabled: (on: boolean) => Promise<void>;
  send: (c: Command) => void;
  onCommand: (fn: (c: Command) => void) => () => void;
  /** Pages in the open school's portal menu (its switched-on modules); null until first read. */
  menuPaths: string[] | null;
  setMenuPaths: (schoolCode: string, paths: string[]) => void;
};

const Ctx = createContext<ShellState | null>(null);

const RELOCK_AFTER_MS = 60_000;
const MENUS_KEY = 'edureone.app.menus';
const HAD_SESSION_KEY = 'edureon.had_session';
const PLACES_KEY = 'edureon.places';
const SESSIONS_KEY = 'edureon.signed_in_schools';

type SavedPlaces = { active: string | null; list: Place[] };

const persist = (list: Place[], active: string | null) => setJSON(PLACES_KEY, { active, list } satisfies SavedPlaces).catch(() => null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [hadSession, setHadSession] = useState(false);
  const [user, setUserState] = useState<PortalUser | null>(null);
  const [path, setPath] = useState('/');
  const [locked, setLocked] = useState(false);
  const [biometricAvailable, setBioAvailable] = useState(false);
  const [biometricEnabled, setBio] = useState(false);
  const [dark, setDark] = useState(false);
  const listeners = useRef(new Set<(c: Command) => void>());
  const lastUser = useRef<PortalUser | null>(null);
  const backgroundAt = useRef<number | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [pickerSchool, setPickerSchool] = useState<string | null>(null);
  const [previousPlace, setPreviousPlace] = useState<Place | null>(null);
  const placeRef = useRef<Place | null>(null);
  const [sessions, setSessions] = useState<string[]>([]);
  const pending = useRef<string | null>(null);
  const [menus, setMenus] = useState<Record<string, string[]>>({});

  useEffect(() => {
    (async () => {
      const [saved, signedIn, had, bio, hw, enrolled, savedMenus] = await Promise.all([
        getJSON<SavedPlaces>(PLACES_KEY),
        getJSON<string[]>(SESSIONS_KEY),
        getItem(HAD_SESSION_KEY),
        getItem(KEYS.biometric),
        LocalAuthentication.hasHardwareAsync().catch(() => false),
        LocalAuthentication.isEnrolledAsync().catch(() => false),
        getJSON<Record<string, string[]>>(MENUS_KEY),
      ]);
      if (savedMenus && typeof savedMenus === 'object') setMenus(savedMenus);
      const available = Boolean(hw && enrolled);
      setBioAvailable(available);
      setBio(bio === '1' && available);
      setHadSession(had === '1');
      setLocked(had === '1' && bio === '1' && available);
      let list = Array.isArray(saved?.list) ? saved.list.filter((p) => p?.school?.web && p?.school?.api) : [];
      let active = saved?.active ?? null;
      let signed = Array.isArray(signedIn) ? signedIn : [];
      // Phones that used a single-school build (before the school screen
      // existed) keep going straight to that school.
      if (!list.length && had === '1' && BUILT_IN[0]) {
        const first = placeFor(BUILT_IN[0]);
        list = [first];
        active = placeKey(first);
        signed = [first.school.code];
      }
      setPlaces(list);
      setActiveKey(list.some((p) => placeKey(p) === active) ? active : null);
      setSessions(signed);
      setReady(true);
      // The school's layout is set in the Control Centre and can change at any
      // time: refresh it for the saved schools from the latest list.
      loadSchools()
        .then(({ schools, source }) => {
          if (source === 'built-in') return;
          setPlaces((cur) => {
            let changed = false;
            const next = cur.map((p) => {
              const s = schools.find((x) => x.code === p.school.code);
              if (!s || layoutOf(p.school.layout) === layoutOf(s.layout)) return p;
              changed = true;
              return { ...p, school: { ...p.school, layout: layoutOf(s.layout) } };
            });
            if (!changed) return cur;
            const a = placeRef.current ? placeKey(placeRef.current) : active;
            persist(next, next.some((p) => placeKey(p) === a) ? a : null);
            return next;
          });
        })
        .catch(() => null);
    })();
  }, []);

  const setUser = useCallback((u: PortalUser | null) => {
    const prev = lastUser.current;
    if (prev?.token === u?.token && prev?.institute === u?.institute) return;
    lastUser.current = u;
    setUserState(u);
    const code = placeRef.current?.school.code;
    if (code) {
      setSessions((cur) => {
        const next = u ? (cur.includes(code) ? cur : [...cur, code]) : cur.filter((c) => c !== code);
        if (next !== cur) setJSON(SESSIONS_KEY, next).catch(() => null);
        return next;
      });
    }
    if (u) {
      setItem(HAD_SESSION_KEY, '1').catch(() => null);
      registerForPush(u).catch(() => null);
    } else {
      removeItem(HAD_SESSION_KEY).catch(() => null);
      if (prev) unregisterPush(prev).catch(() => null);
    }
  }, []);

  // Re-lock after a minute in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgroundAt.current = Date.now();
      if (state === 'active' && backgroundAt.current) {
        const away = Date.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (biometricEnabled && lastUser.current && away > RELOCK_AFTER_MS) setLocked(true);
      }
    });
    return () => sub.remove();
  }, [biometricEnabled]);

  const unlock = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: `Unlock ${BRAND.product}`,
      fallbackLabel: 'Use passcode',
      cancelLabel: 'Cancel',
    });
    if (result.success) setLocked(false);
    return result.success;
  }, []);

  const setBiometricEnabled = useCallback(async (on: boolean) => {
    if (on) {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirm to turn on biometric unlock' });
      if (!result.success) return;
      await setItem(KEYS.biometric, '1');
    } else {
      await removeItem(KEYS.biometric);
    }
    setBio(on);
  }, []);

  const place = useMemo(() => places.find((p) => placeKey(p) === activeKey) ?? null, [places, activeKey]);
  useEffect(() => {
    placeRef.current = place;
  }, [place]);


  /**
   * Open another school. Its portal keeps its own sign-in (each portal has
   * its own storage), and this phone stays registered for the previous
   * school's notifications, so switching back needs no new OTP.
   */
  const choosePlace = useCallback((p: Place) => {
    const key = placeKey(p);
    lastUser.current = null;
    setUserState(null);
    setPath('/');
    setPlaces((cur) => {
      // One entry per school: picking another branch of it replaces the old one.
      const next = [...cur.filter((x) => x.school.code !== p.school.code), p];
      persist(next, key);
      return next;
    });
    setActiveKey(key);
  }, []);

  const removePlace = useCallback((key: string) => {
    setPlaces((cur) => {
      const next = cur.filter((x) => placeKey(x) !== key);
      setActiveKey((active) => {
        const a = active === key ? (next[0] ? placeKey(next[0]) : null) : active;
        persist(next, a);
        return a;
      });
      return next;
    });
  }, []);

  const signedInBefore = useCallback((schoolCode: string) => sessions.includes(schoolCode), [sessions]);

  const changePlace = useCallback(() => {
    const cur = placeRef.current;
    lastUser.current = null;
    setUserState(null);
    setPath('/');
    setPickerSchool(cur ? cur.school.code : null);
    // A wrong pick that was never signed in to is not kept in "My schools".
    const other = places.filter((x) => !cur || placeKey(x) !== placeKey(cur));
    const keep = cur && sessions.includes(cur.school.code) ? places : other;
    const back = keep.length ? keep[keep.length - 1] : null;
    setPreviousPlace(cur && sessions.includes(cur.school.code) ? cur : back);
    setPlaces(keep);
    persist(keep, null);
    setActiveKey(null);
  }, [places, sessions]);

  const restorePlace = useCallback(() => {
    if (!previousPlace) return;
    const key = placeKey(previousPlace);
    setPlaces((cur) => {
      const next = cur.some((x) => placeKey(x) === key) ? cur : [...cur, previousPlace];
      persist(next, key);
      return next;
    });
    setActiveKey(key);
    setPreviousPlace(null);
  }, [previousPlace]);
  const setPendingPath = useCallback((p: string | null) => {
    pending.current = p;
  }, []);
  const takePendingPath = useCallback(() => {
    const p = pending.current;
    pending.current = null;
    return p;
  }, []);

  const setMenuPaths = useCallback((schoolCode: string, paths: string[]) => {
    const clean = paths.filter((p) => typeof p === 'string' && p.startsWith('/')).slice(0, 200);
    setMenus((cur) => {
      if ((cur[schoolCode] || []).join('|') === clean.join('|')) return cur;
      const next = { ...cur, [schoolCode]: clean };
      setJSON(MENUS_KEY, next).catch(() => null);
      return next;
    });
  }, []);
  const menuPaths = place ? (menus[place.school.code] ?? null) : null;

  const send = useCallback((c: Command) => {
    listeners.current.forEach((fn) => fn(c));
  }, []);

  const onCommand = useCallback((fn: (c: Command) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const value = useMemo<ShellState>(
    () => ({
      ready, hadSession, place, places, choosePlace, removePlace, changePlace, pickerSchool, previousPlace, restorePlace, signedInBefore, setPendingPath, takePendingPath,
      user, path, locked, biometricAvailable, biometricEnabled, dark, setDark,
      setUser, setPath, unlock, setBiometricEnabled, send, onCommand, menuPaths, setMenuPaths,
    }),
    [ready, hadSession, place, places, choosePlace, removePlace, changePlace, pickerSchool, previousPlace, restorePlace, signedInBefore, setPendingPath, takePendingPath,
      user, path, locked, biometricAvailable, biometricEnabled, dark, setUser, unlock, setBiometricEnabled, send, onCommand, menuPaths, setMenuPaths],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShell(): ShellState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useShell outside ShellProvider');
  return v;
}

