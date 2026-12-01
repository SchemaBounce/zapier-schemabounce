'use strict';

const { rpc, toZapierError } = require('../lib/client');
const { agentField, taskOutputFields, sampleTask } = require('../lib/fields');
const {
  DEFAULT_WAIT_SECONDS,
  MAX_WAIT_SECONDS,
  TERMINAL,
  taskOutput,
  waitForTask,
} = require('../lib/task');

// Zapier gives an action about 30 seconds. This action waits up to "Wait for
// reply" seconds (default 20, at most 24) for a finished reply. A run that is
// still going comes back with state "working" and its task ID. The agent keeps
// running, and Find Task or the Task Completed trigger picks the reply up later.
const perform = async (z, bundle) => {
  const startedAt = Date.now();
  const input = bundle.inputData;
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (!message) throw new z.errors.Error('Message is required.', 'InvalidInput');

  const requested = Number(input.waitSeconds);
  const waitSeconds = Number.isFinite(requested) && requested >= 0 ? Math.min(requested, MAX_WAIT_SECONDS) : DEFAULT_WAIT_SECONDS;
  const deadline = startedAt + waitSeconds * 1000;

  const zap = bundle.meta && bundle.meta.zap;
  const externalRef = { source: 'a2a', externalId: zap && zap.id ? `zapier:${zap.id}` : 'zapier' };
  const contextId = typeof input.contextId === 'string' ? input.contextId.trim() : '';

  let task;
  try {
    task = await rpc(z, bundle, input.agentId, 'message/send', {
      message: {
        role: 'user',
        parts: [{ text: { text: message } }],
        ...(contextId ? { contextId } : {}),
      },
      metadata: { externalRef },
    });
  } catch (error) {
    throw toZapierError(z, error);
  }

  task = await waitForTask(z, bundle, input.agentId, task, deadline);
  const out = taskOutput(task);

  if (TERMINAL.has(task.status.state) && task.status.state !== 'TASK_STATE_COMPLETED') {
    throw new z.errors.Error(
      `The agent run ${out.state}${out.errorMessage ? `: ${out.errorMessage}` : '.'} (task ${task.id})`,
      'AgentRunFailed',
      422
    );
  }
  return out;
};

module.exports = {
  key: 'run_agent',
  noun: 'Agent run',
  display: {
    label: 'Run Agent',
    description:
      'Sends a message to a hosted agent and returns its reply, or the task ID if the agent is still working.',
  },
  operation: {
    inputFields: [
      agentField,
      {
        key: 'message',
        label: 'Message',
        type: 'text',
        required: true,
        helpText: 'What the agent should do or answer. Map data from earlier steps here.',
      },
      {
        key: 'contextId',
        label: 'Conversation ID',
        type: 'string',
        required: false,
        helpText:
          'Optional. Reuse the Conversation ID from an earlier Run Agent step to continue that conversation with the same memory. Leave empty to start a new one. A conversation handles one message at a time.',
      },
      {
        key: 'waitSeconds',
        label: 'Wait for reply (seconds)',
        type: 'integer',
        required: false,
        default: String(DEFAULT_WAIT_SECONDS),
        helpText: `How long this step waits for the agent to finish, up to ${MAX_WAIT_SECONDS}. Zapier stops an action at about 30 seconds. If the agent is not done, the step succeeds with State \`working\` and a Task ID, and the agent keeps running. Use Find Task or the Task Completed trigger to get the reply later.`,
      },
    ],
    perform,
    sample: sampleTask,
    outputFields: taskOutputFields,
  },
};
