'use strict';

const { subscribe, unsubscribe } = require('../lib/pipeline');

const OPERATIONS = ['insert', 'update', 'delete'];

// Instant trigger (REST hook). Zapier gives performSubscribe a URL; SchemaBounce
// delivers each change to it as one POST. No polling.
const performSubscribe = (z, bundle) => subscribe(z, bundle);
const performUnsubscribe = (z, bundle) => unsubscribe(z, bundle);

// perform runs for each delivery. SchemaBounce sends one event per request; a
// batch (array) or the { events: [...] } envelope is unwrapped as well.
const perform = async (z, bundle) => {
  const body = bundle.cleanedRequest;
  const list = Array.isArray(body) ? body : body && Array.isArray(body.events) ? body.events : [body];
  const wanted = Array.isArray(bundle.inputData.changes) && bundle.inputData.changes.length > 0
    ? bundle.inputData.changes.map((c) => String(c).toLowerCase())
    : OPERATIONS;
  return list
    .filter((event) => event && typeof event === 'object' && !Array.isArray(event))
    .filter((event) => {
      const kind = String(event.event_type || event.operation || '').toLowerCase();
      return !OPERATIONS.includes(kind) || wanted.includes(kind);
    });
};

// A hook trigger needs a list for the Zap editor's test step. SchemaBounce keeps
// no log of past deliveries to read back, so the editor falls back to the sample.
const performList = async () => [];

// Shape of a real delivery, from a local run.
const sample = {
  id: '98213238-ca4c-489d-99fc-ad80f3ed1e21',
  source_type: 'webhook',
  source_name: 'webhook_batch',
  event_type: 'insert',
  operation: 'INSERT',
  payload: { order_id: 3, total: 7 },
  produced_at: '2026-12-03T18:38:05.471514723Z',
  timestamp: '2026-12-03T18:38:05.480540136Z',
  route_id: '79a6fab9-bfa0-4951-8322-e10d7abda0c7',
  workspace_id: 'ws_abc123',
  environment_id: 'env_abc123',
  metadata: { enqueued_at: '2026-12-03T18:38:05.480540136Z', lsn: '' },
};

module.exports = {
  key: 'database_change',
  noun: 'Database change',
  display: {
    label: 'New Database Change',
    description:
      'Triggers when a row is inserted, updated or deleted in a source that a SchemaBounce pipeline route captures. Delivery is instant, with no polling.',
  },
  operation: {
    type: 'hook',
    inputFields: [
      {
        key: 'environmentId',
        label: 'Environment',
        required: true,
        dynamic: 'environment_list.id.name',
        altersDynamicFields: true,
        helpText: 'The SchemaBounce environment the route belongs to.',
      },
      {
        key: 'routeId',
        label: 'Route',
        required: true,
        dynamic: 'route_list.id.name',
        helpText:
          'The pipeline route to listen to. Turning the Zap on adds a webhook destination to the route and turning it off removes it. SchemaBounce takes about 40 seconds to apply the change before the first delivery. The destination must reach Zapier over the public internet.',
      },
      {
        key: 'changes',
        label: 'Changes',
        list: true,
        choices: { insert: 'Insert', update: 'Update', delete: 'Delete' },
        helpText: 'Which kinds of change start the Zap. Leave empty for all three.',
      },
    ],
    performSubscribe,
    performUnsubscribe,
    perform,
    performList,
    sample,
    outputFields: [
      { key: 'id', label: 'Event ID' },
      { key: 'event_type', label: 'Change type' },
      { key: 'operation', label: 'Operation' },
      { key: 'schema', label: 'Schema' },
      { key: 'table', label: 'Table' },
      { key: 'source_type', label: 'Source type' },
      { key: 'source_name', label: 'Source name' },
      { key: 'lsn', label: 'LSN' },
      { key: 'produced_at', label: 'Produced at', type: 'datetime' },
      { key: 'timestamp', label: 'Timestamp', type: 'datetime' },
      { key: 'route_id', label: 'Route ID' },
      { key: 'workspace_id', label: 'Workspace ID' },
      { key: 'environment_id', label: 'Environment ID' },
    ],
  },
};
