const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');
const ts = require('typescript');

const jwt = claims => `eyJhbGciOiJIUzUxMiJ9.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;
function setup(token) {
  let currentToken = token, time = 200000, id = 0, listener, interval, removed = false;
  const timers = new Map(), expired = [];
  const appState = { currentState: 'active', addEventListener: (event, callback) => {
    listener = callback;
    return { remove: () => { removed = true; } };
  } };
  const context = {
    exports: {}, console, Date: { now: () => time },
    setTimeout: (fn, delay) => { timers.set(++id, { fn, delay }); return id; },
    clearTimeout: key => timers.delete(key),
    setInterval: fn => { interval = fn; return 1; }, clearInterval: () => { interval = null; },
    require(name) {
      if (name.includes('async-storage')) return { default: { getItem: async () => currentToken } };
      if (name === 'react-native') return { AppState: appState };
      if (name.includes('SessionManager')) return {
        normalizeSessionToken: value => String(value || '').replace(/^Bearer\s+/i, '').trim(),
        expireSession: async value => { expired.push(value); currentToken = null; },
      };
      throw Error(name);
    },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/utils/TokenExpiry.js', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, context);
  return {
    ...context.exports, timers, expired, appState,
    setTime: value => { time = value; }, setToken: value => { currentToken = value; },
    tick: () => interval?.(), resume: () => { appState.currentState = 'active'; listener('active'); },
    get removed() { return removed; },
  };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  const parser = setup(null);
  assert.equal(parser.getTokenExpiryMs(jwt({ name: 'தமிழ்', exp: 1796217464 })), 1796217464000);
  assert.equal(parser.getTokenExpiryMs(`Bearer ${jwt({ exp: 300 })}`), 300000);
  for (const value of [null, '', 'invalid', jwt({}), jwt({ exp: '300' }), jwt({ exp: -1 })]) {
    assert.equal(parser.getTokenExpiryMs(value), null);
  }
  const expired = setup(jwt({ exp: 100 }));
  const stopExpired = expired.startTokenExpiryMonitor();
  await flush();
  assert.equal(expired.expired.length, 1);
  stopExpired();

  const future = setup(jwt({ exp: 320 }));
  const stop = future.startTokenExpiryMonitor();
  await flush();
  assert.equal([...future.timers.values()][0].delay, 120000);
  future.setTime(320000);
  await [...future.timers.values()][0].fn();
  assert.equal(future.expired.length, 1);
  stop();
  assert.equal(future.timers.size, 0);
  assert(future.removed);

  const background = setup(jwt({ exp: 100 }));
  background.appState.currentState = 'background';
  const stopBackground = background.startTokenExpiryMonitor();
  await flush();
  assert.equal(background.expired.length, 0);
  background.resume();
  await flush();
  assert.equal(background.expired.length, 1);
  stopBackground();

  const login = setup(null);
  const stopLogin = login.startTokenExpiryMonitor();
  await flush();
  login.setToken(jwt({ exp: 100 }));
  await login.tick();
  assert.equal(login.expired.length, 1);
  stopLogin();
  console.log('Passed: JWT/Unicode parsing, expired startup, scheduled expiry, background resume, new login detection and cleanup.');
})().catch(error => { console.error(error); process.exitCode = 1; });
