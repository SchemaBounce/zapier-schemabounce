'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { appTester, nock, App, API, authData } = require('./helpers');
const { normalizeApiUrl } = require('../lib/config');

test.afterEach(() => nock.cleanAll());

const creds = { apiUrl: API, workspaceId: 'ws_test', clientId: 'sa_test', clientSecret: 'sb_sa_secret_value' };

test('session exchange sends Basic auth with client_credentials and returns the token', async () => {
  const expected = `Basic ${Buffer.from('sa_test:sb_sa_secret_value').toString('base64')}`;
  nock(API, { reqheaders: { authorization: expected } })
    .post('/api/v1/oauth/token', 'grant_type=client_credentials')
    .reply(200, { access_token: 'tok_abc', token_type: 'Bearer', expires_in: 3600 });
  const result = await appTester(App.authentication.sessionConfig.perform, { authData: creds });
  assert.deepEqual(result, { accessToken: 'tok_abc' });
});

test('bad credentials fail with a readable error that never contains the secret', async () => {
  nock(API).post('/api/v1/oauth/token').reply(401, { error: 'invalid_client', error_description: 'bad secret' });
  await assert.rejects(
    appTester(App.authentication.sessionConfig.perform, { authData: creds }),
    (error) => {
      assert.match(error.message, /rejected the service account credentials/);
      assert.match(error.message, /bad secret/);
      assert.ok(!error.message.includes('sb_sa_secret_value'));
      return true;
    }
  );
});

test('a response with no access token is an error', async () => {
  nock(API).post('/api/v1/oauth/token').reply(200, {});
  await assert.rejects(appTester(App.authentication.sessionConfig.perform, { authData: creds }), /no access token/);
});

test('auth test passes once a token exists', async () => {
  const result = await appTester(App.authentication.test, { authData: { ...creds, accessToken: 't' } });
  assert.equal(result.workspaceId, 'ws_test');
});

test('auth test fails without a token', async () => {
  await assert.rejects(appTester(App.authentication.test, { authData: creds }), /access token/);
});

test('apiUrl rules: https required, loopback http allowed, default applied', () => {
  assert.equal(normalizeApiUrl(undefined), 'https://api.schemabounce.com');
  assert.equal(normalizeApiUrl('https://api.example.com/'), 'https://api.example.com');
  assert.equal(normalizeApiUrl('http://localhost:30080'), 'http://localhost:30080');
  assert.throws(() => normalizeApiUrl('http://api.example.com'), /HTTPS/);
  assert.throws(() => normalizeApiUrl('not a url'), /valid URL/);
});

test('plain http to a remote host is refused before any request', async () => {
  await assert.rejects(
    appTester(App.authentication.sessionConfig.perform, { authData: { ...creds, apiUrl: 'http://api.example.com' } }),
    /HTTPS/
  );
});

test('connection label is the workspace id', () => {
  assert.equal(App.authentication.connectionLabel, '{{bundle.inputData.workspaceId}}');
});
