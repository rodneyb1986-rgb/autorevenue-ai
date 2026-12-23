'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {isStripeTestKey}=require('../lib/stripe-mode');
const m=require('../lib/seo-membership');
const validate=process.env.RENDER_SERVICE_NAME==='autorevenue-ai-2-0-test' &&
 process.env.RENDER_GIT_BRANCH==='autorevenue-ai-2.0-test' && Date.now()<Date.parse('2026-12-23T08:20:00Z');
test('temporary test service release checks',{skip:!validate,timeout:85000},async()=>{
 const audit=spawnSync('npm',['audit','--omit=dev','--json'],{encoding:'utf8',timeout:15000});
 const report=JSON.parse(audit.stdout||'{}');
 for(const [name,v] of Object.entries(report.vulnerabilities||{})){
  console.log('Release audit',name,v.severity,v.range,JSON.stringify(v.fixAvailable),v.via.map(x=>x.url||x).join(','));
 }
 console.log('Release audit totals',JSON.stringify(report.metadata?.vulnerabilities||report.error?.code));
 assert.ok(isStripeTestKey(process.env.STRIPE_SECRET_KEY,process.env.STRIPE_MODE));
 const stripe=new (require('stripe'))(process.env.STRIPE_SECRET_KEY,{maxNetworkRetries:0,timeout:8000});
 const {Client}=require('pg');
 const client=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='disable'?false:{rejectUnauthorized:false}});
 await client.connect();
 let clock;
 const once=key=>({idempotencyKey:'sandbox-cycle-'+process.env.RENDER_GIT_COMMIT+'-'+key});
 try {
  await client.query('SET search_path TO pg_temp, pg_catalog');
  await client.query(m.schema.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
  const db={query:client.query.bind(client),connect:async()=>({...db,release(){}})};
  const clocks=stripe.testHelpers.testClocks;
  clock=await clocks.create({frozen_time:1798009371,name:'SEO Super Agent monthly release QA'},once('clock'));
  assert.equal(clock.livemode,false);
  const customer=await stripe.customers.create({test_clock:clock.id,name:'Sandbox renewal QA',payment_method:'pm_card_visa',invoice_settings:{default_payment_method:'pm_card_visa'}},once('customer'));
  const email='renewal@example.invalid';
  await client.query('insert into pg_temp.seo_memberships(email,customer) values($1,$2)',[email,customer.id]);
  const config=m.checkout(email,customer.id,'https://example.invalid');
  const {product_data,...price}=config.line_items[0].price_data;
  const product=await stripe.products.create(product_data,once('product'));
  const sub=await stripe.subscriptions.create({customer:customer.id,metadata:config.metadata,items:[{price_data:{...price,product:product.id}}],expand:['latest_invoice']},once('sub'));
  assert.equal(sub.latest_invoice.amount_paid,45600);
  const sync=async type=>{
    await m.sync(db,stripe,{type,data:{object:{customer:customer.id,id:sub.id,subscription:sub.id}}});
    return m.read(db,email);
  };
  const first=await sync('invoice.paid');
  assert.equal(first.status,'active');
  async function advance(frozen_time){
    await clocks.advance(clock.id,{frozen_time});
    for(let i=0;i<24;i++){
      await new Promise(resolve=>setTimeout(resolve,1000));
      if((await clocks.retrieve(clock.id)).status==='ready')return;
    }
    throw Error('Clock timed out');
  }
  const end=sub.current_period_end||sub.items.data[0].current_period_end;
  await advance(end+60);
  await advance(end+7500);
  const updated=await stripe.subscriptions.retrieve(sub.id,{expand:['latest_invoice']});
  const invoice=updated.latest_invoice;
  console.log('Release cycle',invoice.billing_reason,invoice.amount_paid,invoice.status,updated.status);
  assert.notEqual(invoice.id,sub.latest_invoice.id);
  assert.equal(invoice.billing_reason,'subscription_cycle');
  assert.equal(invoice.amount_paid,45600);
  const second=await sync('invoice.paid');
  assert.ok(second.paid_until>first.paid_until);
  assert.equal(second.status,'active');
  await stripe.subscriptions.cancel(sub.id);
  assert.equal((await sync('customer.subscription.deleted')).status,'canceled');
  await stripe.products.update(product.id,{active:false});
  console.log('Release renewal and cancellation confirmed');
 }finally{
  await client.end();
  if(clock?.livemode===false)await stripe.testHelpers.testClocks.del(clock.id);
 }
});
