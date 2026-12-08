'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { masterAutomationEnabled, departmentPermission } = require('../lib/agent-permissions');

test('master automation switch defaults to enabled and can pause all agents', () => {
  assert.equal(masterAutomationEnabled({}), true);
  assert.equal(masterAutomationEnabled({ masterEnabled: true }), true);
  assert.equal(masterAutomationEnabled({ masterEnabled: false }), false);
});

test('department permissions enforce minimum level', () => {
  assert.deepEqual(departmentPermission({ departments: { content: 2 } }, 'content', 2), { allowed: true, level: 2, reason: 'allowed' });
  assert.deepEqual(departmentPermission({ departments: { content: 1 } }, 'content', 2), { allowed: false, level: 1, reason: 'below_level' });
  assert.deepEqual(departmentPermission({ departments: { content: 0 } }, 'content', 1), { allowed: false, level: 0, reason: 'below_level' });
});

test('master pause overrides department level', () => {
  assert.deepEqual(departmentPermission({ masterEnabled: false, departments: { revenue: 4 } }, 'revenue', 1), { allowed: false, level: 0, reason: 'master_paused' });
});

test('missing or invalid department levels fail closed', () => {
  assert.deepEqual(departmentPermission({}, 'email', 1), { allowed: false, level: 0, reason: 'below_level' });
  assert.deepEqual(departmentPermission({ departments: { email: 8 } }, 'email', 1), { allowed: false, level: 0, reason: 'invalid_level' });
  assert.deepEqual(departmentPermission({ departments: { email: 'nope' } }, 'email', 1), { allowed: false, level: 0, reason: 'invalid_level' });
});

test('rejects invalid minimum levels', () => {
  assert.throws(() => departmentPermission({ departments: { email: 2 } }, 'email', 5), /minimumLevel/);
});
