import { Announcement, Consent, ParentLink } from '../models/index.js';

export const id = '005-parents';

export async function up() {
  for (const model of [ParentLink, Consent, Announcement]) await model.createIndexes();
}
