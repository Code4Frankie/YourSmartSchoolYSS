import { FinalReports, ScoreSheet, Subject, Teaching, TermRemark } from '../models/index.js';

export const id = '004-results';

export async function up() {
  for (const model of [Subject, Teaching, ScoreSheet, FinalReports, TermRemark]) await model.createIndexes();
}
