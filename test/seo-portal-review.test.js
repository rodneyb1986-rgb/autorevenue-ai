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

test('service checkout has a status region and closes the form before the FAQ',()=>{
 const html=script('seo-services.html');
 const form=html.match(/<form id="order-form"[^]*?<\/form>/)[0];
 assert.match(form,/<div id="status"[^>]*role="status"/);
 assert.doesNotMatch(form,/<section class="faq"/);
});
test('monitoring preserves the selected project and ignores stale requests',async()=>{
 const source=script('customer-portal.js');
 const fn=source.slice(source.indexOf('let monitoringRequest=0;'),source.indexOf("$('seo-monitor-project').addEventListener"));
 const project=id=>({dataset:{project:id},querySelector:()=>({textContent:id})});
 const select={value:'second',set innerHTML(v){this.value='first';}};
 const fields={'seo-monitor-project':select,'seo-projects':{querySelectorAll:()=>[project('first'),project('second')]},
 'seo-monitor-save':{},'seo-monitor-enabled':{},'seo-monitor-frequency':{}};
 const requests=[], resolvers=[];
 const run=vm.runInNewContext(fn+'\nloadMonitoringSettings',{ $:id=>fields[id],escapeHtml:v=>v,
  api:url=>{requests.push(url);return new Promise(resolve=>resolvers.push(resolve));},showMessage(){},encodeURIComponent,Date });
 const old=run();
 assert.equal(select.value,'second');assert.equal(fields['seo-monitor-save'].disabled,true);
 select.value='first';const fresh=run();
 resolvers[1]({schedule:{enabled:true,frequency_days:14}});await fresh;
 resolvers[0]({schedule:{enabled:false,frequency_days:7}});await old;
 assert.deepEqual(requests,['/api/customer/seo/projects/second/monitoring','/api/customer/seo/projects/first/monitoring']);
 assert.equal(fields['seo-monitor-enabled'].checked,true);assert.equal(fields['seo-monitor-frequency'].value,'14');
 assert.equal(fields['seo-monitor-save'].disabled,false);
});
