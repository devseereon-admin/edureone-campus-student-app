/** Roles that may change the school's social links (the school API checks this too). */
export const SOCIAL_ADMIN_ROLES = ['SUPER_ADMIN', 'SUPERADMIN', 'ADMIN', 'INSTITUTE_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'];

export const canEditSocialLinks = (role?: string | null) =>
  !!role && SOCIAL_ADMIN_ROLES.includes(role.toUpperCase().trim().replace(/\s+/g, '_'));
