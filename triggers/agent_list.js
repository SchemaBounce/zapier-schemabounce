'use strict';

const { normalizeApiUrl, requiredString } = require('../lib/config');
const { REQUEST_TIMEOUT_MS } = require('../lib/client');

// Hidden trigger that feeds the Agent dropdown. The ADL data API wraps its
// answer as { success, data: { agents: [{ agentId, name, ... }] } }.
const perform = async (z, bundle) => {
  const base = normalizeApiUrl(bundle.authData.apiUrl);
  const ws = encodeURIComponent(requiredString(bundle.authData, 'workspaceId', 'Workspace ID'));
  const response = await z.request({
    url: `${base}/api/v1/workspaces/${ws}/agent-data-layer/data/agents`,
    params: { view: 'slim' },
    headers: { Accept: 'application/json', Authorization: `Bearer ${bundle.authData.accessToken}` },
    skipThrowForStatus: true,
    timeout: REQUEST_TIMEOUT_MS,
  });
  if (response.status === 401) throw new z.errors.RefreshAuthError('SchemaBounce session expired.');
  // A service account limited to single agents cannot list them. An empty list
  // lets the user map the agent ID by hand instead of failing the dropdown.
  if (response.status === 403) return [];
  if (response.status < 200 || response.status >= 300) {
    throw new z.errors.Error(`Could not load agents (HTTP ${response.status}).`, 'SchemaBounceError', response.status);
  }
  const data = response.data && response.data.data ? response.data.data : response.data || {};
  return (data.agents || [])
    .filter((agent) => agent && agent.agentId)
    .map((agent) => ({ id: agent.agentId, name: agent.name || agent.agentId }));
};

module.exports = {
  key: 'agent_list',
  noun: 'Agent',
  display: {
    label: 'Agent List',
    description: 'Lists the SchemaBounce agents in the workspace.',
    hidden: true,
  },
  operation: {
    perform,
    sample: { id: 'sales-pipeline-mgr', name: 'Sales Pipeline Manager' },
  },
};
