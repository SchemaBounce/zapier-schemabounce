'use strict';

const { toZapierError, rpc } = require('../lib/client');
const { agentField, taskOutputFields, sampleTask } = require('../lib/fields');
const { taskOutput } = require('../lib/task');

// tasks/list returns newest first and caps a page at 100, which matches
// Zapier's polling contract. The server only lists tasks sent by this service
// account, so the trigger fires for runs started through the connection.
const perform = async (z, bundle) => {
  let result;
  try {
    result = await rpc(z, bundle, bundle.inputData.agentId, 'tasks/list', {
      state: 'TASK_STATE_COMPLETED',
      limit: 100,
    });
  } catch (error) {
    throw toZapierError(z, error);
  }
  return (result.tasks || []).map(taskOutput);
};

module.exports = {
  key: 'task_completed',
  noun: 'Task',
  display: {
    label: 'Task Completed',
    description: 'Triggers when an agent task started through this connection finishes successfully.',
  },
  operation: {
    type: 'polling',
    inputFields: [agentField],
    perform,
    sample: sampleTask,
    outputFields: taskOutputFields,
  },
};
