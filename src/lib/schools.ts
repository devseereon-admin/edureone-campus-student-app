import { File, Paths } from 'expo-file-system';
import { API_URL, SCHOOLS_URL, WEB_URL, WHITE_LABEL } from './config';

/**
 * The schools this app can open.
 *
 * One Edureone Campus app serves every school. The first screen asks for the
 * school (and its branch, when it has several), then the app opens that
 * school's own portal - its own screens, modules and branding - and registers
 * push with that school's API.
 *
 * The list comes from the Seereon Control Centre feed
 * (control.edureonecampus.com/app/schools.json, or schools-staging.json for
 * staging builds), so a new school or branch needs no store update. The last
 * good copy is cached for offline use, and a small built-in list covers the
 * very first launch without network.
 */

export type Branch = { code: string; name: string; city?: string; institute?: string };

export type School = {
  code: string;
  name: string;
  shortName?: string;
  city?: string;
  logo?: string;
  /** Portal origin, e.g. https://mps.edureonecampus.com */
  web: string;
  /** API base, e.g. https://api-live.edureonecampus.com/api/v1 */
  api: string;
  loginPath: string;
  terms: string[];
  branches: Branch[];
  /** How the app lays out its screens for this school (Control Centre "App layout"). */
  layout?: Layout;
};

/** modern = the standard Edureone layout (every school); simple = the shorter home and menu (MPS). */
export type Layout = 'modern' | 'simple';
export const layoutOf = (v: unknown): Layout => (v === 'simple' ? 'simple' : 'modern');

/** What the person chose: a school, and its branch when it has several. */
export type Place = { school: Omit<School, 'branches'>; branch?: Branch };

export const placeKey = (p: Place) => `${p.school.code}${p.branch ? `/${p.branch.code}` : ''}`;
export const placeTitle = (p: Place) => p.school.name;
export const placeSubtitle = (p: Place) =>
  p.branch ? [p.branch.name, p.branch.city].filter(Boolean).join(', ') : p.school.city || '';

/* ---------------------------------------------------------------- parsing */

const str = (v: unknown, max = 160) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const codeOf = (v: unknown) => {
  const c = str(v, 60)?.toUpperCase();
  return c && /^[A-Z0-9][A-Z0-9._-]*$/.test(c) ? c : undefined;
};
const https = (v: unknown, originOnly = false): string | undefined => {
  const s = str(v, 500);
  if (!s) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return undefined;
    return originOnly ? u.origin : u.toString().replace(/\/+$/, '');
  } catch {
    return undefined;
  }
};

function parseBranch(raw: unknown): Branch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const code = codeOf(r.code);
  const name = str(r.name);
  if (!code || !name) return null;
  if (r.hidden === true || r.visible === false) return null;
  return { code, name, city: str(r.city), institute: str(r.institute_uuid, 64) };
}

function parseSchool(raw: unknown): School | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const code = codeOf(r.code);
  const name = str(r.name);
  const web = https(r.web_url ?? r.web, true);
  const api = https(r.api_url ?? r.api);
  if (!code || !name || !web || !api) return null;
  const login = str(r.login_path, 120);
  return {
    code,
    name,
    shortName: str(r.short_name, 40),
    city: str(r.city),
    logo: https(r.logo_url ?? r.logo),
    web,
    api,
    loginPath: login && login.startsWith('/') ? login : '/login/student',
    terms: Array.isArray(r.search_terms) ? r.search_terms.map((t) => str(t, 60)).filter((t): t is string => !!t) : [],
    branches: Array.isArray(r.branches) ? r.branches.map(parseBranch).filter((b): b is Branch => !!b) : [],
    layout: layoutOf(r.layout),
  };
}

/** Only well-formed https entries survive; anything else in the feed is ignored. */
export function parseFeed(json: unknown): School[] {
  const list = (json as { schools?: unknown })?.schools;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: School[] = [];
  for (const item of list) {
    const s = parseSchool(item);
    if (s && !seen.has(s.code)) {
      seen.add(s.code);
      out.push(s);
    }
  }
  return out;
}

/* ------------------------------------------------------------ white label */

/**
 * In a school's own app (white label) this is the one school it opens; the
 * school picker is skipped (only its branches are offered, when it has more
 * than one). Null in the shared Edureone Campus app.
 */
export const FIXED_SCHOOL: School | null = WHITE_LABEL ? parseSchool(WHITE_LABEL.school) : null;

/* --------------------------------------------------------------- built-in */

const IS_LIVE = /edureonecampus\.com$/i.test((() => {
  try {
    return new URL(WEB_URL).hostname;
  } catch {
    return '';
  }
})());

/**
 * Used only until the Control Centre feed has been read once. The build's own
 * EXPO_PUBLIC_WEB_URL / EXPO_PUBLIC_API_URL school always comes first.
 */
export const BUILT_IN: School[] = (() => {
  if (FIXED_SCHOOL) return [FIXED_SCHOOL];
  const mps = (web: string, api: string): School => ({
    code: 'MPS',
    name: "Mother's Public School",
    shortName: 'MPS',
    city: 'Odisha',
    logo: `${web}/mothers-public-school-logo.png`,
    web,
    api,
    loginPath: '/login/student',
    terms: ['mothers', 'mother', 'mps'],
    branches: [],
  });
  const list: School[] = [];
  const web = https(WEB_URL, true);
  const api = https(API_URL);
  if (web && api) list.push(mps(web, api));
  if (IS_LIVE) {
    list.push({
      code: 'SAMET',
      name: 'SAMET',
      shortName: 'SAMET',
      city: 'Odisha',
      web: 'https://samet.edureonecampus.com',
      api: 'https://samet-live.edureonecampus.com/api/v1',
      loginPath: '/login/student',
      terms: ['samet'],
      branches: [],
    });
  }
  return list;
})();

/* ------------------------------------------------------------------ cache */

const cacheFile = () => new File(Paths.document, 'schools-feed.json');

function readCache(): School[] {
  try {
    const f = cacheFile();
    return f.exists ? parseFeed(JSON.parse(f.textSync())) : [];
  } catch {
    return [];
  }
}

async function writeCache(json: unknown) {
  try {
    const f = cacheFile();
    if (!f.exists) f.create();
    await f.write(JSON.stringify(json));
  } catch {
    /* the cache is optional */
  }
}

/** Latest feed from the network, else the last feed seen, else the built-in list. */
export async function loadSchools(): Promise<{ schools: School[]; source: 'network' | 'cache' | 'built-in' }> {
  if (FIXED_SCHOOL) return loadFixedSchool(FIXED_SCHOOL);
  if (SCHOOLS_URL) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(SCHOOLS_URL, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = await res.json();
        const schools = parseFeed(json);
        if (schools.length) {
          writeCache(json).catch(() => null);
          return { schools, source: 'network' };
        }
      }
    } catch {
      /* offline or feed not published yet */
    } finally {
      clearTimeout(timer);
    }
  }
  const cached = readCache();
  if (cached.length) return { schools: cached, source: 'cache' };
  return { schools: BUILT_IN, source: 'built-in' };
}

/* ----------------------------------------------------------------- search */

export type SearchHit = { school: School; branch?: Branch };

/**
 * Schools whose name, short name, code, city or search words match, plus
 * individual branches whose name or city match (so "Puri" finds "MPS, Puri").
 */
export function searchSchools(schools: School[], query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return schools.map((school) => ({ school }));
  const has = (s?: string) => !!s && s.toLowerCase().includes(q);
  const hits: SearchHit[] = [];
  for (const school of schools) {
    const schoolHit =
      has(school.name) || has(school.shortName) || has(school.code) || has(school.city) || school.terms.some(has);
    const branchHits = school.branches.filter((b) => has(b.name) || has(b.city) || has(b.code));
    if (schoolHit) hits.push({ school });
    if (school.branches.length > 1) for (const branch of branchHits) hits.push({ school, branch });
  }
  return hits;
}

/** A school with 0 or 1 visible branches needs no branch screen. */
export function placeFor(school: School, branch?: Branch): Place {
  const { branches, ...rest } = school;
  return { school: rest, branch: branch ?? (branches.length === 1 ? branches[0] : undefined) };
}

/**
 * White label: the school is fixed by the build. Its branches come from the
 * brand file, or else from the Control Centre feed entry with the same code
 * (so new branches appear without a store update). Address and name always
 * stay as built.
 */
async function loadFixedSchool(fixed: School): Promise<{ schools: School[]; source: 'network' | 'cache' | 'built-in' }> {
  if (fixed.branches.length || !SCHOOLS_URL) return { schools: [fixed], source: 'built-in' };
  const withBranches = (list: School[]) => {
    const entry = list.find((s) => s.code === fixed.code);
    return entry?.branches.length ? [{ ...fixed, branches: entry.branches }] : null;
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(SCHOOLS_URL, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.ok) {
      const json = await res.json();
      const list = parseFeed(json);
      if (list.length) writeCache(json).catch(() => null);
      const hit = withBranches(list);
      if (hit) return { schools: hit, source: 'network' };
      return { schools: [fixed], source: 'network' };
    }
  } catch {
    /* offline: fall back to the last feed seen */
  } finally {
    clearTimeout(timer);
  }
  const cached = withBranches(readCache());
  return cached ? { schools: cached, source: 'cache' } : { schools: [fixed], source: 'built-in' };
}
