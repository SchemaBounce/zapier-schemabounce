'use strict';

const { version } = require('./package.json');
const platformVersion = require('zapier-platform-core').version;

const authentication = require('./authentication');
const agentList = require('./triggers/agent_list');
const taskCompleted = require('./triggers/task_completed');
const runAgent = require('./creates/run_agent');
const findTask = require('./searches/find_task');

// 401 handling lives in lib/client.js (rpc) and triggers/agent_list.js. An
// afterResponse hook would also catch the token exchange and turn bad
// credentials into a refresh loop.
const addAuth = (request, z, bundle) => {
  if (bundle.authData.accessToken && !request.headers.Authorization) {
    request.headers.Authorization = `Bearer ${bundle.authData.accessToken}`;
  }
  return request;
};

module.exports = {
  version,
  platformVersion,
  authentication,
  flags: { cleanInputData: false },
  beforeRequest: [addAuth],
  triggers: {
    [agentList.key]: agentList,
    [taskCompleted.key]: taskCompleted,
  },
  creates: { [runAgent.key]: runAgent },
  searches: { [findTask.key]: findTask },
};
