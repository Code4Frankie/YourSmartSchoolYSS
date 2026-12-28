/** What each role is called on screen. */
export const PLATFORM_ROLES = {
  platform_admin: 'Super admin',
  platform_schools: 'Schools admin',
  platform_support: 'Support',
};
export const ROLE_NAMES = { ...PLATFORM_ROLES, school_admin: 'School admin', teacher: 'Teacher', parent: 'Parent' };

/** Who may use two-step sign-in: the accounts that reach the most. */
export const TWO_STEP = [...Object.keys(PLATFORM_ROLES), 'school_admin'];
