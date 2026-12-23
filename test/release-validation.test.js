'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');

test('Google auth transport loads the patched UUID dependency and generates request IDs',()=>{
  const googleRequire=createRequire(require.resolve('google-auth-library'));
  const transportRequire=createRequire(googleRequire.resolve('gaxios'));
  const {OAuth2Client}=require('google-auth-library');
  assert.ok(new OAuth2Client().transporter);
  const uuid=transportRequire('uuid');
  const id=uuid.v4();
  assert.ok(uuid.validate(id));
  assert.equal(uuid.version(id),4);
  const [major,minor,patch]=transportRequire('uuid/package.json').version.split('.').map(Number);
  assert.ok(major>11 || major===11 && (minor>1 || minor===1 && patch>=1));
});
