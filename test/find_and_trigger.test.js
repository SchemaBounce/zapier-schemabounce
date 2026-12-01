'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { appTester, nock, App, API, authData, a2a, task, completed } = require('./helpers');

test.afterEach(() => nock.cleanAll());

test('Find Task returns the current state and reply', async () => {
  let sent;
  a2a().reply(200, (uri, body) => {
    sent = body;
    return { jsonrpc: '2.0', id: 1, result: completed };
  });
  const out = await appTester(App.searches.find_task.operation.perform, {
    authData,
    inputData: { agentId: 'agent_one', taskId: 'tsk_1' },
  });
  assert.deepEqual(sent.params, { taskId: 'tsk_1' });
  assert.equal(sent.method, 'tasks/get');
  assert.equal(out.length, 1);
  assert.equal(out[0].replyText, 'Done. 3 deals stalled.');
});

test('Find Task returns an empty list when the task does not exist', async () => {
  a2a().reply(404, { jsonrpc: '2.0', id: 1, error: { code: -32001, message: 'task not found' } });
  const out = await appTester(App.searches.find_task.operation.perform, {
    authData,
    inputData: { agentId: 'agent_one', taskId: 'nope' },
  });
  assert.deepEqual(out, []);
});

test('Find Task still surfaces a working task', async () => {
  a2a().reply(200, { jsonrpc: '2.0', id: 1, result: task('TASK_STATE_WORKING') });
  const out = await appTester(App.searches.find_task.operation.perform, {
    authData,
    inputData: { agentId: 'agent_one', taskId: 'tsk_1' },
  });
  assert.equal(out[0].state, 'working');
});

test('Task Completed asks for completed tasks, 100 at a time, and keys results by id', async () => {
  let sent;
  a2a().reply(200, (uri, body) => {
    sent = body;
    return { jsonrpc: '2.0', id: 1, result: { tasks: [completed, { ...completed, id: 'tsk_0' }] } };
  });
  const out = await appTester(App.triggers.task_completed.operation.perform, {
    authData,
    inputData: { agentId: 'agent_one' },
  });
  assert.deepEqual(sent.params, { state: 'TASK_STATE_COMPLETED', limit: 100 });
  assert.deepEqual(out.map((t) => t.id), ['tsk_1', 'tsk_0']);
});

test('agent list maps agents and tolerates a scoped account', async () => {
  nock(API)
    .get('/api/v1/workspaces/ws_test/agent-data-layer/data/agents')
    .query({ view: 'slim' })
    .reply(200, { success: true, data: { agents: [{ agentId: 'a1', name: 'Analyst' }, { agentId: 'a2' }] } });
  const out = await appTester(App.triggers.agent_list.operation.perform, { authData });
  assert.deepEqual(out, [
    { id: 'a1', name: 'Analyst' },
    { id: 'a2', name: 'a2' },
  ]);

  nock(API).get('/api/v1/workspaces/ws_test/agent-data-layer/data/agents').query(true).reply(403, {});
  assert.deepEqual(await appTester(App.triggers.agent_list.operation.perform, { authData }), []);
});

test('every operation carries sample data, output fields and no em dashes in copy', () => {
  const ops = [App.creates.run_agent, App.searches.find_task, App.triggers.task_completed];
  for (const op of ops) {
    assert.ok(op.operation.sample && op.operation.sample.id);
    assert.ok(op.operation.outputFields.length > 5);
    const text = JSON.stringify(op);
    assert.ok(!text.includes('—'), `${op.key} has an em dash`);
    assert.ok(!/seamless|unlock|supercharge|empower|leverage|elevate|streamline|CLAW Sink|OpenCLAW/i.test(text));
  }
  assert.ok(!JSON.stringify(App.authentication).includes('—'));
});
