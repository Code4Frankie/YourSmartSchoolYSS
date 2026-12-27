/**
 * Gets the MongoDB that the tests use, before they start. It is a download
 * of about 400 MB the first time, which can take longer than any one test
 * may. After that it is already on the machine and this takes a moment.
 */
import { DryMongoBinary, MongoBinary } from 'mongodb-memory-server-core';

const options = await DryMongoBinary.generateOptions();
if (!(await DryMongoBinary.locateBinary(options))) {
  console.log(`First run: downloading MongoDB ${options.version} for the tests (about 400 MB). This happens once.`);
}
try {
  await MongoBinary.getPath();
} catch (err) {
  console.error(`\nCould not get MongoDB for the tests: ${err.message}`);
  console.error('Check your connection and run npm test again. No test has run yet.');
  process.exit(1);
}
