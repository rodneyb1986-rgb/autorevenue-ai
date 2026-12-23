'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const script = name => fs.readFileSync(path.join(__dirname,'../public',name),'utf8');

test('OAuth refresh identifies revoked authorization without exposing the response',async t=>{
  t.mock.method(global,'fetch',async()=>new Response(JSON.stringify({error:'invalid_grant',error_description:'private'}),{status:400}));
  const {refreshAccessToken}=require('../lib/seo-google-oauth');
  await assert.rejects(refreshAccessToken({}),{message:'Google OAuth refresh failed (HTTP 400, invalid_grant). Reconnect Search Console.'});
});

function ui(){
  const fields = {};
  function getElementById(id){
    return fields[id] ||= {
      classList:{add(){},remove(){},toggle(key,state){this[key]=state;}},
      addEventListener(event,fn){this[event]=fn;},
      replaceChildren(...items){this.children=items;}
    };
  }
  return {document:{getElementById,createElement:()=>({})},fields};
}

test('title preview compares whole words and treats markup as text',()=>{
  const {document,fields}=ui();
  vm.runInNewContext(script('title-check.js'),{document});
  document.getElementById('page-title').value='Bales for sale <img>';
  document.getElementById('phrase').value='bale sale';
  fields['title-check'].submit({preventDefault(){}});
  assert.equal(fields.feedback.children[0].textContent,'Bales for sale <img>');
  assert.match(fields.feedback.children[1],/Missing words: bale\./);
});

for(const seoAccess of [false,true]){
  test('portal restricts pilot view for seoAccess='+seoAccess,async()=>{
    const {document,fields}=ui();
    const requests=[];
    vm.runInNewContext(script('pilot-history.js'),{
      document,location:{search:''},URLSearchParams,
      sessionStorage:{getItem:()=> 'fixture'},
      fetch:async url=>{
        requests.push(url);
        return {ok:true,json:async()=>({orders:[],subscriptions:[],seoAccess})};
      }
    });
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(fields['pilot-seo'].classList.hidden,!seoAccess);
    assert.equal(requests.includes('/api/customer/seo/dashboard'),seoAccess);
  });
}

for(const seoAccess of [true,false]){
 test('new portal limits the pilot history link to authorized users '+seoAccess,async()=>{
  const {document,fields}=ui();
  document.querySelectorAll=()=>[];
  vm.runInNewContext(script('customer-portal.js'),{
    document,location:{search:''},URLSearchParams,sessionStorage:{getItem:()=> 'fixture'},
    fetch:async()=>({ok:true,text:async()=>JSON.stringify({email:'qa@example.invalid',orders:[],subscriptions:[],seoAccess,access:'inactive'})})
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(fields['legacy-history'].hidden,!seoAccess);
 });
}
