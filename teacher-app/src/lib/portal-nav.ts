import type { IconName } from '@/components/ui';

/**
 * Staff app navigation.
 *
 * Staff roles are dynamic: a school can give any teacher accounts, reception
 * or admin modules. So the app never hard-codes a module list. The bottom
 * tabs are the few things every staff member has, and "Modules" is a native
 * screen built from the portal's own side menu, which the portal already
 * filters by that person's permissions (see the bridge's `menu` message).
 */

export type Tab = { key: string; title: string; icon: IconName; path?: string; screen?: '/modules' | '/more' };

export const TABS: Tab[] = [
  // "/" sends each role to its own home (teacher, admin or super admin dashboard).
  { key: 'home', title: 'Home', icon: 'home-outline', path: '/' },
  { key: 'modules', title: 'Modules', icon: 'apps-outline', screen: '/modules' },
  { key: 'alerts', title: 'Alerts', icon: 'notifications-outline', path: '/notifications' },
  { key: 'more', title: 'More', icon: 'grid-outline', screen: '/more' },
];

export const START_SIGNED_IN = '/';
export const START_SIGNED_OUT = '/login';

/** Pages before sign-in is complete (login, OTP, choose branch): no tab bar. */
const PRE_SIGN_IN = /^\/($|login|signup|forgot|otp|verify|reset|select-institute|select-student)/;

export const isHomePath = (path: string) => /^\/((teacher|super|admin|parent)\/)?dashboard(\/|$)/.test(path);

/** The native tab bar shows on every signed-in portal page. */
export const showsTabBar = (path: string) => path.startsWith('/') && !PRE_SIGN_IN.test(path);

export const activeTab = (path: string): string | null => {
  if (!showsTabBar(path)) return null;
  if (isHomePath(path)) return 'home';
  if (/^\/notifications(\/|$)/.test(path)) return 'alerts';
  return 'modules';
};

/** One entry of the portal's side menu, as the bridge read it. */
export type MenuItem = { title: string; path: string };
export type MenuGroup = { label: string; items: MenuItem[] };

/** An icon for a module, guessed from its name (the portal menu has no icon names we can read). */
const ICON_RULES: [RegExp, IconName][] = [
  [/dashboard|home|overview/i, 'speedometer-outline'],
  [/attendance/i, 'checkmark-done-outline'],
  [/timetable|schedule|period/i, 'time-outline'],
  [/assignment|homework/i, 'document-text-outline'],
  [/exam|result|mark|grade|report card/i, 'ribbon-outline'],
  [/lesson|syllabus|curriculum/i, 'book-outline'],
  [/material|document|dms|file/i, 'folder-open-outline'],
  [/fee|payment|collection|transaction|account|finance|wallet|invoice|expense|payroll|salary/i, 'wallet-outline'],
  [/student|admission|enrol|enquir|mpsat|applicant/i, 'people-outline'],
  [/staff|teacher|employee|user|hr\b|role|permission/i, 'person-circle-outline'],
  [/notice|announcement|circular|notification|message|sms/i, 'megaphone-outline'],
  [/leave/i, 'airplane-outline'],
  [/library|book/i, 'library-outline'],
  [/transport|bus|vehicle|route/i, 'bus-outline'],
  [/gate|visitor|security/i, 'shield-checkmark-outline'],
  [/gallery|photo|media/i, 'images-outline'],
  [/calendar|event|holiday/i, 'calendar-outline'],
  [/class|section|subject|course|batch|department/i, 'school-outline'],
  [/hostel|room/i, 'bed-outline'],
  [/inventory|stock|asset|store/i, 'cube-outline'],
  [/id card|card/i, 'card-outline'],
  [/audit|log|analytics|report/i, 'stats-chart-outline'],
  [/institute|branch|campus/i, 'business-outline'],
  [/setting|config|subscription|platform|maintenance/i, 'settings-outline'],
  [/profile/i, 'person-outline'],
];

export const iconForModule = (title: string): IconName =>
  ICON_RULES.find(([re]) => re.test(title))?.[1] ?? 'ellipse-outline';
