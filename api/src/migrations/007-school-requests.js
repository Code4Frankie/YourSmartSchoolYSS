import { SchoolRequest } from '../models/index.js';

export const id = '007-school-requests';

export async function up() {
  await SchoolRequest.createIndexes();
}
