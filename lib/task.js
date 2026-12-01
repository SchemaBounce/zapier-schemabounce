'use strict';

const { A2A, A2AError, rpc, toZapierError } = require('./client');

const TERMINAL = new Set([
  'TASK_STATE_COMPLETED',
  'TASK_STATE_FAILED',
  'TASK_STATE_CANCELED',
  'TASK_STATE_REJECTED',
]);

// Waiting on a person: the task will not finish by itself, so a step must not
// wait for it.
const NEEDS_PERSON = new Set(['TASK_STATE_INPUT_REQUIRED', 'TASK_STATE_AUTH_REQUIRED']);

const FRIENDLY_STATE = {
  TASK_STATE_SUBMITTED: 'working',
  TASK_STATE_WORKING: 'working',
  TASK_STATE_INPUT_REQUIRED: 'input_required',
  TASK_STATE_AUTH_REQUIRED: 'auth_required',
  TASK_STATE_COMPLETED: 'completed',
  TASK_STATE_FAILED: 'failed',
  TASK_STATE_CANCELED: 'canceled',
  TASK_STATE_REJECTED: 'rejected',
};

// Zapier allows an action about 30 seconds. The wait is capped below that so
// the step returns its own result instead of timing out.
const DEFAULT_WAIT_SECONDS = 20;
const MAX_WAIT_SECONDS = 24;
const POLL_INTERVAL_MS = 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// replyText joins the agent's reply. Tool results arrive as "tool:<name>"
// artifacts and are not part of the reply.
function replyText(task) {
  const parts = [];
  for (const artifact of task.artifacts || []) {
    if (artifact.name && artifact.name.startsWith('tool:')) continue;
    if (artifact.name && artifact.name !== 'response') continue;
    for (const part of artifact.parts || []) {
      if (part.text && typeof part.text.text === 'string') parts.push(part.text.text);
    }
  }
  return parts.join('\n\n').trim();
}

// taskOutput flattens an A2A task into the fields a Zap maps. Cost is the
// reconciled figure when the platform has one, otherwise the estimate.
function taskOutput(task) {
  const usage = (task.metadata && task.metadata.usage) || undefined;
  const state = (task.status && task.status.state) || '';
  const out = {
    id: task.id,
    taskId: task.id,
    contextId: task.contextId,
    state: FRIENDLY_STATE[state] || 'working',
    a2aState: state,
    replyText: replyText(task),
    errorMessage: state === 'TASK_STATE_COMPLETED' ? '' : (task.status && task.status.message) || '',
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
  if (usage) {
    out.inputTokens = usage.inputTokens;
    out.outputTokens = usage.outputTokens;
    out.costUsd = usage.reconciliationState === 'reconciled' ? usage.reconciledCostUsd : usage.estimatedCostUsd;
    if (usage.modelId) out.model = usage.modelId;
    if (usage.provider) out.provider = usage.provider;
  }
  return out;
}

// getTask throws the raw A2AError so a search can tell "not found" apart.
function getTask(z, bundle, agentId, taskId, timeoutMs) {
  return rpc(z, bundle, agentId, 'tasks/get', { taskId }, timeoutMs);
}

// waitForTask polls tasks/get once a second until the task is terminal, needs a
// person, or the deadline passes. It returns the last task it read.
async function waitForTask(z, bundle, agentId, task, deadline) {
  let current = task;
  while (!TERMINAL.has(current.status.state) && !NEEDS_PERSON.has(current.status.state)) {
    const left = deadline - Date.now();
    if (left <= POLL_INTERVAL_MS) break;
    await sleep(POLL_INTERVAL_MS);
    try {
      current = await getTask(z, bundle, agentId, task.id, Math.min(left, 10000));
    } catch (error) {
      throw toZapierError(z, error);
    }
  }
  return current;
}

module.exports = {
  A2A,
  A2AError,
  DEFAULT_WAIT_SECONDS,
  MAX_WAIT_SECONDS,
  NEEDS_PERSON,
  TERMINAL,
  getTask,
  replyText,
  taskOutput,
  waitForTask,
};
