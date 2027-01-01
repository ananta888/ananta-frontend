const defaults = {
  E2E_FRONTEND_URL: 'http://localhost:4200',
  E2E_HUB_URL: 'http://localhost:5000',
  E2E_ALPHA_URL: 'http://localhost:5001',
  E2E_BETA_URL: 'http://localhost:5002',
};
const compose = {
  E2E_FRONTEND_URL: 'http://angular-frontend:4200',
  E2E_HUB_URL: 'http://ai-agent-hub:5000',
  E2E_ALPHA_URL: 'http://ai-agent-alpha:5000',
  E2E_BETA_URL: 'http://ai-agent-beta:5000',
};
const roles = Object.keys(defaults);

function endpoints(env) {
  const keys = roles.filter(key => env[key] !== undefined);
  if (!keys.length) return { profile: 'wrapper-defaults', urls: defaults };
  if (keys.length !== roles.length) return null;
  if (roles.every(key => env[key] === compose[key])) return { profile: 'compose', urls: compose };

  const ports = new Set();
  let host;
  for (const key of roles) {
    const match = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):([1-9][0-9]{0,4})$/.exec(env[key]);
    if (!match || Number(match[2]) > 65535 || ports.has(match[2])) return null;
    if (host && host !== match[1]) return null;
    host = match[1];
    ports.add(match[2]);
  }
  return { profile: 'loopback', urls: Object.fromEntries(roles.map(key => [key, env[key]])) };
}

function checkConfig(env) {
  const disabled = ['RUN_LIVE_LLM_TESTS', 'RUN_SEMANTIC_MEDIA_LIVE_E2E', 'ANANTA_E2E_FORCE_ISOLATED'];
  const reuse = ['ANANTA_E2E_USE_EXISTING', 'E2E_REUSE_SERVER'];
  if (disabled.some(key => (env[key] ?? '0') !== '0') || reuse.some(key => (env[key] ?? '1') !== '1')) {
    return { exit: 75, reason: 'incompatible mode' };
  }
  const reporter = env.E2E_REPORTER_MODE ?? 'compact';
  if (!['compact', 'list'].includes(reporter)) return { exit: 1, reason: 'invalid reporter' };
  const profile = endpoints(env);
  if (!profile) return { exit: 1, reason: 'invalid or incomplete endpoint mapping' };
  const port = profile.urls.E2E_FRONTEND_URL.split(':').at(-1);
  if ((env.E2E_PORT ?? port) !== port) return { exit: 1, reason: 'conflicting frontend port' };
  return { exit: 0, ...profile, reporter };
}

const args = process.argv.slice(2);
const result = args.length === 1 && args[0] === '--check-config'
  ? checkConfig(process.env)
  : { exit: args.length ? 64 : 75, reason: 'runner unavailable, use --check-config' };
console.log(JSON.stringify({ ...result, configOnly: true, servicesChecked: false, testsStarted: false }));
process.exitCode = result.exit;
