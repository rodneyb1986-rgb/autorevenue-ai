const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const js = fs.readFileSync(path.join(__dirname,'../public/customer-portal.js'),'utf8');
const html = fs.readFileSync(path.join(__dirname,'../public/customer-portal.html'),'utf8');
function setup(search) {
  const calls = [], elements = new Map(), history = [], sessions = new Map();
  const el = id => {
    if (!elements.has(id)) {
      const classes = new Set(id === 'confirm-signin' || id === 'request-message' ? ['hidden'] : []);
      elements.set(id,{disabled:false,textContent:'',handlers:{},
        classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)},
        addEventListener(type,fn){this.handlers[type]=fn}});
    }
    return elements.get(id);
  };
  let reply;
  const pending = new Promise(resolve=>{reply=resolve});
  vm.runInNewContext(js,{
    document:{getElementById:el,querySelectorAll:()=>[]},
    location:{search,pathname:'/customer-portal.html'},
    sessionStorage:{getItem:k=>sessions.get(k),setItem:(k,v)=>sessions.set(k,v),removeItem:k=>sessions.delete(k)},
    history:{replaceState:(...a)=>history.push(a)},
    URLSearchParams,
    fetch:(url,options)=>{calls.push({url,options});return pending}
  });
  return {el,calls,history,reply,sessions};
}
test('landing on email link does not redeem it and scrubs the URL',()=>{
  const s=setup('?token=fixture');
  assert.equal(s.calls.length,0);
  assert.equal(s.history[0][2],'/customer-portal.html');
  assert.equal(s.el('request-form').classList.contains('hidden'),true);
  assert.equal(s.el('confirm-signin').classList.contains('hidden'),false);
  assert.match(html,/id="confirm-signin-button"[^>]*type="button"/);
});
test('explicit click alone redeems link, prevents duplicate requests, and allows recovery',async()=>{
  const s=setup('?token=fixture');
  const b=s.el('confirm-signin-button');
  const one=b.handlers.click();
  await b.handlers.click();
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].url,'/api/customer/verify-link');
  assert.deepEqual(JSON.parse(s.calls[0].options.body),{token:'fixture'});
  s.reply({ok:false,status:400,text:async()=>JSON.stringify({error:'This sign-in link is invalid or expired.'})});
  await one;
  assert.equal(s.el('request-form').classList.contains('hidden'),false);
  assert.equal(s.el('confirm-signin').classList.contains('hidden'),true);
  assert.match(s.el('request-message').textContent,/Request a new secure link/);
});
test('normal sign-in form is unaffected',()=>{
  const s=setup('');
  assert.equal(s.calls.length,0);
  assert.equal(s.el('request-form').classList.contains('hidden'),false);
  assert.equal(s.el('confirm-signin').classList.contains('hidden'),true);
});
