const fs = require('node:fs');
const path = require('node:path');

const frontend = path.resolve(__dirname, '..');
const root = path.dirname(frontend);
const args = process.argv.slice(2);
const fix = args.length === 1 && args[0] === '--fix';
const retained = process.env.E2E_RETAIN_EVIDENCE_ARTIFACTS === '1';

function directory(parent, name) {
  const dir = path.join(parent, name);
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!info) return null;
  if (!info.isDirectory()) throw new Error('unsafe_path');
  return dir;
}

function markerAbsent(folder, name) {
  const dir = directory(frontend, folder);
  return !dir || !fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false });
}

function hasEntry(dir, matches) {
  if (!dir) return false;
  const stream = fs.opendirSync(dir);
  try {
    for (let count = 0; count <= 4096; count++) {
      const entry = stream.readSync();
      if (!entry) return false;
      if (matches(entry.name)) return true;
    }
    throw new Error('scan_limit');
  } finally {
    stream.closeSync();
  }
}

function collectChecks() {
  const data = directory(root, 'data_test_e2e');
  const results = directory(frontend, 'test-results');
  return [
    ['pid_file_absent', markerAbsent('tests', '.pids.json')],
    ['frontend_pid_absent', markerAbsent('.e2e-runtime', 'frontend.pid')],
    ['backend_pids_absent', markerAbsent('.e2e-runtime', 'backend-pids.json')],
    ['data_test_e2e_clean', !hasEntry(data, () => true)],
    ['stale_playwright_artifacts_clean', retained || !hasEntry(results, n => n.startsWith('.playwright-artifacts-'))],
  ];
}

function main() {
  if (args.length && !fix) {
    console.error('[cleanup-selftest] unsupported arguments');
    return 64;
  }
  if (['E2E_PID_FILE', 'E2E_DATA_ROOT', 'E2E_RESULTS_DIR'].some(key => process.env[key]?.trim())) {
    console.error('[cleanup-selftest] custom paths are outside the default layout');
    return 75;
  }
  const checks = collectChecks();
  if (retained) console.log('[cleanup-selftest] artifact retention enabled');
  for (const [name, ok] of checks) {
    console.log(`[cleanup-selftest] ${ok ? 'OK' : 'FAIL'} ${name}`);
  }
  const failed = checks.filter(([, ok]) => !ok);
  if (failed.length) {
    console.error(`[cleanup-selftest] ${failed.length} check(s) failed.`);
    if (fix) {
      console.error('[cleanup-selftest] read-only: run ownership unverified, no files removed');
      return 75;
    }
    return 1;
  }
  console.log('[cleanup-selftest] all checks passed.');
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  const reason = error.code || error.message;
  console.error(`[cleanup-selftest] inspection blocked: ${reason}`);
  process.exitCode = 75;
}
