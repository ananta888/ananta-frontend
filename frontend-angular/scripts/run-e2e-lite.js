const fs = require('node:fs');
const path = require('node:path');
const { TextDecoder } = require('node:util');

const resultsDir = path.resolve(__dirname, '..', 'test-results');
const resultsPath = path.join(resultsDir, 'results.json');
const maxBytes = 2 * 1024 * 1024;
const statuses = new Set(['passed', 'failed', 'timedOut', 'skipped', 'interrupted']);

function requireValid(condition) {
  if (!condition) throw new Error('invalid report');
}

function readReport() {
  requireValid(!process.env.E2E_RESULTS_DIR?.trim());
  requireValid(fs.lstatSync(resultsDir).isDirectory());
  const file = fs.lstatSync(resultsPath);
  requireValid(file.isFile() && file.nlink === 1 && file.size > 0 && file.size < maxBytes);
  const fd = fs.openSync(resultsPath, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const info = fs.fstatSync(fd);
    requireValid(info.isFile() && info.nlink === 1 && info.dev === file.dev && info.ino === file.ino);
    const bytes = Buffer.alloc(file.size + 1);
    let used = 0;
    while (used < bytes.length) {
      const n = fs.readSync(fd, bytes, used, bytes.length - used, null);
      if (!n) break;
      used += n;
    }
    requireValid(used === file.size && fs.fstatSync(fd).ctimeMs === file.ctimeMs);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)));
  } finally {
    fs.closeSync(fd);
  }
}

function collectFailures(suite, acc, depth = 0) {
  requireValid(depth <= 32 && Array.isArray(suite.specs));
  for (const spec of suite.specs) {
    requireValid(Array.isArray(spec.tests) && spec.tests.length > 0);
    for (const test of spec.tests) {
      const { status, expectedStatus, results } = test;
      requireValid(typeof status === 'string' && Object.hasOwn(acc.counts, status));
      requireValid(['passed', 'failed', 'skipped'].includes(expectedStatus));
      requireValid(Array.isArray(results) && results.every(r => statuses.has(r.status)));
      const attempts = results.filter(r => r.status !== 'skipped');
      const matched = attempts.filter(r => r.status === expectedStatus).length;
      if (status === 'skipped') requireValid(attempts.length === 0);
      if (status === 'expected') requireValid(matched > 0 && matched === attempts.length);
      if (status === 'flaky') requireValid(matched > 0 && matched < attempts.length);
      acc.counts[status]++;
      acc.total++;
      if (status === 'unexpected' || status === 'flaky') {
        if (acc.failures.length < 20) {
          acc.failures.push({ number: acc.total, status, last: results.at(-1)?.status || 'no result' });
        }
      }
    }
  }
  if (suite.suites !== undefined) {
    requireValid(Array.isArray(suite.suites));
    for (const child of suite.suites) collectFailures(child, acc, depth + 1);
  }
}

function printFailureSummary(report) {
  requireValid(Array.isArray(report.suites) && Array.isArray(report.errors));
  const counts = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
  const acc = { counts, failures: [], total: 0 };
  for (const suite of report.suites) collectFailures(suite, acc);
  for (const key of Object.keys(counts)) requireValid(report.stats[key] === counts[key]);
  const problems = counts.unexpected + counts.flaky;
  const errors = report.errors.length;
  console.log('[ananta:e2e-lite] Existing report only. No tests started.');
  console.log(JSON.stringify({ ...counts, errors }));
  if (problems || errors) {
    console.error('[ananta:e2e-lite] Failure summary:');
    for (const item of acc.failures) console.error(`- test #${item.number}: ${item.status} (${item.last})`);
    if (problems > 20) console.error(`- ... ${problems - 20} more`);
    return 1;
  }
  if (!counts.expected) {
    console.error('[ananta:e2e-lite] No executed tests in report.');
    return 75;
  }
  return 0;
}

function main(args) {
  if (args.length !== 1 || args[0] !== '--summary-only') {
    console.error('[ananta:e2e-lite] Runner unavailable. Use --summary-only for an existing report.');
    return args.length ? 64 : 75;
  }
  try {
    return printFailureSummary(readReport());
  } catch {
    console.error('[ananta:e2e-lite] Cannot verify default test-results/results.json. No tests started.');
    return 75;
  }
}

process.exitCode = main(process.argv.slice(2));
