import { call } from '../api.js';
import { keepProfile, letterhead } from '../letterhead.js';
import { confirm, field, form, h, heading, say } from '../ui.js';

const MOST_LETTERS = 200_000;

/** Makes a picture small on this device, so a big photo is never sent. */
async function shrink(file) {
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('We could not open that picture. Choose a PNG or JPEG picture.');
  }
  for (const side of [256, 192, 128]) {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = h('canvas', { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) });
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL('image/png').split(',')[1];
    if (png.length <= MOST_LETTERS) return png;
  }
  throw new Error('We could not make that picture small enough. Please choose another.');
}

export async function detailsView({ session, refresh }) {
  const profile = await call('GET', '/school/profile');
  const as = session.user.id;
  await keepProfile(as, profile);
  const saved = async (answer, words) => {
    await keepProfile(as, answer);
    say(words);
    await refresh();
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Remove the logo?', text: 'Papers will show the school’s first letters instead.', yes: 'Remove logo' }))) return;
    try {
      await saved(await call('DELETE', '/school/logo'), 'The logo is removed.');
    } catch (err) {
      say(err.message, 'bad');
    }
  };
  return [
    heading('School details'),
    h('p', {}, 'These stand at the top of report cards, invoices and receipts, like this:'),
    h('div', { class: 'report' }, letterhead(session.school.name)),
    h('section', { class: 'panel' }, h('h2', {}, 'Logo'),
      form({
        label: profile.logo ? 'Change logo' : 'Save logo',
        submit: async ({ picture }) => {
          if (!picture?.size) throw new Error('Please choose a picture first.');
          await saved(await call('PUT', '/school/logo', { body: { png: await shrink(picture) } }), 'The logo is saved.');
        },
      }, field('Picture of your logo', 'picture', {
        type: 'file', accept: 'image/png,image/jpeg,image/webp', hint: 'A PNG or JPEG picture. A square one looks best. You can add it later.',
      })),
      profile.logo && h('button', { type: 'button', class: 'danger', onclick: remove }, 'Remove logo')),
    h('section', { class: 'panel' }, h('h2', {}, 'Address and more'),
      form({
        label: 'Save details',
        submit: async (values) => {
          const body = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value.trim()]));
          await saved(await call('PUT', '/school/profile', { body }), 'The details are saved.');
        },
      },
      field('Address (optional)', 'address', { value: profile.address, maxlength: '200' }),
      field('Phone (optional)', 'phone', { value: profile.phone, type: 'tel', maxlength: '20', hint: 'The school’s own number. Parents will see it.' }),
      field('Motto (optional)', 'motto', { value: profile.motto, maxlength: '120' }))),
  ];
}
