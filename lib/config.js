'use strict';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const DEFAULT_API_URL = 'https://api.schemabounce.com';

// normalizeApiUrl returns the API origin without a trailing slash. HTTPS is
// required, except for loopback hosts used in local development.
function normalizeApiUrl(value) {
  const raw = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_API_URL;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('API URL must be a valid URL, for example https://api.schemabounce.com.');
  }
  const loopback = LOOPBACK.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('API URL must use HTTPS. Plain http is accepted only for localhost.');
  }
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function requiredString(data, key, label) {
  const value = data[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} is required.`);
  }
  return value.trim();
}

module.exports = { DEFAULT_API_URL, normalizeApiUrl, requiredString };
