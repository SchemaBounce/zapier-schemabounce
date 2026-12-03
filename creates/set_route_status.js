'use strict';

const { setRouteStatus } = require('../lib/pipeline');

module.exports = {
  key: 'set_route_status',
  noun: 'Route',
  display: {
    label: 'Pause or Resume Pipeline Route',
    description: 'Stops a SchemaBounce pipeline route from moving data, or starts a paused one again.',
  },
  operation: {
    inputFields: [
      {
        key: 'environmentId',
        label: 'Environment',
        required: true,
        dynamic: 'environment_list.id.name',
        altersDynamicFields: true,
      },
      { key: 'routeId', label: 'Route', required: true, dynamic: 'route_list.id.name' },
      {
        key: 'action',
        label: 'Action',
        required: true,
        choices: { pause: 'Pause', resume: 'Resume' },
        default: 'pause',
      },
    ],
    perform: (z, bundle) => setRouteStatus(z, bundle),
    sample: { routeId: '79a6fab9-bfa0-4951-8322-e10d7abda0c7', environmentId: 'env_abc123', status: 'paused' },
    outputFields: [
      { key: 'routeId', label: 'Route ID' },
      { key: 'environmentId', label: 'Environment ID' },
      { key: 'status', label: 'Status' },
    ],
  },
};
