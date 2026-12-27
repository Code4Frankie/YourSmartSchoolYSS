import { User } from '../models/index.js';
import { email, newPassword } from '../validators/common.js';
import { hashPassword } from '../utils/passwords.js';
import { withAudit } from './auditService.js';

const KNOWN_PASSWORDS = ['changeme123!', 'password1234', 'schooladminpass123!'];

/**
 * Creates the first platform admin. There is no default password: an
 * account that can create schools must never have one that others know.
 */
export async function seedPlatformAdmin({ adminEmail, adminPassword }) {
  const checkedEmail = email().required().validate(adminEmail);
  if (checkedEmail.error) throw new Error('Set PLATFORM_ADMIN_EMAIL to your own email address.');
  const checked = newPassword().min(14).required().validate(adminPassword);
  if (checked.error || KNOWN_PASSWORDS.includes(adminPassword.toLowerCase())) {
    throw new Error('Set PLATFORM_ADMIN_PASSWORD to a new password of at least 14 characters.');
  }

  if (await User.exists({ email: checkedEmail.value, schoolId: null })) return { created: false };
  const passwordHash = await hashPassword(adminPassword);
  await withAudit({}, async (session, audit) => {
    const [admin] = await User.create(
      [{ schoolId: null, email: checkedEmail.value, passwordHash, role: 'platform_admin' }],
      { session },
    );
    await audit({ action: 'platform_admin.seeded', entity: 'User', entityId: admin._id });
  });
  return { created: true };
}
