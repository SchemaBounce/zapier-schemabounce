'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { appTester, nock, App, authData, a2a, task, completed } = require('./helpers');

test.afterEach(() => nock.cleanAll());

const run = (inputData, extra = {}) =>
  appTester(App.creates.run_agent.operation.perform, {
    authData,
    inputData: { agentId: 'agent_one', message: 'Summarise the pipeline', waitSeconds: 8, ...inputData },
    ...extra,
  });

test('success: sends the A2A message, polls to completed and maps the output', async () => {
  let sent;
  a2a()
    .reply(200, (uri, body) => {
      sent = body;
      return { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_SUBMITTED') };
    })
    .post('/api/v1/a2a/ws_test/agent_one')
    .reply(200, { jsonrpc: '2.0', id: 1, result: completed });

  const out = await run({ contextId: 'ctx_1' }, { meta: { zap: { id: 'zap_9' } } });

  assert.equal(sent.method, 'message/send');
  assert.deepEqual(sent.params.message.parts, [{ text: { text: 'Summarise the pipeline' } }]);
  assert.equal(sent.params.message.contextId, 'ctx_1');
  assert.deepEqual(sent.params.metadata.externalRef, { source: 'a2a', externalId: 'zapier:zap_9' });
  assert.equal(out.state, 'completed');
  assert.equal(out.replyText, 'Done. 3 deals stalled.');
  assert.equal(out.taskId, 'tsk_1');
  assert.equal(out.contextId, 'ctx_1');
  assert.equal(out.costUsd, 0.0015);
  assert.equal(out.model, 'claude-haiku-4-5');
  assert.equal(out.inputTokens, 100);
  assert.ok(!JSON.stringify(out).includes('tok_test'));
});

test('an already completed first response needs no polling', async () => {
  a2a().reply(200, { jsonrpc: '2.0', id: 1, result: completed });
  const out = await run();
  assert.equal(out.state, 'completed');
});

test('timeout path: still working at the deadline returns state working and the task id', async () => {
  a2a()
    .reply(200, { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_SUBMITTED') })
    .persist(false);
  nock('https://api.example.test')
    .post('/api/v1/a2a/ws_test/agent_one')
    .times(5)
    .reply(200, { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_WORKING') });
  const out = await run({ waitSeconds: 2 });
  assert.equal(out.state, 'working');
  assert.equal(out.taskId, 'tsk_1');
  assert.equal(out.replyText, '');
});

test('waitSeconds 0 returns immediately with the task id', async () => {
  a2a().reply(200, { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_SUBMITTED') });
  const out = await run({ waitSeconds: 0 });
  assert.equal(out.state, 'working');
});

test('agent failure state throws and names the task', async () => {
  a2a()
    .reply(200, { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_SUBMITTED') })
    .post('/api/v1/a2a/ws_test/agent_one')
    .reply(200, {
      jsonrpc: '2.0',
      id: 1,
      result: task('TASK_STATE_FAILED', { status: { state: 'TASK_STATE_FAILED', message: 'model quota exhausted' } }),
    });
  await assert.rejects(run(), (error) => {
    assert.match(error.message, /failed: model quota exhausted/);
    assert.match(error.message, /tsk_1/);
    return true;
  });
});

test('input required returns without waiting forever', async () => {
  a2a().reply(200, { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_INPUT_REQUIRED') });
  const out = await run();
  assert.equal(out.state, 'input_required');
});

test('context busy gives an actionable message', async () => {
  a2a().reply(409, { jsonrpc: '2.0', id: 1, error: { code: -32010, message: 'context busy' } });
  await assert.rejects(run({ contextId: 'ctx_1' }), /still working on the previous message/);
});

test('rate limit becomes a throttled error Zapier retries', async () => {
  a2a().reply(429, { jsonrpc: '2.0', id: 1, error: { code: -32008, message: 'rate limited' } });
  await assert.rejects(run(), (error) => error.name === 'ThrottledError');
});

test('a 401 asks Zapier to refresh the session', async () => {
  a2a().reply(401, { jsonrpc: '2.0', id: 1, error: { code: -32006, message: 'auth required' } });
  await assert.rejects(run(), (error) => error.name === 'RefreshAuthError');
});

test('agent not found and forbidden are readable', async () => {
  a2a().reply(404, { jsonrpc: '2.0', id: 1, error: { code: -32004, message: 'agent not found' } });
  await assert.rejects(run(), /could not find that agent/);
  a2a().reply(403, { jsonrpc: '2.0', id: 1, error: { code: -32007, message: 'scope' } });
  await assert.rejects(run(), /not allowed to use this agent/);
});

test('empty message is rejected before any request', async () => {
  await assert.rejects(run({ message: '   ' }), /Message is required/);
});
