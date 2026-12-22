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
