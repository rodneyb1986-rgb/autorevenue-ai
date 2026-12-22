'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getAgentSpec, validateAgentOutput } = require('../lib/specialist-agents');

test('specialist registry defines every scheduled specialist with minimum levels', () => {
  for (const key of ['seo','content','social','leads','revenue','email']) {
    assert.ok(getAgentSpec(key)?.label);
    assert.ok(getAgentSpec(key).minimumLevel >= 1);
  }
  assert.equal(getAgentSpec('unknown'), null);
});

test('agent output validator accepts structured drafts and actions', () => {
  const result = validateAgentOutput({
    title:'Launch plan',
    summary:'A short, evidence-aware plan.',
    deliverables:[{title:'Draft post',format:'Social post',body:'A useful draft.'}],
    nextActions:[{action:'Review the draft',reason:'Owner review is required',successMetric:'Owner approval recorded'}],
    assumptions:['Audience details need verification.'],
    limitations:['No external account was accessed.']
  });
  assert.equal(result.deliverables.length,1);
  assert.equal(result.nextActions.length,1);
});

test('agent output validator rejects incomplete or oversized structure', () => {
  assert.throws(()=>validateAgentOutput({}),/deliverables/);
  assert.throws(()=>validateAgentOutput({title:'x',summary:'y',deliverables:[],nextActions:[]}),/1 to 5 deliverables/);
  assert.throws(()=>validateAgentOutput({title:'x',summary:'y',deliverables:[{title:'x',body:'y'}],nextActions:[]}),/1 to 5 next actions/);
});
