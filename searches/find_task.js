'use strict';

const { A2A, A2AError, toZapierError } = require('../lib/client');
const { agentField, taskOutputFields, sampleTask } = require('../lib/fields');
const { getTask, taskOutput } = require('../lib/task');

const perform = async (z, bundle) => {
  const taskId = typeof bundle.inputData.taskId === 'string' ? bundle.inputData.taskId.trim() : '';
  if (!taskId) throw new z.errors.Error('Task is required.', 'InvalidInput');
  try {
    const task = await getTask(z, bundle, bundle.inputData.agentId, taskId);
    return [taskOutput(task)];
  } catch (error) {
    // A search that finds nothing returns an empty list so a Zap can branch.
    if (error instanceof A2AError && error.code === A2A.TASK_NOT_FOUND) return [];
    throw toZapierError(z, error);
  }
};

module.exports = {
  key: 'find_task',
  noun: 'Task',
  display: {
    label: 'Find Task',
    description: 'Finds an agent task by its task ID and returns its current state and reply.',
  },
  operation: {
    inputFields: [
      agentField,
      {
        key: 'taskId',
        label: 'Task',
        type: 'string',
        required: true,
        helpText:
          'The Task ID returned by Run Agent. A task is only visible to the agent it was sent to, so pick the same agent.',
      },
    ],
    perform,
    sample: sampleTask,
    outputFields: taskOutputFields,
  },
};
