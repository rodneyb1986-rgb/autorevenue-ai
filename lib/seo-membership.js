'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');
const context = new AsyncLocalStorage();
const productKey = 'autorevenue-seo-super-agent-456-month';
const schema = `CREATE TABLE IF NOT EXISTS seo_memberships (
 email text PRIMARY KEY, trial_end timestamptz,
 customer text UNIQUE, subscription text UNIQUE, status text,
 paid_until timestamptz, ending boolean DEFAULT false, checkout text,
 started_at bigint DEFAULT 0)`;
const id = value => value?.id || value;
function access(row, now = Date.now()) {
  if (row?.status === 'active' && Date.parse(row.paid_until) > now) return 'paid';
  if (!row?.subscription && Date.parse(row?.trial_end) > now) return 'trial';
  return 'inactive';
}
async function read(db,email) {
  return (await db.query('SELECT * FROM seo_memberships WHERE email=$1',[email])).rows[0];
}
async function register(db,email,eligible) {
  await db.query(`INSERT INTO seo_memberships(email,trial_end)
    VALUES ($1,CASE WHEN $2 THEN now()+interval '336 hours' END)
    ON CONFLICT(email) DO NOTHING`,[email,eligible]);
}
const productionPrice='price_1UpkHrBbyusbiQSexnDbU57J';
const foundingCoupon='autorevenue-founding-249-v1';
const standardOffer='standard', foundingOffer='founding';
const foundingTerms={monthlyUsd:249,renewalUsd:456,months:3,maxRedemptions:5};
function confirmedOffer(body) {
  if(body?.offer===foundingOffer && body.confirmMonthlyUsd===249 &&
     body.confirmRenewalUsd===456 && body.confirmDiscountMonths===3) return foundingOffer;
  if((body?.offer===standardOffer || body?.offer===undefined) && body.confirmMonthlyUsd===456) return standardOffer;
  return null;
}
function validateFoundingCoupon(coupon,live) {
  return coupon?.id===foundingCoupon && coupon.livemode===live && coupon.valid===true &&
    coupon.currency==='usd' && coupon.amount_off===20700 && coupon.duration==='repeating' &&
    coupon.duration_in_months===3 && coupon.max_redemptions===5 &&
    Number.isInteger(coupon.times_redeemed) && coupon.times_redeemed>=0 && coupon.times_redeemed<5;
}
class OfferUnavailable extends Error {
  constructor(){super('The founding offer is unavailable. No payment has been made. Choose the regular $456/month plan only if you want to.');}
}
function checkout(email,customer,origin,live=false,offer=standardOffer) {
  const metadata={customerEmail:email,productKey,productName:'SEO Super Agent',seoTier:'super_agent',offer};
  return {customer,mode:'subscription',metadata,subscription_data:{metadata},
    ...(offer===foundingOffer?{discounts:[{coupon:foundingCoupon}]}:{}),
    line_items:live?[{price:productionPrice,quantity:1}]:[{quantity:1,price_data:{currency:'usd',unit_amount:45600,
      product_data:{name:metadata.productName},recurring:{interval:'month'}}}],
    success_url:origin+'/customer-portal.html?upgrade=success',
    cancel_url:origin+'/customer-portal.html?upgrade=cancelled'};
}
async function locked(pool,email,fn) {
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const row=(await db.query('SELECT * FROM seo_memberships WHERE email=$1 FOR UPDATE',[email])).rows[0];
    const result=await fn(db,row);
    await db.query('COMMIT');
    return result;
  } catch(e) {await db.query('ROLLBACK');throw e;}
  finally {db.release();}
}
async function upgrade(pool,stripe,email,origin,live=false,offer=standardOffer) {
  return locked(pool,email,async(db,row)=>{
    if(!row || (row.subscription && !['canceled','incomplete_expired'].includes(row.status))) return null;
    if(offer===foundingOffer) {
      if(row.subscription) throw new OfferUnavailable();
      const coupon=await stripe.coupons.retrieve(foundingCoupon);
      if(!validateFoundingCoupon(coupon,live)) throw new OfferUnavailable();
    }
    if(row.checkout) {
      const previous=await stripe.checkout.sessions.retrieve(row.checkout);
      if(previous.status==='open') {
        const sameOffer=(previous.metadata?.offer||standardOffer)===offer;
        const expectedTotal=offer===foundingOffer?24900:45600;
        if(sameOffer && previous.amount_total===expectedTotal && previous.currency==='usd')return previous.url;
        // Never reuse a session showing different terms; expire it before creating another.
        await stripe.checkout.sessions.expire(previous.id);
      } else if(previous.status!=='expired') return null;
    }
    const customer=row.customer || (await stripe.customers.create({email},{
      idempotencyKey:'seo-customer-'+require('node:crypto').createHash('sha256').update(email).digest('hex')
    })).id;
    const session=await stripe.checkout.sessions.create(checkout(email,customer,origin,live,offer),
      {idempotencyKey:['seo',customer,row.checkout||row.subscription||'first',offer].join('-')});
    const expectedTotal=offer===foundingOffer?24900:45600;
    if(session.amount_total!==expectedTotal || session.currency!=='usd'){
      // A customer must never be redirected to terms different from the confirmed offer.
      if(session.status==='open')await stripe.checkout.sessions.expire(session.id);
      throw new OfferUnavailable();
    }
    await db.query('UPDATE seo_memberships SET customer=$2,checkout=$3 WHERE email=$1',[email,customer,session.id]);
    return session.url;
  });
}
function snapshot(sub) {
  const item=sub.items?.data?.[0], price=item?.price;
  const invoice=sub.latest_invoice;
  const valid=sub.items?.data?.length===1 && item.quantity===1 && price?.unit_amount===45600 &&
    (!sub.livemode||price.id===productionPrice) && price.currency==='usd' && price.recurring?.interval==='month' && price.recurring.interval_count===1;
  const status=sub.status!=='active'?sub.status:
    !valid?'invalid_price':invoice?.status==='paid'?'active':'past_due';
  return {status,end:new Date((sub.current_period_end||item?.current_period_end||0)*1000)};
}
async function sync(pool,stripe,event) {
  const obj=event.data.object;
  const subId=event.type.startsWith('customer.subscription.')?obj.id:
    id(obj.subscription||obj.parent?.subscription_details?.subscription);
  if(!subId || !obj.customer) return false;
  const customer=id(obj.customer);
  const email=(await pool.query('SELECT email FROM seo_memberships WHERE customer=$1',[customer])).rows[0]?.email;
  if(!email) return false;
  return locked(pool,email,async(db,row)=>{
    // Re-read Stripe under the tenant lock so late deliveries cannot undo a cancellation.
    const sub=await stripe.subscriptions.retrieve(subId,{expand:['latest_invoice']});
    if(sub.livemode!==(event.livemode===true) || id(sub.customer)!==customer || sub.metadata?.customerEmail!==email ||
       sub.metadata.productKey!==productKey) return true;
    if(row.subscription!==sub.id && row.subscription &&
       (Number(row.started_at)>=sub.created || !['canceled','incomplete_expired'].includes(row.status))) return true;
    const {status,end}=snapshot(sub);
    await db.query(`UPDATE seo_memberships SET subscription=$2,status=$3,paid_until=$4,
      ending=$5,started_at=$6,checkout=NULL WHERE email=$1`,
      [email,sub.id,status,end,!!sub.cancel_at_period_end,sub.created]);
    return true;
  });
}
module.exports={context,schema,productKey,access,read,register,upgrade,checkout,snapshot,sync,confirmedOffer,foundingCoupon,foundingTerms,foundingOffer,standardOffer,validateFoundingCoupon,OfferUnavailable};
