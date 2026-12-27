import { FeePlan, Invoice, Payment } from '../models/index.js';

export const id = '006-fees';

export async function up() {
  for (const model of [FeePlan, Invoice, Payment]) await model.createIndexes();
}
