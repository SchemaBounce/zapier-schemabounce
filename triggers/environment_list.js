'use strict';

const { listEnvironments } = require('../lib/pipeline');

// Hidden trigger that feeds the Environment dropdown.
module.exports = {
  key: 'environment_list',
  noun: 'Environment',
  display: { label: 'Environment List', description: 'Lists the environments in the workspace.', hidden: true },
  operation: {
    perform: (z, bundle) => listEnvironments(z, bundle),
    sample: { id: 'env_abc123', name: 'production' },
  },
};
