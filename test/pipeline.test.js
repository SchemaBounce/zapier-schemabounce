'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { appTester, nock, App, API, authData } = require('./helpers');

test.afterEach(() => nock.cleanAll());

const WS = '/api/v1/workspaces/ws_test';
const bearer = { reqheaders: { authorization: 'Bearer tok_test' } };

test('the app leads with data movement (dec-370)', () => {
  assert.equal(Object.keys(App.triggers)[0], 'database_change');
  assert.deepEqual(Object.keys(App.creates), ['send_records', 'set_route_status', 'run_agent']);
  assert.match(App.triggers.database_change.display.label, /database change/i);
});

test('authentication is one credential: no separate ingest key field', () => {
  assert.deepEqual(App.authentication.fields.map((f) => f.key), ['apiUrl', 'workspaceId', 'clientId', 'clientSecret']);
});

test('environment and route dropdowns read from the API', async () => {
  nock(API, bearer).get(`${WS}/environments`).reply(200, [{ id: 'env_1', name: 'prod' }, { id: 'env_2' }, { name: 'no id' }]);
  const envs = await appTester(App.triggers.environment_list.operation.perform, { authData });
  assert.deepEqual(envs, [{ id: 'env_1', name: 'prod' }, { id: 'env_2', name: 'env_2' }]);

  nock(API, bearer)
    .get(`${WS}/environments/env_1/v2/routes`)
    .reply(200, { routes: [{ id: 'r1', name: 'orders', source_type: 'cdc', status: 'active' }], total: 1 });
  const routes = await appTester(App.triggers.route_list.operation.perform, { authData, inputData: { environmentId: 'env_1' } });
  assert.deepEqual(routes, [{ id: 'r1', name: 'orders (cdc, active)' }]);
});

test('the Send records route list holds webhook routes across environments', async () => {
  nock(API, bearer).get(`${WS}/environments`).reply(200, [{ id: 'env_1', name: 'dev' }]);
  nock(API, bearer)
    .get(`${WS}/environments/env_1/v2/routes`)
    .reply(200, {
      routes: [
        { id: 'r1', name: 'orders', source_type: 'cdc', status: 'active' },
        { id: 'r2', name: 'inbound', source_type: 'webhook', status: 'active' },
      ],
    });
  const out = await appTester(App.triggers.webhook_route_list.operation.perform, { authData });
  assert.deepEqual(out, [{ id: 'r2', name: 'inbound (dev)' }]);
});

test('a 403 on a dropdown names the missing permission', async () => {
  nock(API).get(`${WS}/environments`).reply(403, { error: 'insufficient_scope', required_permission: 'environments:view' });
  await assert.rejects(appTester(App.triggers.environment_list.operation.perform, { authData }), /environments:view/);
});

const sub = {
  authData,
  inputData: { environmentId: 'env_1', routeId: 'r1' },
  targetUrl: 'https://hooks.zapier.com/hooks/standard/1/abc/',
  meta: { zap: { id: '987' } },
};

test('subscribing creates a webhook destination, then binds it to the route', async () => {
  let sinkBody;
  let bindBody;
  nock(API, bearer)
    .post(`${WS}/environments/env_1/sinks`, (b) => ((sinkBody = b), true))
    .reply(201, { id: 'sink-1', status: 'active' });
  nock(API, bearer)
    .post(`${WS}/environments/env_1/v2/routes/r1/sinks`, (b) => ((bindBody = b), true))
    .reply(201, { id: 'bind_1', sink_id: 'sink-1' });
  const out = await appTester(App.triggers.database_change.operation.performSubscribe, sub);
  assert.deepEqual(out, { sinkId: 'sink-1', bindingId: 'bind_1', environmentId: 'env_1', routeId: 'r1' });
  assert.equal(sinkBody.sink_type, 'webhook');
  assert.match(sinkBody.name, /^zapier-987-/);
  assert.deepEqual(sinkBody.config, {
    url: 'https://hooks.zapier.com/hooks/standard/1/abc/',
    method: 'POST',
    auth_type: 'none',
    batch_events: false,
    verify_tls: true,
    include_payload: true,
  });
  assert.equal(sinkBody.batch_size, 1);
  assert.equal(sinkBody.flush_interval, '1s');
  assert.deepEqual(bindBody, { sink_id: 'sink-1' });
});

test('a failed bind removes the destination it just created', async () => {
  nock(API).post(`${WS}/environments/env_1/sinks`).reply(201, { id: 'sink-1' });
  nock(API).post(`${WS}/environments/env_1/v2/routes/r1/sinks`).reply(404, { error: 'route not found' });
  const del = nock(API).delete(`${WS}/environments/env_1/sinks/sink-1`).reply(204);
  await assert.rejects(appTester(App.triggers.database_change.operation.performSubscribe, sub), /route not found/);
  assert.ok(del.isDone());
});

const unsub = {
  authData,
  subscribeData: { sinkId: 'sink-1', bindingId: 'bind_1', environmentId: 'env_1', routeId: 'r1' },
};

test('unsubscribing removes the binding, then the destination', async () => {
  const a = nock(API, bearer).delete(`${WS}/environments/env_1/v2/routes/r1/sinks/bind_1`).reply(204);
  const b = nock(API, bearer).delete(`${WS}/environments/env_1/sinks/sink-1`).reply(204);
  await appTester(App.triggers.database_change.operation.performUnsubscribe, unsub);
  assert.ok(a.isDone() && b.isDone());
});

test('unsubscribing disables the binding when a service account may not delete it', async () => {
  nock(API).delete(`${WS}/environments/env_1/v2/routes/r1/sinks/bind_1`).reply(403, { error: 'insufficient_scope', required_permission: 'pipeline:delete' });
  let putBody;
  nock(API).put(`${WS}/environments/env_1/v2/routes/r1/sinks/bind_1`, (b) => ((putBody = b), true)).reply(200, { id: 'bind_1', enabled: false });
  const del = nock(API).delete(`${WS}/environments/env_1/sinks/sink-1`).reply(204);
  await appTester(App.triggers.database_change.operation.performUnsubscribe, unsub);
  assert.deepEqual(putBody, { enabled: false });
  assert.ok(del.isDone());
});

test('unsubscribing treats 404 as already gone', async () => {
  nock(API).delete(`${WS}/environments/env_1/v2/routes/r1/sinks/bind_1`).reply(404, {});
  nock(API).delete(`${WS}/environments/env_1/sinks/sink-1`).reply(404, {});
  await appTester(App.triggers.database_change.operation.performUnsubscribe, unsub);
});

test('a delivery becomes one Zap run per event, and the change filter applies', async () => {
  const ev = { id: 'e1', event_type: 'insert', operation: 'INSERT', table: 'orders', payload: { id: 7 } };
  const one = await appTester(App.triggers.database_change.operation.perform, { authData, inputData: { environmentId: 'env_1', routeId: 'r1' }, cleanedRequest: ev });
  assert.deepEqual(one, [ev]);

  const batch = await appTester(App.triggers.database_change.operation.perform, {
    authData,
    inputData: { environmentId: 'env_1', routeId: 'r1' },
    cleanedRequest: [ev, { id: 'e2', event_type: 'delete' }],
  });
  assert.equal(batch.length, 2);

  const filtered = await appTester(App.triggers.database_change.operation.perform, {
    authData,
    inputData: { environmentId: 'env_1', routeId: 'r1', changes: ['insert'] },
    cleanedRequest: [ev, { id: 'e2', event_type: 'delete' }],
  });
  assert.deepEqual(filtered.map((e) => e.id), ['e1']);
});

test('the trigger has a sample shaped like a delivery', () => {
  const sample = App.triggers.database_change.operation.sample;
  for (const key of ['id', 'event_type', 'payload', 'route_id', 'produced_at']) assert.ok(key in sample, key);
});

test('Send records posts one batch with the service account bearer token and no ingest key', async () => {
  let body;
  nock(API, { ...bearer, badheaders: ['x-api-key'] })
    .post('/ingest/webhook/r2/batch', (b) => ((body = b), true))
    .reply(202, { status: 'accepted', count: 2, event_ids: ['a', 'b'] });
  const out = await appTester(App.creates.send_records.operation.perform, {
    authData,
    inputData: { routeId: 'r2', recordsJson: '[{"id":1},{"id":2}]' },
  });
  assert.deepEqual(body, [{ id: 1 }, { id: 2 }]);
  assert.deepEqual(out, { routeId: 'r2', accepted: 2, eventIds: ['a', 'b'], firstEventId: 'a' });
});

test('Send records takes a single record from the key and value fields', async () => {
  let body;
  nock(API).post('/ingest/webhook/r2/batch', (b) => ((body = b), true)).reply(202, { count: 1, event_ids: ['a'] });
  await appTester(App.creates.send_records.operation.perform, {
    authData,
    inputData: { routeId: 'r2', record: { order_id: '5', total: '9.5' } },
  });
  assert.deepEqual(body, [{ order_id: '5', total: '9.5' }]);
});

test('Send records splits more than 1000 records into batches', async () => {
  const sizes = [];
  const records = JSON.stringify(Array.from({ length: 2300 }, (_, i) => ({ i })));
  nock(API)
    .post('/ingest/webhook/r2/batch', (b) => (sizes.push(b.length), true))
    .times(3)
    .reply(202, (uri, b) => ({ count: b.length, event_ids: [`e${b.length}`] }));
  const out = await appTester(App.creates.send_records.operation.perform, {
    authData,
    inputData: { routeId: 'r2', recordsJson: records },
  });
  assert.deepEqual(sizes, [1000, 1000, 300]);
  assert.equal(out.accepted, 2300);
});

test('Send records validates its input', async () => {
  const perform = App.creates.send_records.operation.perform;
  await assert.rejects(appTester(perform, { authData, inputData: { routeId: 'r2' } }), /at least one record/i);
  await assert.rejects(appTester(perform, { authData, inputData: { routeId: 'r2', recordsJson: '{bad' } }), /valid JSON/);
  await assert.rejects(appTester(perform, { authData, inputData: { routeId: 'r2', recordsJson: '"text"' } }), /object or an array/);
});

test('a 403 from ingest names the missing scope and role, and does not ask for a refresh', async () => {
  const perform = App.creates.send_records.operation.perform;
  nock(API, bearer).post('/ingest/webhook/r2/batch').reply(403, { error: 'forbidden' });
  const error = await appTester(perform, { authData, inputData: { routeId: 'r2', recordsJson: '[{"a":1}]' } }).catch((e) => e);
  assert.notEqual(error.name, 'RefreshAuthError');
  assert.match(error.message, /pipeline:write/);
  assert.match(error.message, /role/i);
  assert.match(error.message, /workspace/i);
  assert.ok(!error.message.includes('tok_test'));
});

test('a 401 from ingest asks Zapier to refresh the session once', async () => {
  const perform = App.creates.send_records.operation.perform;
  nock(API).post('/ingest/webhook/r2/batch').reply(401, { error: 'unauthorized' });
  await assert.rejects(
    appTester(perform, { authData, inputData: { routeId: 'r2', recordsJson: '[{"a":1}]' } }),
    (error) => error.name === 'RefreshAuthError'
  );
});

test('Pause or resume a route posts to the v2 route', async () => {
  for (const [action, status] of [['pause', 'paused'], ['resume', 'active']]) {
    nock(API, bearer).post(`${WS}/environments/env_1/v2/routes/r1/${action}`).reply(200, { status, route_id: 'r1' });
    const out = await appTester(App.creates.set_route_status.operation.perform, {
      authData,
      inputData: { environmentId: 'env_1', routeId: 'r1', action },
    });
    assert.deepEqual(out, { routeId: 'r1', environmentId: 'env_1', status });
  }
});

test('Pause or resume rejects an unknown action', async () => {
  await assert.rejects(
    appTester(App.creates.set_route_status.operation.perform, { authData, inputData: { environmentId: 'env_1', routeId: 'r1', action: 'drop' } }),
    /pause or resume/i
  );
});
