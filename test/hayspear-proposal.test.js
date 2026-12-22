'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSeoProposal } = require('../lib/hayspear-admin');
const draft = { pageTitle: 'Loader adapter', metaDescription: 'Check the loader mount before ordering.' };
const json = JSON.stringify(draft);
function parse(content, finish_reason = 'stop', refusal = null) {
  return parseSeoProposal({ choices: [{ finish_reason, message: { content, refusal } }] });
}
test('accepts complete metadata', () => assert.deepEqual(parse(json), draft));
test('accepts fenced legacy metadata', () => assert.deepEqual(parse('```json\n' + json + '\n```'), draft));
for (const [name, content, reason, refusal] of [
  ['empty', ''], ['partial', '{"pageTitle":'], ['null', 'null'], ['array', '[]'],
  ['truncated', json, 'length'], ['filtered', json, 'content_filter'], ['refusal', json, 'stop', 'declined'],
  ['missing', '{}'], ['too long', JSON.stringify({...draft, metaDescription: 'x'.repeat(161)})],
  ['markup', JSON.stringify({...draft, pageTitle: '<b>Title</b>'})]
]) {
  test('rejects ' + name, () => assert.throws(() => parse(content, reason, refusal), error =>
    error instanceof Error && !(error instanceof SyntaxError) && !(error instanceof TypeError)));
}

const { catalogDraft, registerHayspearAdminRoutes } = require('../lib/hayspear-admin');
test('catalog draft preserves specifications and bounds both fields', () => {
  const item = { name: '7 ft Litter Bucket', sku: 'TEST-2010' };
  const draft = catalogDraft(item);
  assert.ok(draft.pageTitle.startsWith(item.name));
  assert.ok(draft.metaDescription.includes(item.sku));
  assert.equal(catalogDraft({ name: 'x'.repeat(160) }).metaDescription.length, 160);
  assert.throws(() => catalogDraft({name:'<script>'}));
});
test('2010 catalog preview uses authentication and only requests a proposal', async t => {
  const previous = process.env.HAYSPEAR_SEO_MANAGER_ADMIN_KEY;
  const url = process.env.HAYSPEAR_SEO_MANAGER_URL;
  process.env.HAYSPEAR_SEO_MANAGER_ADMIN_KEY = 'x'.repeat(32);
  delete process.env.HAYSPEAR_SEO_MANAGER_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.HAYSPEAR_SEO_MANAGER_ADMIN_KEY;
    else process.env.HAYSPEAR_SEO_MANAGER_ADMIN_KEY = previous;
    if (url !== undefined) process.env.HAYSPEAR_SEO_MANAGER_URL = url;
  });
  const routes = {}, requests = [];
  const requireAuth = () => {};
  registerHayspearAdminRoutes({ get() {}, post(path, ...handlers) { routes[path] = handlers; } },
    { requireAuth, getState: () => ({}), aiDailyBudget: () => 'budget', createBudgetedOpenAI: () => assert.fail('AI called') });
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push([options.method, new URL(url).pathname, options.body]);
    return { ok: true, json: async () => requests.length === 1
      ? { product: { id: 2010, name: '7 ft Litter Bucket', sku: 'TEST-2010' } }
      : { approvalToken: 'fixture' } };
  });
  const [auth, guard, handler] = routes['/api/hayspear/products/:id/proposal'];
  assert.equal(auth, requireAuth);
  assert.equal(guard({body:{}}, {}, () => assert.fail()), 'budget');
  const req = {params:{id:'2010'},body:{mode:'catalog'}};
  const res = {set(){return this},status(code){this.code=code;return this},json(value){this.value=value}};
  await guard(req, res, () => handler(req, res));
  assert.equal(res.code, 201);
  assert.equal(res.value.approvalToken, 'fixture');
  assert.deepEqual(requests.map(r=>r.slice(0,2)), [['GET','/api/bigcommerce/products/2010'],['POST','/api/bigcommerce/products/2010/seo-proposals']]);
  assert.deepEqual(Object.keys(JSON.parse(requests[1][2])).sort(), ['metaDescription','pageTitle']);
});
