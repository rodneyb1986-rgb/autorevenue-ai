const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../lib/seo-membership');
const email='one@example.invalid';
const end='2030-01-01T00:00:00Z';
const row={email,trial_end:end};
test('trial ends at exact boundary, never falls back after cancellation',()=>{
  assert.equal(m.access(row,Date.parse(end)-1),'trial');
  assert.equal(m.access(row,Date.parse(end)),'inactive');
  for(const status of ['canceled','past_due','incomplete','unpaid'])
    assert.equal(m.access({...row,subscription:'sub',status},1),'inactive');
});
test('paid access ends on schedule even without a deletion webhook',()=>{
  const paid={subscription:'sub',status:'active',ending:true,paid_until:end};
  assert.equal(m.access(paid,1),'paid');
  assert.equal(m.access(paid,Date.parse(end)),'inactive');
});
test('explicit subscription checkout uses verified identity and exact USD monthly price',()=>{
  const c=m.checkout(email,'cus','https://example.invalid');
  assert.equal(c.customer,'cus');
  assert.equal(c.subscription_data.metadata.customerEmail,email);
  assert.equal(c.mode,'subscription');
  const price=c.line_items[0].price_data;
  assert.deepEqual([price.currency,price.unit_amount,price.recurring.interval],['usd',45600,'month']);
  assert.equal(c.subscription_data.trial_period_days,undefined);
});
const item={quantity:1,current_period_end:2000000000,price:{unit_amount:45600,currency:'usd',recurring:{interval:'month',interval_count:1}}};
const sub={id:'sub',customer:'cus',livemode:false,status:'active',items:{data:[item]},latest_invoice:{status:'paid'},metadata:{productKey:m.productKey,customerEmail:email}};
test('invalid price, incomplete payment and stale invoices cannot activate service',()=>{
  assert.equal(m.snapshot(sub).status,'active');
  assert.equal(m.snapshot({...sub,latest_invoice:{status:'open'}}).status,'past_due');
  assert.equal(m.snapshot({...sub,items:{data:[{...item,quantity:2}]}}).status,'invalid_price');
  assert.equal(m.snapshot({...sub,status:'incomplete'}).status,'incomplete');
});
test('renewal, payment failure, recovery, cancellation and replay recheck Stripe under lock',async()=>{
  const writes=[];
  const db={release(){},connect:async()=>db,query:async(sql,args)=>{
    if(sql.startsWith('UPDATE'))writes.push(args);
    return {rows:[{email,subscription:'sub'}]};
  }};
  let current=structuredClone(sub);
  const stripe={subscriptions:{retrieve:async()=>current}};
  const send=type=>m.sync(db,stripe,{type,data:{object:{id:'sub',customer:'cus',parent:{subscription_details:{subscription:'sub'}}}}});
  await send('invoice.paid');
  current.latest_invoice.status='open';
  await send('invoice.payment_failed');
  current.latest_invoice.status='paid';
  current.items.data[0].current_period_end+=86400;
  await send('invoice.payment_succeeded');
  current.status='canceled';
  await send('customer.subscription.deleted');
  await send('invoice.paid');
  current.metadata.customerEmail='other@example.invalid';
  await send('invoice.paid');
  assert.deepEqual(writes.map(x=>x[2]),['active','past_due','active','canceled','canceled']);
  assert.ok(writes[2][3]>writes[0][3]);
});
test('live checkout uses only the reviewed monthly price and rejects mismatched prices',()=>{
 const c=m.checkout(email,'cus','https://autorevenueai.com',true);
 assert.deepEqual(c.line_items,[{price:'price_1UpkHrBbyusbiQSexnDbU57J',quantity:1}]);
 const live=structuredClone(sub);
 live.livemode=true;
 assert.equal(m.snapshot(live).status,'invalid_price');
 live.items.data[0].price.id=c.line_items[0].price;
 assert.equal(m.snapshot(live).status,'active');
});
test('live Stripe checks accept the production service ID even after a rename and reject integration',()=>{
 const code=require('node:fs').readFileSync(require.resolve('../server'),'utf8');
 const fn=code.match(/function stripeKeyMatchesMode[^]*?\n\}/)[0];
 const verify=id=>require('node:vm').runInNewContext('('+fn+')',{process:{env:{RENDER_SERVICE_ID:id,RENDER_SERVICE_NAME:'renamed'}}});
 assert.equal(verify('srv-dbuhog4ipgvc738vd7dg')('sk_live_fixture','live'),true);
 assert.equal(verify('srv-dcf0n66tlv9c73c0hovg')('sk_live_fixture','live'),false);
 assert.equal(verify('srv-dbuhog4ipgvc738vd7dg')('sk_test_fixture','live'),false);
});
