const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');
const ts = require('typescript');

function setup() {
  const storage = new Map([
    ['authToken', 'old-token'], ['userData', '{"token":"old-token"}'],
    ['isMpinCreated', 'true'], ['userId', '1'], ['digigoldMemberForm', '{}'],
    ['hasSeenOnboarding', 'true'], ['pendingPayments_v1', '[{"order":"paid"}]'],
    ['processedTxn_v1:order1', 'true'],
  ]);
  let removals = 0;
  const asyncStorage = {
    getItem: async key => storage.get(key) ?? null,
    setItem: async (key, value) => storage.set(key, value),
    multiRemove: async keys => { removals++; keys.forEach(key => storage.delete(key)); },
  };
  const cache = {};
  const api = {
    API_BASE_URL: 'https://backend.test/api/v1',
    API_BASE_URL_OLD: 'https://backend.test/v1/api',
    API_BASE_URL_2: 'https://backend.test/api/v1/mpin',
  };
  function load(file) {
    if (cache[file]) return cache[file];
    const context = { exports: {}, console, URL, global: { fetch: async () => {} }, require(name) {
      if (name.includes('async-storage')) return { default: asyncStorage };
      if (name === 'expo/fetch') return { fetch: async () => {} };
      if (name.includes('Config/API')) return api;
      if (name.includes('AsynchStorageHelper')) return load('src/utils/AsynchStorageHelper.js');
      if (name.includes('SessionManager')) return load('src/utils/SessionManager.js');
      throw Error(`Unexpected dependency: ${name}`);
    } };
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    vm.runInNewContext(code, context, { filename: file });
    cache[file] = context.exports;
    return context.exports;
  }
  return {
    storage, api, session: load('src/utils/SessionManager.js'),
    fetch: load('src/utils/ApiFetch.js'), get removals() { return removals; },
  };
}

(async () => {
  const test = setup();
  let redirects = 0;
  test.session.registerSessionRedirect(() => { redirects++; return true; });
  const fetch = test.fetch.createSessionFetch(async () => ({ status: 401 }));
  const requests = await Promise.allSettled([
    fetch(`${test.api.API_BASE_URL}/user/profile`),
    fetch(`${test.api.API_BASE_URL_OLD}/account/phone_details`),
    fetch(`${test.api.API_BASE_URL_2}/verify`, { headers: { Authorization: 'Bearer old-token' } }),
  ]);
  assert(requests.every(result => result.status === 'rejected' && result.reason.code === 'SESSION_EXPIRED'));
  assert.equal(redirects, 1);
  assert.equal(test.removals, 1);
  for (const key of ['authToken', 'userData', 'userId', 'isMpinCreated', 'digigoldMemberForm']) assert(!test.storage.has(key));
  for (const key of ['hasSeenOnboarding', 'pendingPayments_v1', 'processedTxn_v1:order1']) assert(test.storage.has(key));

  for (const [url, status] of [
    ['https://backend.test/api/v1/user/profile', 403],
    ['https://backend.test/api/v1/user/login', 401],
    ['https://backend.test/api/v1/user/verify-otp', 401],
    ['https://backend.test/api/v1/google-login', 401],
    ['https://other.test/api/v1/user/profile', 401],
    ['https://backend.test/api/v10/user/profile', 401],
    ['https://backend.test/api/v1/user/profile', 500],
  ]) {
    const other = setup();
    const response = { status };
    assert.equal(await other.fetch.createSessionFetch(async () => response)(url), response);
    assert.equal(other.storage.get('authToken'), 'old-token');
    assert.equal(other.removals, 0);
  }

  const late = setup();
  let release;
  const oldRequest = late.fetch.createSessionFetch(() => new Promise(resolve => { release = resolve; }))(
    `${late.api.API_BASE_URL}/user/profile`, { headers: { authorization: 'Bearer old-token' } },
  );
  await new Promise(resolve => setImmediate(resolve));
  late.storage.set('authToken', 'new-token');
  release({ status: 401 });
  await assert.rejects(oldRequest, error => error.code === 'SESSION_EXPIRED');
  assert.equal(late.storage.get('authToken'), 'new-token');
  assert.equal(late.removals, 0);

  const startup = setup();
  await startup.session.expireSession('old-token');
  let ready = false, resetCount = 0;
  startup.session.registerSessionRedirect(() => { if (!ready) return false; resetCount++; return true; });
  assert.equal(resetCount, 0);
  ready = true;
  startup.session.flushSessionRedirect();
  startup.session.flushSessionRedirect();
  assert.equal(resetCount, 1);

  const success = setup();
  const response = { status: 200, text: () => { throw Error('Response body must not be consumed'); } };
  assert.equal(await success.fetch.createSessionFetch(async () => response)(`${success.api.API_BASE_URL}/user/profile`), response);

  // A non-expiry permission error must not unlock the MPIN screen.
  const mpinContext = { exports: {}, console, require(name) {
    if (name.includes('ApiFetch')) return { apiFetch: async () => ({ ok: false, status: 403, text: async () => 'Forbidden' }) };
    if (name.includes('AsynchStorageHelper')) return { getAuthToken: async () => 'token' };
    if (name.includes('Config/API')) return { API_BASE_URL_2: 'https://backend.test/api/v1/mpin' };
    throw Error(name);
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/MpinService.js', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, mpinContext);
  await assert.rejects(mpinContext.exports.verifyMpinApi('1234'), /Forbidden/);
  console.log('Passed: 401 logout, concurrent requests, session cleanup, payment preservation, 403/public/external exclusions, old-token race, delayed navigation and unchanged successful responses.');
})().catch(error => { console.error(error); process.exitCode = 1; });
