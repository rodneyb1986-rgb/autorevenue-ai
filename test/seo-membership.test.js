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
const validCoupon={id:m.foundingCoupon,livemode:true,valid:true,currency:'usd',amount_off:20700,
 duration:'repeating',duration_in_months:3,max_redemptions:5,times_redeemed:0};
test('founding price requires explicit initial and renewal terms',()=>{
 const terms={offer:'founding',confirmMonthlyUsd:249,confirmRenewalUsd:456,confirmDiscountMonths:3};
 assert.equal(m.confirmedOffer(terms),'founding');
 for(const key of ['confirmMonthlyUsd','confirmRenewalUsd','confirmDiscountMonths']){
   assert.equal(m.confirmedOffer({...terms,[key]:undefined}),null);
 }
 assert.equal(m.confirmedOffer({offer:'standard',confirmMonthlyUsd:456}),'standard');
 assert.equal(m.confirmedOffer({offer:'founding',confirmMonthlyUsd:456}),null);
 assert.equal(m.confirmedOffer({confirmMonthlyUsd:249}),null);
});
test('coupon configuration rejects unavailable, altered, and wrong-mode discounts',()=>{
 assert.equal(m.validateFoundingCoupon(validCoupon,true),true);
 for(const changes of [{times_redeemed:5},{duration_in_months:1},{amount_off:1},{max_redemptions:6},
  {valid:false},{currency:'eur'},{livemode:false},{duration:'forever'},{times_redeemed:undefined}]){
  assert.equal(m.validateFoundingCoupon({...validCoupon,...changes},true),false);
 }
});
function upgradeFixture(row={},coupon=validCoupon){
 const actions=[],session={id:'cs',status:'open',url:'https://example.invalid/checkout',amount_total:24900,currency:'usd'};
 const db={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return {rows:[{email,customer:'cus',...row}]};if(sql.startsWith('UPDATE'))actions.push(['update',args]);return{rows:[]};},release(){}};
 const pool={connect:async()=>db};
 const stripe={coupons:{retrieve:async()=>coupon},checkout:{sessions:{
  create:async(data,options)=>{actions.push(['create',data,options]);return session;},
  retrieve:async id=>({id,status:'open',currency:'usd',amount_total:45600,url:'https://example.invalid/old'}),
  expire:async id=>{actions.push(['expire',id]);}
 }}};
 return {pool,stripe,actions,session};
}
test('discount keeps the reviewed base rate and explicit discounted total',async()=>{
 const {pool,stripe,actions}=upgradeFixture();
 assert.equal(await m.upgrade(pool,stripe,email,'https://example.invalid',true,'founding'),'https://example.invalid/checkout');
 const payload=actions[0][1];
 assert.deepEqual(payload.discounts,[{coupon:m.foundingCoupon}]);
 assert.equal(payload.line_items[0].price,'price_1UpkHrBbyusbiQSexnDbU57J');
 assert.equal(payload.subscription_data.metadata.offer,'founding');
 assert.equal(actions[1][0],'update');
});
test('discount sold out or returning subscriber does not start any checkout',async()=>{
 for(const [row,coupon] of [[{}, {...validCoupon,times_redeemed:5}],[{subscription:'sub_old',status:'canceled'},validCoupon]]){
   const {pool,stripe,actions}=upgradeFixture(row,coupon);
   await assert.rejects(m.upgrade(pool,stripe,email,'https://example.invalid',true,'founding'),m.OfferUnavailable);
   assert.equal(actions.length,0);
 }
});
test('never redirects to a full-price checkout on a founding confirmation',async()=>{
 const {pool,stripe,actions,session}=upgradeFixture();
 session.amount_total=45600;
 await assert.rejects(m.upgrade(pool,stripe,email,'https://example.invalid',true,'founding'),m.OfferUnavailable);
 assert.deepEqual(actions.map(a=>a[0]),['create','expire']);
});
test('switching offers expires a previous incompatible session before checkout',async()=>{
 const {pool,stripe,actions}=upgradeFixture({checkout:'cs_previous'});
 await m.upgrade(pool,stripe,email,'https://example.invalid',true,'founding');
 assert.deepEqual(actions.map(a=>a[0]),['expire','create','update']);
});
test('retry returns only a session with the same offer and amount',async()=>{
 const {pool,stripe,actions}=upgradeFixture({checkout:'cs_previous'});
 stripe.checkout.sessions.retrieve=async()=>({id:'cs_previous',status:'open',currency:'usd',amount_total:24900,metadata:{offer:'founding'},url:'https://example.invalid/retry'});
 assert.equal(await m.upgrade(pool,stripe,email,'https://example.invalid',true,'founding'),'https://example.invalid/retry');
 assert.equal(actions.length,0);
});
