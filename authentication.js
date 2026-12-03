'use strict';

const { DEFAULT_API_URL, normalizeApiUrl } = require('./lib/config');
const { exchangeToken } = require('./lib/client');

// Session auth: the service account credentials are exchanged for a bearer token
// here. Zapier stores the token as authData.accessToken, adds it to every call,
// and runs this again when a request answers 401 (autoRefresh).
const getSessionKey = async (z, bundle) => {
  const accessToken = await exchangeToken(z, bundle.authData);
  return { accessToken };
};

// The token exchange has already proven the credentials by the time this runs,
// so the test only checks that the exchange produced a token and that the API
// URL is valid.
const test = async (z, bundle) => {
  normalizeApiUrl(bundle.authData.apiUrl);
  if (!bundle.authData.accessToken) {
    throw new z.errors.Error('SchemaBounce did not return an access token.', 'AuthenticationError');
  }
  return { workspaceId: bundle.authData.workspaceId };
};

module.exports = {
  type: 'session',
  fields: [
    {
      key: 'apiUrl',
      label: 'API URL',
      type: 'string',
      required: true,
      default: DEFAULT_API_URL,
      helpText:
        'Leave the default for SchemaBounce Cloud. The URL must use HTTPS. Only change it for a self-hosted or local stack.',
    },
    {
      key: 'workspaceId',
      label: 'Workspace ID',
      type: 'string',
      required: true,
      helpText: 'Looks like `ws_` followed by letters and numbers. Find it in the SchemaBounce console URL.',
    },
    {
      key: 'clientId',
      label: 'Client ID',
      type: 'string',
      required: true,
      helpText:
        'The client ID of a workspace service account. Create one in SchemaBounce under Workspace Settings > Service Accounts, and limit it to the agents Zapier may use. [Setup guide](https://schemabounce.com/docs/integrations/connect-orchestrator).',
    },
    {
      key: 'clientSecret',
      label: 'Client secret',
      type: 'password',
      required: true,
      helpText: 'The secret shown once when you created the service account.',
    },
    {
      key: 'ingestKey',
      label: 'Ingest key',
      type: 'password',
      required: false,
      helpText:
        'Only for the Send Records action. A SchemaBounce pipeline ingest key: the ingest endpoint does not accept the service account token. Create one under pipeline keys in the console. Leave empty if you do not use Send Records.',
    },
  ],
  sessionConfig: { perform: getSessionKey },
  test,
  connectionLabel: '{{bundle.inputData.workspaceId}}',
};
