// Usage: npm run test:atlas
// Runs the tests on your own MongoDB cluster, in a separate database that is emptied first.
// Only the address is read from .env, so the tests never use your email or Razorpay keys.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dotenv = require('dotenv');

const root = path.join(__dirname, '..');
const { MONGODB_URI } = dotenv.parse(fs.readFileSync(path.join(root, '.env')));
if (!MONGODB_URI) throw new Error('MONGODB_URI is missing in backend/.env');

const uri = new URL(MONGODB_URI);
uri.pathname = '/autoflow_test';
const run = spawnSync(process.execPath, ['--test', 'test/api.test.js'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, MONGODB_TEST_URI: uri.toString() },
});
process.exit(run.status ?? 1);
