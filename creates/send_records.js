'use strict';

const { sendRecords } = require('../lib/pipeline');

module.exports = {
  key: 'send_records',
  noun: 'Records',
  display: {
    label: 'Send Records',
    description: 'Sends one or more JSON records into a SchemaBounce pipeline route that takes records over a webhook.',
  },
  operation: {
    inputFields: [
      {
        key: 'routeId',
        label: 'Route',
        required: true,
        dynamic: 'webhook_route_list.id.name',
        helpText: 'A pipeline route whose source is an inbound webhook, in any environment.',
      },
      {
        key: 'record',
        label: 'Record fields',
        dict: true,
        helpText: 'One record as key and value pairs. For several records, or nested data, use Records (JSON) instead.',
      },
      {
        key: 'recordsJson',
        label: 'Records (JSON)',
        type: 'text',
        helpText:
          'A JSON object, or an array of objects (up to 1000 per request; longer lists are split). When filled in, Record fields is ignored.',
      },
    ],
    perform: (z, bundle) => sendRecords(z, bundle),
    sample: {
      routeId: '79a6fab9-bfa0-4951-8322-e10d7abda0c7',
      accepted: 1,
      eventIds: ['98213238-ca4c-489d-99fc-ad80f3ed1e21'],
      firstEventId: '98213238-ca4c-489d-99fc-ad80f3ed1e21',
    },
    outputFields: [
      { key: 'routeId', label: 'Route ID' },
      { key: 'accepted', label: 'Records accepted', type: 'integer' },
      { key: 'firstEventId', label: 'First event ID' },
    ],
  },
};
