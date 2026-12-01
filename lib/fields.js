'use strict';

// agentField is a dynamic dropdown fed by the hidden agent_list trigger.
const agentField = {
  key: 'agentId',
  label: 'Agent',
  required: true,
  dynamic: 'agent_list.id.name',
  helpText:
    'The SchemaBounce agent to use. If the list is empty, the service account is limited to specific agents and cannot list them: map the agent ID by hand in the Custom tab.',
};

const taskOutputFields = [
  { key: 'taskId', label: 'Task ID' },
  { key: 'contextId', label: 'Conversation ID' },
  { key: 'state', label: 'State' },
  { key: 'a2aState', label: 'Raw task state' },
  { key: 'replyText', label: 'Reply' },
  { key: 'errorMessage', label: 'Error message' },
  { key: 'inputTokens', label: 'Input tokens', type: 'integer' },
  { key: 'outputTokens', label: 'Output tokens', type: 'integer' },
  { key: 'costUsd', label: 'Cost (USD)', type: 'number' },
  { key: 'model', label: 'Model' },
  { key: 'provider', label: 'Provider' },
  { key: 'createdAt', label: 'Created at', type: 'datetime' },
  { key: 'updatedAt', label: 'Updated at', type: 'datetime' },
];

const sampleTask = {
  id: 'tsk_a1b2c3d4e5f6',
  taskId: 'tsk_a1b2c3d4e5f6',
  contextId: 'ctx_x7y8z9',
  state: 'completed',
  a2aState: 'TASK_STATE_COMPLETED',
  replyText: 'Q1 pipeline: 142 open deals worth $2.3M. Nine are stalled for more than 14 days.',
  errorMessage: '',
  inputTokens: 1840,
  outputTokens: 212,
  costUsd: 0.0041,
  model: 'claude-haiku-4-5',
  provider: 'anthropic',
  createdAt: '2026-11-30T14:30:00.000Z',
  updatedAt: '2026-11-30T14:30:15.000Z',
};

module.exports = { agentField, taskOutputFields, sampleTask };
