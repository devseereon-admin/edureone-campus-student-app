import type { IconName } from '@/components/ui';

/** Native bottom tabs. Paths are the portal's student routes. */
export const TABS: { key: string; title: string; icon: IconName; path: string }[] = [
  { key: 'home', title: 'Home', icon: 'home-outline', path: '/student/dashboard' },
  { key: 'attendance', title: 'Attendance', icon: 'calendar-outline', path: '/student/attendance' },
  { key: 'fees', title: 'Fees', icon: 'wallet-outline', path: '/student/fees' },
  { key: 'notices', title: 'Notices', icon: 'megaphone-outline', path: '/student/notices' },
];

/**
 * Every student module, shown as cards on the native More screen. Names are
 * the portal's own menu names, so the app and the website say the same thing.
 */
export const MORE_LINKS: { title: string; icon: IconName; path: string; tint: string }[] = [
  { title: 'My Profile', icon: 'person-outline', path: '/profile', tint: '#2563EB' },
  { title: 'My Attendance', icon: 'checkmark-done-outline', path: '/student/attendance', tint: '#16A34A' },
  { title: 'My Timetable', icon: 'time-outline', path: '/student/timetable', tint: '#0891B2' },
  { title: 'Assignments', icon: 'document-text-outline', path: '/student/assignments', tint: '#7C3AED' },
  { title: 'Exams & Results', icon: 'ribbon-outline', path: '/student/exams', tint: '#DB2777' },
  { title: 'Syllabus', icon: 'list-outline', path: '/app/syllabus', tint: '#0284C7' },
  { title: 'Study Materials', icon: 'library-outline', path: '/student/materials', tint: '#0D9488' },
  { title: 'Notices & Communications', icon: 'megaphone-outline', path: '/student/notices', tint: '#EA580C' },
  { title: 'Holiday Calendar & Events', icon: 'calendar-number-outline', path: '/student/calendar', tint: '#DC2626' },
  { title: 'Fees', icon: 'wallet-outline', path: '/student/fees', tint: '#CA8A04' },
  { title: 'Library', icon: 'book-outline', path: '/student/library', tint: '#4F46E5' },
  { title: 'Gate Pass', icon: 'shield-checkmark-outline', path: '/student/gate-pass', tint: '#475569' },
  { title: 'Bus Routes', icon: 'bus-outline', path: '/student/transport', tint: '#F59E0B' },
  { title: 'Gallery', icon: 'images-outline', path: '/student/gallery', tint: '#E11D48' },
  { title: 'Wallet', icon: 'card-outline', path: '/student/wallet', tint: '#059669' },
];

/**
 * Simple layout (MPS feedback, 17 Dec 2026): Assignments is called Homework,
 * Notices gets its own icon, and Exams & Results, Study Materials, Library,
 * Gate Pass, Bus Routes and Wallet are not offered.
 */
const SIMPLE_HIDDEN = ['/student/exams', '/student/materials', '/student/library', '/student/gate-pass', '/student/transport', '/student/wallet'];
// Names (MPS, 19 Dec): Notices, Calendar and Event Gallery everywhere in the app.
const SIMPLE_CHANGES: Record<string, Partial<(typeof MORE_LINKS)[number]>> = {
  '/student/assignments': { title: 'Homework', icon: 'create-outline' },
  '/student/notices': { title: 'Notices', icon: 'newspaper-outline' },
  '/student/calendar': { title: 'Calendar' },
  '/student/gallery': { title: 'Event Gallery' },
};

/**
 * A module tile shows only when the school's portal menu offers that page
 * (the school can switch modules off on its website). The calendar belongs to
 * the portal's notices module; profile and syllabus are always there.
 */
const MENU_ENTRY: Record<string, string | null> = {
  '/profile': null,
  '/app/syllabus': null,
  '/student/calendar': '/student/notices',
};
const inMenu = (path: string, menu: string[] | null) => {
  if (!menu || !menu.length) return true; // not read yet: show everything
  const entry = path in MENU_ENTRY ? MENU_ENTRY[path] : path;
  return entry === null || menu.some((m) => m === entry || m.startsWith(`${entry}/`));
};

export const moreLinks = (layout?: 'modern' | 'simple', menu: string[] | null = null) =>
  (layout === 'simple'
    ? MORE_LINKS.filter((l) => !SIMPLE_HIDDEN.includes(l.path)).map((l) => ({ ...l, ...SIMPLE_CHANGES[l.path] }))
    : MORE_LINKS
  ).filter((l) => inMenu(l.path, menu));

export const START_SIGNED_IN = '/';
export const START_SIGNED_OUT = '/login/student';

/** The native tab bar shows on the signed-in student / parent pages. */
export const showsTabBar = (path: string) => path.startsWith('/student/');

export const activeTab = (path: string) =>
  TABS.find((t) => path === t.path || path.startsWith(`${t.path}/`))?.key ?? (showsTabBar(path) ? 'more' : null);
