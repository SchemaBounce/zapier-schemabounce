'use strict';

const { normalizeApiUrl, requiredString } = require('./config');

// Zapier gives an action about 30 seconds. Every request is bounded so a hung
// connection ends the step with a clear error instead of a platform timeout.
const REQUEST_TIMEOUT_MS = 20000;

// A2A error codes from core-api docs/A2A_PROTOCOL_SPECIFICATION.md section 10.
const A2A = {
  TASK_NOT_FOUND: -32001,
  AGENT_NOT_FOUND: -32004,
  AUTH_REQUIRED: -32006,
  INSUFFICIENT_SCOPE: -32007,
  RATE_LIMITED: -32008,
  CONTEXT_BUSY: -32010,
  CONVERSATION_UNAVAILABLE: -32011,
};

class A2AError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = 'A2AError';
    this.code = code;
    this.status = status;
  }
}

function a2aUrl(authData, agentId) {
  const base = normalizeApiUrl(authData.apiUrl);
  const ws = encodeURIComponent(requiredString(authData, 'workspaceId', 'Workspace ID'));
  const agent = encodeURIComponent(String(agentId || '').trim());
  if (!agent) throw new Error('Agent is required.');
  return `${base}/api/v1/a2a/${ws}/${agent}`;
}

// exchangeToken trades the service account credential for a bearer token
// (client_credentials, HTTP Basic). It never logs the credential or the token.
async function exchangeToken(z, authData) {
  const base = normalizeApiUrl(authData.apiUrl);
  const clientId = requiredString(authData, 'clientId', 'Client ID');
  const clientSecret = requiredString(authData, 'clientSecret', 'Client secret');
  const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
  // Plain fetch, not z.request: Zapier's request layer turns every 401 into a
  // session refresh, which inside the token exchange itself would hide the
  // reason the credentials were refused.
  let response;
  try {
    response = await fetch(`${base}/api/v1/oauth/token`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new z.errors.Error(
      `Could not reach SchemaBounce at ${base} (${error && error.name === 'TimeoutError' ? 'timed out' : 'network error'}).`,
      'ConnectionError'
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    data = undefined;
  }
  const body = data && typeof data === 'object' ? data : {};
  if (!response.ok) {
    const detail = body.error_description || body.message || body.error;
    const suffix = typeof detail === 'string' && detail.trim() ? `: ${detail.trim()}` : '';
    throw new z.errors.Error(
      `SchemaBounce rejected the service account credentials (HTTP ${response.status})${suffix}. Check the client ID and client secret.`,
      'AuthenticationError'
    );
  }
  if (!body.access_token) {
    throw new z.errors.Error('SchemaBounce returned no access token.', 'AuthenticationError');
  }
  return body.access_token;
}

// rpc sends one A2A JSON-RPC call. The server returns non-2xx statuses for most
// JSON-RPC errors but still answers with a structured error body, so the body
// is read first. A 401 asks Zapier to refresh the session token and retry.
async function rpc(z, bundle, agentId, method, params, timeoutMs) {
  const response = await z.request({
    url: a2aUrl(bundle.authData, agentId),
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${bundle.authData.accessToken}`,
      'Content-Type': 'application/json',
      'A2A-Version': '1.0',
    },
    body: { jsonrpc: '2.0', id: 1, method, params },
    skipThrowForStatus: true,
    timeout: timeoutMs || REQUEST_TIMEOUT_MS,
  });
  const payload = response.data && typeof response.data === 'object' ? response.data : undefined;

  if (response.status === 401) {
    throw new z.errors.RefreshAuthError('SchemaBounce session expired.');
  }
  if (payload && payload.error) {
    throw new A2AError(
      String(payload.error.message || 'SchemaBounce request failed'),
      payload.error.code,
      response.status
    );
  }
  if (response.status < 200 || response.status >= 300) {
    throw new A2AError(`${method} failed with HTTP ${response.status}`, undefined, response.status);
  }
  if (!payload || payload.result === undefined) {
    throw new A2AError(`${method} returned no result`, undefined, response.status);
  }
  return payload.result;
}

// toZapierError turns an A2AError into the error type Zapier reacts to:
// throttled steps are retried later, everything else shows its message.
function toZapierError(z, error) {
  if (!(error instanceof A2AError)) return error;
  if (error.code === A2A.RATE_LIMITED || error.status === 429) {
    return new z.errors.ThrottledError('SchemaBounce is rate limiting this workspace. Zapier will retry.', 60);
  }
  if (error.code === A2A.CONTEXT_BUSY) {
    return new z.errors.Error(
      'The agent is still working on the previous message in this conversation. Wait for it to finish or leave Conversation ID empty to start a new one.',
      'ContextBusy',
      409
    );
  }
  if (error.code === A2A.AGENT_NOT_FOUND) {
    return new z.errors.Error(
      'SchemaBounce could not find that agent, or it is not active. Pick the agent again.',
      'AgentNotFound',
      404
    );
  }
  if (error.code === A2A.INSUFFICIENT_SCOPE || error.status === 403) {
    return new z.errors.Error(
      'The service account is not allowed to use this agent. Check its agent scope in SchemaBounce.',
      'Forbidden',
      403
    );
  }
  return new z.errors.Error(error.message, 'SchemaBounceError', error.status);
}

module.exports = { A2A, A2AError, REQUEST_TIMEOUT_MS, a2aUrl, exchangeToken, rpc, toZapierError };
