'use strict';

const { normalizeApiUrl, requiredString } = require('./config');
const { REQUEST_TIMEOUT_MS } = require('./client');

// Pipeline calls. Casing follows the Go structs' json tags, checked against
// core-api: sinks, bindings and routes are snake_case, the environment list is
// a bare array.
//   sinks:    environment_sink_handlers.go, models.CreateEnvironmentSinkRequest
//   bindings: pipeline_route_handler.go, models.AddSinkBindingRequest
//   routes:   models.PipelineRouteV2 (list: { routes, total })
//   ingest:   pipeline_ingest_handler.go (POST /ingest/webhook/:routeId/batch)

const MAX_BATCH = 1000;

const wsBase = (authData) =>
  `${normalizeApiUrl(authData.apiUrl)}/api/v1/workspaces/${encodeURIComponent(requiredString(authData, 'workspaceId', 'Workspace ID'))}`;
const envBase = (authData, environmentId) => `${wsBase(authData)}/environments/${encodeURIComponent(environmentId)}`;

const isOk = (response) => response.status >= 200 && response.status < 300;

function detailOf(response) {
  const body = response.data && typeof response.data === 'object' ? response.data : {};
  const detail = body.error_description || body.message || body.error;
  const text = typeof detail === 'string' && detail.trim() ? detail.trim() : '';
  return text && typeof body.required_permission === 'string' && body.required_permission
    ? `${text} (needs ${body.required_permission})`
    : text;
}

// api makes one authenticated call and returns the response. It never throws for
// a status code: callers decide, and a 401 asks Zapier to refresh the session.
async function api(z, bundle, method, url, body) {
  const response = await z.request({
    url,
    method,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${bundle.authData.accessToken}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    skipThrowForStatus: true,
    timeout: REQUEST_TIMEOUT_MS,
  });
  if (response.status === 401) throw new z.errors.RefreshAuthError('SchemaBounce session expired.');
  return response;
}

function fail(z, what, response) {
  const detail = detailOf(response);
  return new z.errors.Error(
    detail ? `${what} failed: ${detail}` : `${what} failed with HTTP ${response.status}`,
    'SchemaBounceError',
    response.status
  );
}

async function listEnvironments(z, bundle) {
  const response = await api(z, bundle, 'GET', `${wsBase(bundle.authData)}/environments`);
  if (!isOk(response)) throw fail(z, 'Listing environments', response);
  const list = Array.isArray(response.data) ? response.data : [];
  return list
    .filter((env) => env && typeof env.id === 'string' && env.id)
    .map((env) => ({ id: env.id, name: typeof env.name === 'string' && env.name ? env.name : env.id }));
}

async function listRoutes(z, bundle, environmentId) {
  const response = await api(z, bundle, 'GET', `${envBase(bundle.authData, environmentId)}/v2/routes`);
  if (!isOk(response)) throw fail(z, 'Listing pipeline routes', response);
  const routes = response.data && Array.isArray(response.data.routes) ? response.data.routes : [];
  return routes
    .filter((route) => route && typeof route.id === 'string' && route.id)
    .map((route) => ({
      id: route.id,
      name: typeof route.name === 'string' && route.name ? route.name : route.id,
      sourceType: typeof route.source_type === 'string' ? route.source_type : '',
      status: typeof route.status === 'string' ? route.status : '',
    }));
}

async function deleteSink(z, bundle, environmentId, sinkId) {
  const response = await api(z, bundle, 'DELETE', `${envBase(bundle.authData, environmentId)}/sinks/${encodeURIComponent(sinkId)}`);
  if (isOk(response) || response.status === 404) return;
  throw fail(z, 'Deleting the webhook destination', response);
}

// subscribe makes SchemaBounce deliver a route's events to the Zap's hook URL.
// It creates a webhook destination (sink) in the route's environment and binds it
// to the route. One event per request, flushed every second. If the bind fails,
// the new destination is removed.
async function subscribe(z, bundle) {
  const environmentId = String(bundle.inputData.environmentId || '').trim();
  const routeId = String(bundle.inputData.routeId || '').trim();
  if (!environmentId) throw new z.errors.Error('Environment is required.', 'InvalidInput');
  if (!routeId) throw new z.errors.Error('Route is required.', 'InvalidInput');
  const zap = bundle.meta && bundle.meta.zap && bundle.meta.zap.id ? String(bundle.meta.zap.id) : 'zap';
  const base = envBase(bundle.authData, environmentId);

  const created = await api(z, bundle, 'POST', `${base}/sinks`, {
    name: `zapier-${zap}-${Date.now().toString(36)}`,
    sink_type: 'webhook',
    config: {
      url: bundle.targetUrl,
      method: 'POST',
      auth_type: 'none',
      batch_events: false,
      verify_tls: true,
      include_payload: true,
    },
    batch_size: 1,
    flush_interval: '1s',
  });
  if (!isOk(created)) throw fail(z, 'Creating the webhook destination', created);
  const sinkId = created.data && created.data.id;
  if (typeof sinkId !== 'string' || !sinkId) {
    throw new z.errors.Error('SchemaBounce returned no destination ID.', 'SchemaBounceError');
  }
  try {
    const bound = await api(z, bundle, 'POST', `${base}/v2/routes/${encodeURIComponent(routeId)}/sinks`, { sink_id: sinkId });
    if (!isOk(bound)) throw fail(z, 'Binding the destination to the route', bound);
    const bindingId = bound.data && bound.data.id;
    if (typeof bindingId !== 'string' || !bindingId) {
      throw new z.errors.Error('SchemaBounce returned no binding ID.', 'SchemaBounceError');
    }
    return { sinkId, bindingId, environmentId, routeId };
  } catch (error) {
    await deleteSink(z, bundle, environmentId, sinkId).catch(() => undefined);
    throw error;
  }
}

// unsubscribe undoes subscribe. Deleting a binding needs the pipeline:delete
// permission, which no service account scope grants, so a 403 falls back to
// disabling the binding; deleting the destination then removes it (SchemaBounce
// deletes a destination's bindings with it). A 404 means it is already gone.
async function unsubscribe(z, bundle) {
  const { sinkId, bindingId, environmentId, routeId } = bundle.subscribeData || {};
  if (!sinkId || !environmentId) return { removed: false };
  if (bindingId && routeId) {
    const url = `${envBase(bundle.authData, environmentId)}/v2/routes/${encodeURIComponent(routeId)}/sinks/${encodeURIComponent(bindingId)}`;
    const removed = await api(z, bundle, 'DELETE', url);
    if (removed.status === 403) {
      await api(z, bundle, 'PUT', url, { enabled: false });
    } else if (!isOk(removed) && removed.status !== 404) {
      throw fail(z, 'Removing the destination from the route', removed);
    }
  }
  await deleteSink(z, bundle, environmentId, sinkId);
  return { removed: true };
}

async function setRouteStatus(z, bundle) {
  const environmentId = String(bundle.inputData.environmentId || '').trim();
  const routeId = String(bundle.inputData.routeId || '').trim();
  const action = bundle.inputData.action;
  if (action !== 'pause' && action !== 'resume') {
    throw new z.errors.Error('Action must be pause or resume.', 'InvalidInput');
  }
  if (!environmentId) throw new z.errors.Error('Environment is required.', 'InvalidInput');
  if (!routeId) throw new z.errors.Error('Route is required.', 'InvalidInput');
  const response = await api(z, bundle, 'POST', `${envBase(bundle.authData, environmentId)}/v2/routes/${encodeURIComponent(routeId)}/${action}`);
  if (!isOk(response)) throw fail(z, action === 'pause' ? 'Pausing the route' : 'Resuming the route', response);
  const data = response.data || {};
  return { routeId: data.route_id || routeId, environmentId, status: typeof data.status === 'string' ? data.status : '' };
}

// parseRecords turns the action's inputs into a list of records: the JSON field
// when it is filled in (an object or an array of objects), else the key and
// value fields as one record.
function parseRecords(z, inputData) {
  const raw = typeof inputData.recordsJson === 'string' ? inputData.recordsJson.trim() : '';
  let records;
  if (raw) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new z.errors.Error('Records (JSON) is not valid JSON.', 'InvalidInput');
    }
    if (Array.isArray(parsed)) records = parsed;
    else if (parsed && typeof parsed === 'object') records = [parsed];
    else throw new z.errors.Error('Records (JSON) must be an object or an array of objects.', 'InvalidInput');
  } else if (inputData.record && typeof inputData.record === 'object' && Object.keys(inputData.record).length > 0) {
    records = [inputData.record];
  } else {
    records = [];
  }
  if (records.length === 0) {
    throw new z.errors.Error('Send at least one record: fill in Record fields or Records (JSON).', 'InvalidInput');
  }
  if (records.some((r) => r === null || typeof r !== 'object' || Array.isArray(r))) {
    throw new z.errors.Error('Every record must be a JSON object.', 'InvalidInput');
  }
  return records;
}

// sendRecords pushes records into a route whose source is an inbound webhook. The
// ingest endpoint does not take the service account token: it accepts an ingest
// key (X-API-Key). The key is the one extra secret the user supplies.
async function sendRecords(z, bundle) {
  const key = typeof bundle.authData.ingestKey === 'string' ? bundle.authData.ingestKey.trim() : '';
  if (!key) {
    throw new z.errors.Error(
      'Ingest key is required to send records. Add it to your SchemaBounce connection.',
      'InvalidInput'
    );
  }
  const routeId = String(bundle.inputData.routeId || '').trim();
  if (!routeId) throw new z.errors.Error('Route is required.', 'InvalidInput');
  const records = parseRecords(z, bundle.inputData);
  const base = normalizeApiUrl(bundle.authData.apiUrl);

  let accepted = 0;
  const eventIds = [];
  for (let start = 0; start < records.length; start += MAX_BATCH) {
    const chunk = records.slice(start, start + MAX_BATCH);
    // Plain fetch, not z.request: Zapier's request layer turns every 401 into a
    // session refresh, and the ingest endpoint does not use the session token.
    let response;
    try {
      const res = await fetch(`${base}/ingest/webhook/${encodeURIComponent(routeId)}/batch`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-API-Key': key },
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      let data;
      try {
        data = await res.json();
      } catch {
        data = undefined;
      }
      response = { status: res.status, data };
    } catch (error) {
      throw new z.errors.Error(
        `Could not reach SchemaBounce at ${base} (${error && error.name === 'TimeoutError' ? 'timed out' : 'network error'}).`,
        'ConnectionError'
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new z.errors.Error(
        "SchemaBounce refused the ingest key for this route. Check the key and that it belongs to the route's workspace and environment.",
        'Forbidden',
        response.status
      );
    }
    if (!isOk(response)) throw fail(z, 'Sending records', response);
    const data = response.data && typeof response.data === 'object' ? response.data : {};
    accepted += typeof data.count === 'number' ? data.count : chunk.length;
    if (Array.isArray(data.event_ids)) eventIds.push(...data.event_ids.filter((id) => typeof id === 'string'));
  }
  return { routeId, accepted, eventIds, firstEventId: eventIds[0] || '' };
}

module.exports = { MAX_BATCH, listEnvironments, listRoutes, subscribe, unsubscribe, setRouteStatus, sendRecords, parseRecords };
