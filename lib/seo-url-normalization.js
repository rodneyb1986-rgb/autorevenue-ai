'use strict';

// Remove the Unicode word-joiner only from the URL path, preserving query parameters.
function normalizeInvisiblePath(rawUrl) {
  const value = String(rawUrl || '/');
  const queryAt = value.indexOf('?');
  const pathname = queryAt < 0 ? value : value.slice(0, queryAt);
  const query = queryAt < 0 ? '' : value.slice(queryAt);
  const normalizedPath = pathname.replace(/(?:%E2%81%A0|\\u2060)/gi, '');
  return normalizedPath === pathname ? null : normalizedPath + query;
}

module.exports = { normalizeInvisiblePath };
