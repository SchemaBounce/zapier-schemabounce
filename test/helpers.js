'use strict';

const zapier = require('zapier-platform-core');
const nock = require('nock');
const App = require('../index');

zapier.tools.env.inject();

const appTester = zapier.createAppTester(App);
const API = 'https://api.example.test';

const authData = {
  apiUrl: API,
  workspaceId: 'ws_test',
  clientId: 'sa_test',
  clientSecret: 'sb_sa_secret_value',
  accessToken: 'tok_test',
};

function a2a(agent = 'agent_one') {
  return nock(API).post(`/api/v1/a2a/ws_test/${agent}`);
}

function task(state, extra = {}) {
  return {
    id: 'tsk_1',
    contextId: 'ctx_1',
    status: { state },
    createdAt: '2026-11-30T14:30:00Z',
    updatedAt: '2026-11-30T14:30:05Z',
    ...extra,
  };
}

const completed = task('TASK_STATE_COMPLETED', {
  artifacts: [
    { name: 'tool:memory_write', parts: [{ text: { text: '{"ok":true}' } }], index: 0 },
    { name: 'response', parts: [{ text: { text: 'Done. 3 deals stalled.' } }], index: 1 },
  ],
  metadata: {
    usage: {
      inputTokens: 100,
      outputTokens: 20,
      modelId: 'claude-haiku-4-5',
      provider: 'anthropic',
      estimatedCostUsd: 0.002,
      reconciledCostUsd: 0.0015,
      reconciliationState: 'reconciled',
    },
  },
});

module.exports = { appTester, nock, App, API, authData, a2a, task, completed };
