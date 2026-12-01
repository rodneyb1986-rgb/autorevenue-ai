'use strict';

const ALLOWED_BRANCH = 'autorevenue-ai-2.0-test';
const ALLOWED_PATHS = new Set(['public/index.html', 'public/seo-services.html']);
const MAX_FIELD_LENGTH = 300;

function cleanText(value, field) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > MAX_FIELD_LENGTH || /[<>]/.test(text)) {
    throw new Error('Invalid ' + field + ': provide plain text up to ' + MAX_FIELD_LENGTH + ' characters.');
  }
  return text;
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function replaceSingle(html, regex, replacement, label) {
  const matches = [...html.matchAll(new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g'))];
  if (matches.length !== 1) throw new Error('Expected exactly one existing ' + label + ' element; refusing ambiguous edit.');
  return html.replace(regex, replacement);
}

function patchSeoMetadata(html, changes) {
  if (typeof html !== 'string' || !html.trim()) throw new Error('Source HTML is empty.');
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('SEO changes must be an object.');
  const allowed = new Set(['title', 'metaDescription']);
  if (Object.keys(changes).some(key => !allowed.has(key)) || !Object.keys(changes).length) {
    throw new Error('Only title and metaDescription changes are supported.');
  }
  let output = html;
  if (Object.prototype.hasOwnProperty.call(changes, 'title')) {
    const title = escapeHtml(cleanText(changes.title, 'title'));
    output = replaceSingle(output, /<title\b[^>]*>[\s\S]*?<\/title>/i, '<title>' + title + '</title>', 'title');
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'metaDescription')) {
    const description = escapeHtml(cleanText(changes.metaDescription, 'meta description'));
    const meta = /<meta\b(?=[^>]*\bname\s*=\s*(['"])description\1)[^>]*>/i;
    output = replaceSingle(output, meta, '<meta name="description" content="' + description + '">', 'meta description');
  }
  return output;
}

function validateExecutionConfig(env = process.env) {
  const repo = String(env.SEO_GITHUB_REPOSITORY || '').trim();
  const branch = String(env.SEO_GITHUB_BRANCH || '').trim();
  const token = String(env.SEO_GITHUB_TOKEN || '').trim();
  const appBranch = String(env.RENDER_GIT_BRANCH || '').trim();
  const serviceName = String(env.RENDER_SERVICE_NAME || '').trim().toLowerCase();
  const appUrl = String(env.APP_BASE_URL || '').trim().toLowerCase();
  if (repo !== 'rodneyb1986-rgb/autorevenue-ai') throw new Error('SEO repository execution is restricted to the AutoRevenue AI repository.');
  if (branch !== ALLOWED_BRANCH || appBranch !== ALLOWED_BRANCH) throw new Error('SEO execution is enabled only when both configured and deployed branches are autorevenue-ai-2.0-test.');
  if (!serviceName.includes('test') && !appUrl.includes('2-0-test')) throw new Error('SEO execution requires the designated test Render service.');
  if (!token) throw new Error('SEO_GITHUB_TOKEN is not configured on the test service.');
  return { repo, branch, token };
}

function validateTargetPath(filePath) {
  const path = String(filePath || '');
  if (!ALLOWED_PATHS.has(path)) throw new Error('This file is outside the SEO executor allowlist.');
  return path;
}

async function commitHtmlMetadata({ filePath, changes, env = process.env, fetchImpl = global.fetch, beforeCommit }) {
  const config = validateExecutionConfig(env);
  const path = validateTargetPath(filePath);
  if (typeof fetchImpl !== 'function') throw new Error('GitHub API transport is unavailable.');
  const api = 'https://api.github.com/repos/' + config.repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  const headers = {
    Authorization: 'Bearer ' + config.token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };
  const get = await fetchImpl(api + '?ref=' + encodeURIComponent(config.branch), { headers });
  if (!get.ok) throw new Error('GitHub source read failed with status ' + get.status + '.');
  const current = await get.json();
  if (!current || typeof current.content !== 'string' || !current.sha) throw new Error('GitHub returned an invalid source file.');
  const original = Buffer.from(current.content.replace(/\n/g, ''), 'base64').toString('utf8');
  const updated = patchSeoMetadata(original, changes);
  if (updated === original) return { changed: false, path, branch: config.branch, commitSha: null, original, updated };
  if (typeof beforeCommit === 'function') await beforeCommit({ path, branch: config.branch, original, updated, originalSha: current.sha });
  const put = await fetchImpl(api, {
    method: 'PUT', headers,
    body: JSON.stringify({
      message: 'SEO Super Agent: update approved metadata on test',
      content: Buffer.from(updated, 'utf8').toString('base64'),
      sha: current.sha,
      branch: config.branch
    })
  });
  if (!put.ok) throw new Error('GitHub test-branch write failed with status ' + put.status + '.');
  const result = await put.json();
  return { changed: true, path, branch: config.branch, commitSha: result.commit?.sha || null, original, updated };
}

module.exports = { ALLOWED_BRANCH, ALLOWED_PATHS, patchSeoMetadata, validateExecutionConfig, validateTargetPath, commitHtmlMetadata };
