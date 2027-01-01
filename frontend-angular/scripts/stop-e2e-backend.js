const fs = require('node:fs');
const path = require('node:path');

const runtime = path.resolve(__dirname, '..', '.e2e-runtime');
const pidFile = path.join(runtime, 'backend-pids.json');
const maxBytes = 8192;

const roles = new Set(['hub', 'alpha', 'beta']);

function validEntry(entry) {
  if (!entry || !roles.has(entry.name)) return false;
  if (!Number.isInteger(entry.pid) || entry.pid < 0 || entry.pid > 2147483647) return false;
  if (Object.keys(entry).some(k => !['name', 'pid', 'logPath'].includes(k))) return false;
  if (!Object.hasOwn(entry, 'logPath')) return true;
  const log = entry.logPath;
  return typeof log === 'string' && !/[\u0000-\u001f]/.test(log) &&
    log.replaceAll('\\', '/').endsWith('/backend-logs/' + entry.name + '.log');
}

function markerFormat(bytes) {
  const malformed = { status: 'malformed' };
  const raw = bytes.toString('utf8');
  if (!Buffer.from(raw).equals(bytes)) return malformed;
  const text = raw.replaceAll('\r\n', '\n').replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, '');
  let entries;
  try {
    entries = JSON.parse(text);
  } catch {
    return malformed;
  }
  if (!Array.isArray(entries) || entries.length !== roles.size || !entries.every(validEntry)) return malformed;
  if (new Set(entries.map(e => e.name)).size !== roles.size) return malformed;
  if (text !== JSON.stringify(entries) && text !== JSON.stringify(entries, null, 2)) return malformed;
  const positive = entries.filter(e => e.pid > 0);
  if (new Set(positive.map(e => e.pid)).size !== positive.length) return malformed;
  return { status: 'present', positivePids: positive.length, placeholders: entries.length - positive.length };
}

function inspectMarker() {
  const dir = fs.lstatSync(runtime, { throwIfNoEntry: false });
  if (!dir) return { status: 'absent' };
  if (!dir.isDirectory()) return { status: 'unsafe' };
  const file = fs.lstatSync(pidFile, { throwIfNoEntry: false });
  if (!file) return { status: 'absent' };
  if (!file.isFile() || file.nlink !== 1 || file.size > maxBytes) return { status: 'unsafe' };

  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  if (O_NOFOLLOW === undefined || O_NONBLOCK === undefined) return { status: 'unsupported' };
  const fd = fs.openSync(pidFile, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== file.dev || opened.ino !== file.ino) return { status: 'unsafe' };
    const bytes = Buffer.alloc(maxBytes + 1);
    const used = fs.readSync(fd, bytes, 0, bytes.length, null);
    const after = fs.fstatSync(fd);
    if (used !== file.size || after.size !== file.size || after.ctimeMs !== file.ctimeMs) return { status: 'changed' };
    return markerFormat(bytes.subarray(0, used));
  } finally {
    fs.closeSync(fd);
  }
}

function check(args) {
  if (!args.length) return { status: 'stop-disabled' };
  if (args.length !== 1 || args[0] !== '--check-marker') return { status: 'invalid-arguments' };
  if (process.env.E2E_PID_FILE?.trim()) return { status: 'custom-path' };
  try {
    return inspectMarker();
  } catch {
    return { status: 'unreadable' };
  }
}

const result = check(process.argv.slice(2));
const codes = { absent: 0, present: 1, malformed: 65, 'invalid-arguments': 64 };
console.log(JSON.stringify({ ...result, processChecked: false, stopAllowed: false, markerRemoved: false }));
process.exitCode = codes[result.status] ?? 75;
