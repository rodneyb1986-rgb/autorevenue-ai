'use strict';

const REPOSITORY = 'rodneyb1986-rgb/autorevenue-ai';
const BRANCH = 'main';
const TARGETS = [
  { url: 'https://autorevenueai.com/', path: 'public/marketing.html' },
  { url: 'https://autorevenueai.com/seo-services.html', path: 'public/seo-services.html' },
  { url: 'https://autorevenueai.com/keyword-research-services.html', path: 'public/keyword-research-services.html' },
  { url: 'https://autorevenueai.com/monthly-seo-management.html', path: 'public/monthly-seo-management.html' },
  { url: 'https://autorevenueai.com/ecommerce-seo-services.html', path: 'public/ecommerce-seo-services.html' },
  { url: 'https://autorevenueai.com/how-much-does-seo-cost-small-business.html', path: 'public/how-much-does-seo-cost-small-business.html' },
  { url: 'https://autorevenueai.com/what-is-keyword-research-business-guide.html', path: 'public/what-is-keyword-research-business-guide.html' }
];

function cleanText(value, field, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > max || /[<>]/.test(text)) throw new Error('Invalid ' + field + '.');
  return text;
}
function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const TITLE_PATTERN = /<title\b[^>]*>[\s\S]*?<\/title>/i;
const DESCRIPTION_PATTERN = /<meta\b(?=[^>]*\bname\s*=\s*(['"])description\1)[^>]*>/i;
const CONTENT_START = '<!-- AUTO-SEO-CONTENT:START -->';
const CONTENT_END = '<!-- AUTO-SEO-CONTENT:END -->';

function requireUniqueMatch(html, regex, label) {
  const count = [...html.matchAll(new RegExp(regex.source, regex.flags + 'g'))].length;
  if (count !== 1) throw new Error('Expected exactly one existing ' + label + '; refusing ambiguous edit.');
}
function replaceExactlyOne(html, regex, replacement, label) {
  requireUniqueMatch(html, regex, label);
  return html.replace(regex, () => replacement);
}
function locateContentRegion(html) {
  if (html.split(CONTENT_START).length !== 2 || html.split(CONTENT_END).length !== 2) {
    throw new Error('Expected exactly one automatic SEO content region.');
  }
  const start = html.indexOf(CONTENT_START) + CONTENT_START.length;
  const end = html.indexOf(CONTENT_END);
  if (end < start) throw new Error('Automatic SEO content markers are out of order.');
  return { start, end };
}
function validatePageSource(html) {
  requireUniqueMatch(html, TITLE_PATTERN, 'title tag');
  requireUniqueMatch(html, DESCRIPTION_PATTERN, 'meta description');
  locateContentRegion(html);
}
function patchMetadata(html, metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Metadata response must be an object.');
  if (Object.keys(metadata).some(k => !['titleTag','metaDescription'].includes(k))) throw new Error('Only titleTag and metaDescription are allowed.');
  const title = cleanText(metadata.titleTag, 'title tag', 60);
  const description = cleanText(metadata.metaDescription, 'meta description', 155);
  let out = replaceExactlyOne(html, TITLE_PATTERN, '<title>' + escapeHtml(title) + '</title>', 'title tag');
  out = replaceExactlyOne(out, DESCRIPTION_PATTERN, '<meta name="description" content="' + escapeHtml(description) + '">', 'meta description');
  return out;
}
function cleanContentText(value, field, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > max || /[<>]/.test(text)) throw new Error('Invalid ' + field + '.');
  return text;
}
function patchPage(html, update) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) throw new Error('Page update must be an object.');
  const allowed = ['titleTag','metaDescription','contentHeading','contentIntro','faqs'];
  if (Object.keys(update).some(k => !allowed.includes(k)) || allowed.some(k => !(k in update))) throw new Error('Unexpected page update schema.');
  if (!Array.isArray(update.faqs) || update.faqs.length !== 3) throw new Error('Exactly three FAQs are required.');
  const metadata = patchMetadata(html, { titleTag:update.titleTag, metaDescription:update.metaDescription });
  const heading = cleanContentText(update.contentHeading, 'content heading', 90);
  const intro = cleanContentText(update.contentIntro, 'content introduction', 350);
  const faqs = update.faqs.map((item, i) => {
    if (!item || typeof item !== 'object' || Object.keys(item).some(k => !['question','answer'].includes(k)) || !('question' in item) || !('answer' in item)) throw new Error('Invalid FAQ item ' + (i + 1) + '.');
    return { question:cleanContentText(item.question, 'FAQ question', 140), answer:cleanContentText(item.answer, 'FAQ answer', 520) };
  });
  const block = '<section class="auto-seo-content" aria-labelledby="auto-seo-content-heading"><h2 id="auto-seo-content-heading">' + escapeHtml(heading) + '</h2><p>' + escapeHtml(intro) + '</p>' + faqs.map(item => '<article><h3>' + escapeHtml(item.question) + '</h3><p>' + escapeHtml(item.answer) + '</p></article>').join('') + '</section>';
  const { start, end } = locateContentRegion(metadata);
  return metadata.slice(0, start) + '\n' + block + '\n' + metadata.slice(end);
}
function parseAiPageUpdate(raw) {
  let value = String(raw || '').trim().replace(/^\u0060\u0060\u0060(?:json)?/i, '').replace(/\u0060\u0060\u0060$/, '').trim();
  const parsed = JSON.parse(value);
  const keys = ['titleTag','metaDescription','contentHeading','contentIntro','faqs'];
  if (!parsed || Array.isArray(parsed) || Object.keys(parsed).length !== keys.length || Object.keys(parsed).some(k => !keys.includes(k))) throw new Error('AI returned an unexpected page update schema.');
  return parsed;
}
function stripHtml(value) {
  return String(value || '')
    .replace(/<!-- AUTO-SEO-CONTENT:START -->|<!-- AUTO-SEO-CONTENT:END -->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/\s+/g, ' ').trim();
}
function extractAutoSeoContent(html) {
  const value = String(html || '');
  const start = '<!-- AUTO-SEO-CONTENT:START -->';
  const end = '<!-- AUTO-SEO-CONTENT:END -->';
  const a = value.indexOf(start), b = value.indexOf(end);
  if (a < 0 || b < a) return '';
  return stripHtml(value.slice(a + start.length, b));
}
function normalizedWords(value) {
  return stripHtml(value).toLowerCase().normalize('NFKC')
    .replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter(word => word.length > 2);
}
function wordSimilarity(a, b) {
  const left = new Set(normalizedWords(a)), right = new Set(normalizedWords(b));
  if (!left.size || !right.size) return 0;
  let overlap = 0;
  for (const word of left) if (right.has(word)) overlap++;
  return overlap / (left.size + right.size - overlap);
}
function contentSegments(value) {
  return stripHtml(value).split(/[.!?]+/).map(part => part.trim()).filter(part => normalizedWords(part).length >= 6);
}
function hasDuplicateContent(candidateHtml, previousHtml = [], threshold = 0.82) {
  const candidate = extractAutoSeoContent(candidateHtml);
  if (!candidate) return false;
  const candidateNormalized = normalizedWords(candidate).join(' ');
  const candidateSegments = contentSegments(candidate);
  for (const previous of previousHtml) {
    const prior = extractAutoSeoContent(previous);
    if (!prior) continue;
    const priorNormalized = normalizedWords(prior).join(' ');
    if (candidateNormalized && candidateNormalized === priorNormalized) return true;
    if (wordSimilarity(candidate, prior) >= 0.86) return true;
    const priorSegments = contentSegments(prior);
    for (const segment of candidateSegments) {
      if (priorSegments.some(existing => wordSimilarity(segment, existing) >= threshold)) return true;
    }
  }
  return false;
}
function serializeAutoRunResult(results) {
  return JSON.stringify(Array.isArray(results) ? results : []);
}
function hasAllTargetsInResult(result, targets = TARGETS) {
  let rows = result;
  if (typeof rows === 'string') { try { rows = JSON.parse(rows); } catch { return false; } }
  if (!Array.isArray(rows)) return false;
  return targets.every(target => rows.some(row => row && row.path === target.path));
}
function validateProductionConfig(env = process.env) {
  if (String(env.SEO_AUTO_PUBLISH_METADATA || '').toLowerCase() !== 'true') throw new Error('Automatic metadata publishing is not enabled.');
  if (String(env.SEO_GITHUB_REPOSITORY || '').trim() !== REPOSITORY) throw new Error('SEO repository is not the approved AutoRevenue AI repository.');
  if (String(env.SEO_GITHUB_BRANCH || '').trim() !== BRANCH || String(env.RENDER_GIT_BRANCH || '').trim() !== BRANCH) throw new Error('Publishing is allowed only from the live main branch.');
  if (String(env.RENDER_SERVICE_ID || '').trim() !== 'srv-dbuhog4ipgvc738vd7dg' || String(env.IS_PULL_REQUEST || '').toLowerCase() === 'true') throw new Error('Publishing requires the production AutoRevenue AI Render service.');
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
async function readGithubFile(path, revision, config, fetchImpl) {
  const url = 'https://api.github.com/repos/' + config.repository + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  const response = await fetchImpl(url + '?ref=' + encodeURIComponent(revision), { headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
  if (!response.ok) throw new Error('GitHub source read failed with status ' + response.status + '.');
  const file = await response.json();
  if (!file?.content || !file?.sha) throw new Error('GitHub returned an invalid HTML source file.');
  return Buffer.from(file.content.replace(/\n/g, ''), 'base64').toString('utf8');
}
async function stageMetadata({ target, original, updated, config, db }) {
  if (updated === original) return { changed:false, path:target.path, targetUrl:target.url };
  const id = require('crypto').randomUUID();
  await db.query("INSERT INTO autorevenue_ai_seo_repo_executions (id,repository,branch,file_path,target_url,original_content,updated_content,status) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')", [id,config.repository,config.branch,target.path,target.url,original,updated]);
  return { changed:true, executionId:id, path:target.path, targetUrl:target.url, updatedContent:updated };
}
async function githubJson(fetchImpl,url,config,method='GET',body) {
  const response=await fetchImpl(url,{method,headers:{Authorization:'Bearer '+config.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response.ok) throw new Error('GitHub batch publish request failed with status '+response.status+'.');
  return response.json();
}
async function commitMetadataBatch({results,config,db,parentSha,fetchImpl=global.fetch}) {
  const changed=results.filter(row=>row.changed);
  if(!changed.length) return results;
  const api='https://api.github.com/repos/'+config.repository;
  const parent=await githubJson(fetchImpl,api+'/git/commits/'+parentSha,config);
  if (!parent.tree?.sha) throw new Error('GitHub did not return the source tree.');
  const tree=await githubJson(fetchImpl,api+'/git/trees',config,'POST',{base_tree:parent.tree.sha,tree:changed.map(row=>({path:row.path,mode:'100644',type:'blob',content:row.updatedContent}))});
  if(!tree.sha) throw new Error('GitHub did not create the combined SEO page tree.');
  const commit=await githubJson(fetchImpl,api+'/git/commits',config,'POST',{message:'AutoRevenue SEO Agent: publish validated updates to '+changed.length+' pages',tree:tree.sha,parents:[parentSha]});
  if(!commit.sha) throw new Error('GitHub did not create the combined SEO publish commit.');
  await githubJson(fetchImpl,api+'/git/refs/heads/'+encodeURIComponent(config.branch),config,'PATCH',{sha:commit.sha,force:false});
  for(const row of changed){await db.query("UPDATE autorevenue_ai_seo_repo_executions SET commit_sha=$1,status='committed',updated_at=now() WHERE id=$2",[commit.sha,row.executionId]);row.commitSha=commit.sha;delete row.updatedContent;}
  return results;
}
async function runAutoSeoMetadataCycle({ db, client, env = process.env, fetchImpl = global.fetch }) {
  const config = validateProductionConfig(env);
  const due = await db.query("SELECT status,started_at,completed_at,result FROM autorevenue_ai_seo_auto_runs ORDER BY started_at DESC LIMIT 1");
  const lastRun = due.rows[0];
  const lastRunAt = lastRun?.completed_at || lastRun?.started_at;
  const intervalDays = Math.max(1, Math.min(30, Number(env.SEO_AUTO_PUBLISH_INTERVAL_DAYS || 7)));
  const allCurrentTargetsWereProcessed = lastRun?.status === 'completed' && hasAllTargetsInResult(lastRun.result);
  if (allCurrentTargetsWereProcessed && lastRunAt && Date.now() - new Date(lastRunAt).getTime() < intervalDays * 24 * 60 * 60 * 1000) return { skipped: true, reason: 'publish_interval_not_due', intervalDays };
  const runId = require('crypto').randomUUID();
  await db.query("INSERT INTO autorevenue_ai_seo_auto_runs (id,status,started_at) VALUES ($1,'running',now())", [runId]);
  const results = [];
  try {
    const recent = await db.query("SELECT updated_content FROM autorevenue_ai_seo_repo_executions WHERE status='committed' AND created_at > now() - interval '180 days' ORDER BY created_at DESC LIMIT 250");
    const recentContent = (recent.rows || []).map(row => row.updated_content).filter(Boolean);
    const api = 'https://api.github.com/repos/' + config.repository;
    const ref = await githubJson(fetchImpl, api + '/git/ref/heads/' + encodeURIComponent(config.branch), config);
    const parentSha = ref.object?.sha;
    if (!parentSha) throw new Error('GitHub did not return the current production branch commit.');
    const sources = await Promise.all(TARGETS.map(async target => {
      const html = await readGithubFile(target.path, parentSha, config, fetchImpl);
      try {
        validatePageSource(html);
      } catch (error) {
        throw new Error(target.path + ': ' + error.message);
      }
      return [target.path, html];
    }));
    const currentPages = new Map(sources);
    const currentPageHtml = [...currentPages.values()];
    for (const target of TARGETS) {
      const current = currentPages.get(target.path);
      const prompt = [
        'You are the technical SEO metadata editor for AutoRevenue AI.',
        'Return only JSON with exactly titleTag, metaDescription, contentHeading, contentIntro, and faqs fields.',
        'faqs must contain exactly 3 objects, each with question and answer string fields. Keep answers accurate, useful, and grounded only in the supplied page content. Do not invent product capabilities, integrations, guarantees, customer results, prices, or policies.',
        'Add genuinely useful clarifications that do not merely repeat existing copy. Avoid keyword stuffing and sales hype. Each answer should be concise and helpful to a prospective customer.',
        'Write an accurate title tag of at most 60 characters and meta description of at most 155 characters.',
        'Do not invent claims, prices, guarantees, customer counts, rankings, or features.',
        'Preserve the page topic and brand. Make the wording specific, useful, and natural.',
        'Do not include HTML, markdown, or commentary.',
        'Avoid repeating any heading, introduction, FAQ question, or explanation from the existing page or recent published sections below. Add genuinely new information only; if no useful non-repetitive improvement exists, preserve the current wording.',
        'Recent published SEO sections to avoid repeating:',
        [...currentPageHtml, ...recentContent].slice(0, 14).map(extractAutoSeoContent).filter(Boolean).join('\n---\n').slice(0, 6000) || '(none recorded)',
        'Target URL: ' + target.url,
        'Current HTML (use only visible page content and current metadata as evidence):',
        current.slice(0, 18000)
      ].join('\n\n');
      const completion = await client.chat.completions.create({
        model: env.OPENAI_MODEL,
        response_format: { type: 'json_object' },
        max_completion_tokens: Math.min(1200, Number(env.AI_MAX_OUTPUT_TOKENS || 5000)),
        messages: [{ role: 'system', content: 'Produce conservative, evidence-grounded SEO metadata. Never claim a result or capability not supported by the page.' }, { role: 'user', content: prompt }]
      });
      const pageUpdate = parseAiPageUpdate(completion.choices?.[0]?.message?.content);
      const updatedHtml = patchPage(current, pageUpdate);
      if (hasDuplicateContent(updatedHtml, currentPageHtml.concat(recentContent))) {
        results.push({ changed:false, duplicate:true, skipped:true, reason:'similar_content_already_published', path:target.path, targetUrl:target.url });
        continue;
      }
      const published = await stageMetadata({ target, original:current, updated:updatedHtml, config, db });
      results.push(published);
      if (published.changed) recentContent.unshift(published.updatedContent);
    }
    await commitMetadataBatch({results,config,db,parentSha,fetchImpl});
    await db.query("UPDATE autorevenue_ai_seo_auto_runs SET status='completed',result=$2,completed_at=now() WHERE id=$1", [runId, serializeAutoRunResult(results)]);
    return { ok: true, runId, results };
  } catch (error) {
    await db.query("UPDATE autorevenue_ai_seo_auto_runs SET status='failed',error_message=$2,result=$3,completed_at=now() WHERE id=$1", [runId, String(error.message || 'SEO cycle failed').slice(0,500), serializeAutoRunResult(results)]);
    throw error;
  }
}
module.exports = { TARGETS, patchMetadata, patchPage, validateProductionConfig, parseAiMetadata, parseAiPageUpdate, hasAllTargetsInResult, serializeAutoRunResult, extractAutoSeoContent, wordSimilarity, hasDuplicateContent, runAutoSeoMetadataCycle };
