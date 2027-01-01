const fs = require('node:fs');
const path = require('node:path');

const runtime = path.resolve(__dirname, '..', '.e2e-runtime');
const pidFile = path.join(runtime, 'frontend.pid');
const maxBytes = 1024;

function markerFormat(bytes) {
  const match = /^[ \t\r\n]*\{[ \t\r\n]*"pid"[ \t\r\n]*:[ \t\r\n]*([1-9][0-9]{0,9})[ \t\r\n]*\}[ \t\r\n]*$/.exec(bytes.toString('utf8'));
  return match && Number(match[1]) <= 2147483647 ? 'present' : 'malformed';
}

function inspectMarker() {
  const dir = fs.lstatSync(runtime, { throwIfNoEntry: false });
  if (!dir) return 'absent';
  if (!dir.isDirectory()) return 'unsafe';
  const file = fs.lstatSync(pidFile, { throwIfNoEntry: false });
  if (!file) return 'absent';
  if (!file.isFile() || file.nlink !== 1 || file.size > maxBytes) return 'unsafe';

  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  if (O_NOFOLLOW === undefined || O_NONBLOCK === undefined) return 'unsupported';
  const fd = fs.openSync(pidFile, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== file.dev || opened.ino !== file.ino) return 'unsafe';
    const bytes = Buffer.alloc(maxBytes + 1);
    const used = fs.readSync(fd, bytes, 0, bytes.length, null);
    const after = fs.fstatSync(fd);
    if (used !== file.size || after.size !== file.size || after.ctimeMs !== file.ctimeMs) return 'changed';
    return markerFormat(bytes.subarray(0, used));
  } finally {
    fs.closeSync(fd);
  }
}

function check(args) {
  if (!args.length) return 'stop-disabled';
  if (args.length !== 1 || args[0] !== '--check-marker') return 'invalid-arguments';
  if (process.env.E2E_PID_FILE?.trim()) return 'custom-path';
  try {
    return inspectMarker();
  } catch {
    return 'unreadable';
  }
}

const status = check(process.argv.slice(2));
const codes = { absent: 0, present: 1, malformed: 65, 'invalid-arguments': 64 };
console.log(JSON.stringify({ status, processChecked: false, stopAllowed: false, markerRemoved: false }));
process.exitCode = codes[status] ?? 75;
