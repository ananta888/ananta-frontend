const defaults = {
  E2E_HUB_URL: 'http://localhost:5500',
  E2E_ALPHA_URL: 'http://localhost:5501',
  E2E_BETA_URL: 'http://localhost:5502',
};
const roles = Object.keys(defaults);

function loopback(value) {
  const match = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):([1-9][0-9]{0,4})$/.exec(value);
  return match && Number(match[2]) <= 65535 ? { host: match[1], port: match[2] } : null;
}

function endpoints(env) {
  const explicit = roles.some(key => env[key] !== undefined);
  const urls = explicit ? Object.fromEntries(roles.map(key => [key, env[key]])) : defaults;
  const services = roles.map(key => loopback(urls[key]));
  if (services.includes(null)) return null;
  if (new Set(services.map(service => service.host)).size !== 1) return null;
  const frontend = loopback(env.E2E_FRONTEND_URL ?? 'http://127.0.0.1:' + (env.E2E_PORT ?? '4200'));
  if (!frontend || (env.E2E_PORT ?? frontend.port) !== frontend.port) return null;
  const ports = new Set(services.map(service => service.port));
  if (ports.size !== roles.length || ports.has(frontend.port)) return null;
  return { profile: explicit ? 'loopback' : 'backend-defaults', urls };
}

function checkConfig(env) {
  const unsupported = [
    'RUN_LIVE_LLM_TESTS', 'RUN_SEMANTIC_MEDIA_LIVE_E2E', 'ANANTA_E2E_FORCE_ISOLATED',
    'ANANTA_E2E_USE_EXISTING', 'E2E_REUSE_SERVER',
  ];
  if (unsupported.some(key => (env[key] ?? '0') !== '0')) return { exit: 75, reason: 'incompatible mode' };
  const timeout = env.E2E_SERVICE_HEALTH_TIMEOUT_MS ?? '45000';
  if (!/^[1-9][0-9]{0,5}$/.test(timeout) || Number(timeout) > 300000) {
    return { exit: 1, reason: 'invalid health timeout' };
  }
  const profile = endpoints(env);
  if (!profile) return { exit: 1, reason: 'invalid or conflicting local endpoints' };
  return { exit: 0, ...profile, healthTimeoutMs: Number(timeout) };
}

const args = process.argv.slice(2);
const result = args.length === 1 && args[0] === '--check-config'
  ? checkConfig(process.env)
  : { exit: args.length ? 64 : 75, reason: 'backend launch unavailable, use --check-config' };
console.log(JSON.stringify({ ...result, configOnly: true, servicesChecked: false, processesStarted: false }));
process.exitCode = result.exit;
