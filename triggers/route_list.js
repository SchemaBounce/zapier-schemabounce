'use strict';

const { listRoutes } = require('../lib/pipeline');

// Hidden trigger that feeds the Route dropdown for the chosen environment.
const perform = async (z, bundle) => {
  const environmentId = String(bundle.inputData.environmentId || '').trim();
  if (!environmentId) return [];
  const routes = await listRoutes(z, bundle, environmentId);
  return routes.map((route) => ({
    id: route.id,
    name: `${route.name} (${[route.sourceType, route.status].filter(Boolean).join(', ')})`,
  }));
};

module.exports = {
  key: 'route_list',
  noun: 'Route',
  display: { label: 'Route List', description: 'Lists the pipeline routes of an environment.', hidden: true },
  operation: {
    perform,
    sample: { id: '79a6fab9-bfa0-4951-8322-e10d7abda0c7', name: 'orders (cdc, active)' },
  },
};
