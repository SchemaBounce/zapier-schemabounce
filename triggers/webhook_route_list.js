'use strict';

const { listEnvironments, listRoutes } = require('../lib/pipeline');

// Hidden trigger that feeds the Route dropdown of Send Records: Send Records only
// works on a route whose source is an inbound webhook, in any environment.
const perform = async (z, bundle) => {
  const out = [];
  for (const env of await listEnvironments(z, bundle)) {
    for (const route of await listRoutes(z, bundle, env.id)) {
      if (route.sourceType === 'webhook') out.push({ id: route.id, name: `${route.name} (${env.name})` });
    }
  }
  return out;
};

module.exports = {
  key: 'webhook_route_list',
  noun: 'Route',
  display: { label: 'Webhook Route List', description: 'Lists the routes that take records over a webhook.', hidden: true },
  operation: {
    perform,
    sample: { id: '79a6fab9-bfa0-4951-8322-e10d7abda0c7', name: 'inbound (production)' },
  },
};
