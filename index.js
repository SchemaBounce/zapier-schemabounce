'use strict';

const { version } = require('./package.json');
const platformVersion = require('zapier-platform-core').version;

const authentication = require('./authentication');
const databaseChange = require('./triggers/database_change');
const environmentList = require('./triggers/environment_list');
const routeList = require('./triggers/route_list');
const webhookRouteList = require('./triggers/webhook_route_list');
const agentList = require('./triggers/agent_list');
const taskCompleted = require('./triggers/task_completed');
const sendRecords = require('./creates/send_records');
const setRouteStatus = require('./creates/set_route_status');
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
  // Data movement leads (dec-370): database changes and records first, agent
  // runs after them.
  triggers: {
    [databaseChange.key]: databaseChange,
    [taskCompleted.key]: taskCompleted,
    [environmentList.key]: environmentList,
    [routeList.key]: routeList,
    [webhookRouteList.key]: webhookRouteList,
    [agentList.key]: agentList,
  },
  creates: {
    [sendRecords.key]: sendRecords,
    [setRouteStatus.key]: setRouteStatus,
    [runAgent.key]: runAgent,
  },
  searches: { [findTask.key]: findTask },
};
