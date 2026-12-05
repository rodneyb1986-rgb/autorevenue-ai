'use strict';

const REPOSITORY = 'rodneyb1986-rgb/autorevenue-ai';
const BRANCH = 'main';
const TARGETS = [
  { url: 'https://autorevenueai.com/', path: 'public/index.html' },
  { url: 'https://autorevenueai.com/seo-services.html', path: 'public/seo-services.html' }
];

function cleanText(value, field, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > max || /[<>]/.test(text)) throw new Error('Invalid ' + field + '.');
  return text;
}
function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function replaceExactlyOne(html, regex, replacement, label) {
  const matches = [...html.matchAll(new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g'))];
  if (matches.length !== 1) throw new Error('Expected exactly one existing ' + label + '; refusing ambiguous edit.');
  return html.replace(regex, replacement);
}
function patchMetadata(html, metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Metadata response must be an object.');
  if (Object.keys(metadata).some(k => !['titleTag','metaDescription'].includes(k))) throw new Error('Only titleTag and metaDescription are allowed.');
  const title = cleanText(metadata.titleTag, 'title tag', 60);
  const description = cleanText(metadata.metaDescription, 'meta description', 155);
  let out = replaceExactlyOne(html, /<title\b[^>]*>[\s\S]*?<\/title>/i, '<title>' + escapeHtml(title) + '</title>', 'title tag');
  out = replaceExactlyOne(out, /<meta\b(?=[^>]*\bname\s*=\s*(['"])description\1)[^>]*>/i, '<meta name="description" content="' + escapeHtml(description) + '">', 'meta description');
  return out;
}
function validateProductionConfig(env = process.env) {
  if (String(env.SEO_AUTO_PUBLISH_METADATA || '').toLowerCase() !== 'true') throw new Error('Automatic metadata publishing is not enabled.');
  if (String(env.SEO_GITHUB_REPOSITORY || '').trim() !== REPOSITORY) throw new Error('SEO repository is not the approved AutoRevenue AI repository.');
  if (String(env.SEO_GITHUB_BRANCH || '').trim() !== BRANCH || String(env.RENDER_GIT_BRANCH || '').trim() !== BRANCH) throw new Error('Publishing is allowed only from the live main branch.');
  if (String(env.RENDER_SERVICE_NAME || '').trim() !== 'autorevenue-ai') throw new Error('Publishing requires the production AutoRevenue AI Render service.');
  const token = String(env.SEO_GITHUB_TOKEN || '').trim();
  if (!token) throw new Error('SEO_GITHUB_TOKEN is not configured on the production service.');
  return { token, repository: REPOSITORY, branch: BRANCH };
}
function parseAiMetadata(raw) {
  let value = String(raw || '').trim().replace(/^\u0060\u0060\u0060(?:json)?/i, '').replace(/\u0060\u0060\u0060$/, '').trim();
  const parsed = JSON.parse(value);
  if (!parsed || Object.keys(parsed).some(k => !['titleTag','metaDescription'].includes(k)) || Object.keys(parsed).length !== 2) throw new Error('AI returned an unexpected metadata schema.');
  return { titleTag: cleanText(parsed.titleTag, 'title tag', 60), metaDescription: cleanText(parsed.metaDescription, 'meta description', 155) };
}
async function readGithubFile(path, config, fetchImpl) {
  const url = 'https://api.github.com/repos/' + config.repository + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  const response = await fetchImpl(url + '?ref=' + encodeURIComponent(config.branch), { headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
  if (!response.ok) throw new Error('GitHub source read failed with status ' + response.status + '.');
  const file = await response.json();
  if (!file?.content || !file?.sha) throw new Error('GitHub returned an invalid HTML source file.');
  return { url, sha: file.sha, html: Buffer.from(file.content.replace(/\n/g, ''), 'base64').toString('utf8') };
}
async function publishMetadata({ target, metadata, config, db, fetchImpl = global.fetch }) {
  const current = await readGithubFile(target.path, config, fetchImpl);
  const updated = patchMetadata(current.html, metadata);
  if (updated === current.html) return { changed: false, path: target.path, targetUrl: target.url };
  const id = require('crypto').randomUUID();
  await db.query(
    "INSERT INTO autorevenue_ai_seo_repo_executions (id,repository,branch,file_path,target_url,original_content,updated_content,status) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')",
    [id, config.repository, config.branch, target.path, target.url, current.html, updated]
  );
  try {
    const response = await fetchImpl(current.url, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'AutoRevenue SEO Agent: publish validated page metadata', content: Buffer.from(updated, 'utf8').toString('base64'), sha: current.sha, branch: config.branch })
    });
    if (!response.ok) throw new Error('GitHub production-branch write failed with status ' + response.status + '.');
    const result = await response.json();
    const commitSha = result.commit?.sha || null;
    await db.query("UPDATE autorevenue_ai_seo_repo_executions SET commit_sha=$1,status='committed',updated_at=now() WHERE id=$2", [commitSha, id]);
    return { changed: true, executionId: id, path: target.path, targetUrl: target.url, commitSha };
  } catch (error) {
    await db.query("UPDATE autorevenue_ai_seo_repo_executions SET status='failed',error_message=$1,updated_at=now() WHERE id=$2", [String(error.message || 'Publish failed').slice(0,500), id]);
    throw error;
  }
}
async function runAutoSeoMetadataCycle({ db, client, env = process.env, fetchImpl = global.fetch }) {
  const config = validateProductionConfig(env);
  const due = await db.query("SELECT started_at,completed_at FROM autorevenue_ai_seo_auto_runs ORDER BY started_at DESC LIMIT 1");
  const lastRunAt = due.rows[0]?.completed_at || due.rows[0]?.started_at;
  if (lastRunAt && Date.now() - new Date(lastRunAt).getTime() < 24 * 60 * 60 * 1000) return { skipped: true, reason: 'daily_cooldown' };
  const runId = require('crypto').randomUUID();
  await db.query("INSERT INTO autorevenue_ai_seo_auto_runs (id,status,started_at) VALUES ($1,'running',now())", [runId]);
  const results = [];
  try {
    for (const target of TARGETS) {
      const current = await readGithubFile(target.path, config, fetchImpl);
      const prompt = [
        'You are the technical SEO metadata editor for AutoRevenue AI.',
        'Return only JSON with exactly titleTag and metaDescription string fields.',
        'Write an accurate title tag of at most 60 characters and meta description of at most 155 characters.',
        'Do not invent claims, prices, guarantees, customer counts, rankings, or features.',
        'Preserve the page topic and brand. Make the wording specific, useful, and natural.',
        'Do not include HTML, markdown, or commentary.',
        'Target URL: ' + target.url,
        'Current HTML (use only visible page content and current metadata as evidence):',
        current.html.slice(0, 18000)
      ].join('\n\n');
      const completion = await client.chat.completions.create({
        model: env.OPENAI_MODEL,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: 'Produce conservative, evidence-grounded SEO metadata. Never claim a result or capability not supported by the page.' }, { role: 'user', content: prompt }]
      });
      const metadata = parseAiMetadata(completion.choices?.[0]?.message?.content);
      results.push(await publishMetadata({ target, metadata, config, db, fetchImpl }));
    }
    await db.query("UPDATE autorevenue_ai_seo_auto_runs SET status='completed',result=$2,completed_at=now() WHERE id=$1", [runId, results]);
    return { ok: true, runId, results };
  } catch (error) {
    await db.query("UPDATE autorevenue_ai_seo_auto_runs SET status='failed',error_message=$2,result=$3,completed_at=now() WHERE id=$1", [runId, String(error.message || 'SEO cycle failed').slice(0,500), results]);
    throw error;
  }
}
module.exports = { TARGETS, patchMetadata, validateProductionConfig, parseAiMetadata, runAutoSeoMetadataCycle };
