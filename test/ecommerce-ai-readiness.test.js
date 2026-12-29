'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {evaluateProductPage,summarizeReadiness,CHECKS}=require('../lib/ecommerce-ai-readiness');
const {analyzeHtml,parseRobotsRules,robotsAllows}=require('../lib/seo-crawler');
const origin='https://example.com';
const product={ '@type':'Product', name:'Loader adapter', description:'Model-specific adapter', sku:'LA-1', additionalProperty:{'@type':'PropertyValue',name:'Fitment',value:'Example 100'}, offers:{'@type':'Offer',price:'499.00',priceCurrency:'USD',availability:'https://schema.org/InStock',shippingDetails:{'@type':'OfferShippingDetails',shippingDestination:{addressCountry:'US'},shippingRate:{value:'75',currency:'USD'}}}};
const html = data=>'<html><head><script type="application/ld+json">'+JSON.stringify(data)+'</script></head><body><h1>Product</h1></body></html>';
function page(markup,path='/product',status=200,headers={}) {
  const p=analyzeHtml(markup,origin+path,status,headers);
  p.ecommerceAi=evaluateProductPage(markup,p);
  return p;
}
const summarize=(pages, robotsState='available', robotsText='User-agent: *\nAllow: /')=>summarizeReadiness(pages,{origin,robotsState,robotsText,parseRobotsRules,robotsAllows});
test('complete product passes all six static evidence checks',()=>{
  const p=page(html(product));
  const r=summarize([p]);
  assert.equal(r.productPages,1);
  assert.equal(r.productEntities,1);
  assert.equal(r.categories.length,6);
  assert.ok(r.categories.every(c=>c.present===1));
  assert.equal(r.findingsCount,0);
  assert.match(p.ecommerceAi.checks.specifications.evidence,/LA-1/);
  assert.match(p.ecommerceAi.checks.pricing.evidence,/USD 499/);
  assert.match(r.methodology,/not requests made as those bots/);
});
test('missing shipping, availability and currency do not become passes',()=>{
  const p=page(html({...product,offers:{'@type':'Offer',price:'25'}}));
  const r=summarize([p]);
  for(const key of ['pricing','availability','shipping']) assert.equal(p.ecommerceAi.checks[key].status,'not_observed');
  assert.equal(r.findingsCount,3);
  assert.equal(r.findings[0].priority,'High');
});
test('JSON-LD graph references and real zero prices resolve',()=>{
  const p=page(html({'@graph':[{...product,offers:{'@id':'#offer'}},{...product.offers,'@id':'#offer',price:0}]}));
  assert.equal(p.ecommerceAi.checks.pricing.status,'present');
  assert.equal(p.ecommerceAi.checks.shipping.status,'present');
});
test('variant offers are not marked complete if one item lacks price',()=>{
  const p=page(html([product,{...product,sku:'LA-2',offers:{'@type':'Offer',availability:'OutOfStock'}}]));
  assert.equal(p.ecommerceAi.products,2);
  assert.equal(p.ecommerceAi.checks.pricing.status,'partial');
});
test('ordinary content, error responses and empty samples are not product pages',()=>{
  const p=page('<html><h1>About us</h1></html>','/about');
  const error=page(html(product),'/error',404);
  const r=summarize([p,error]);
  assert.equal(r.pagesAssessed,1);
  assert.equal(r.productPages,0);
  assert.equal(r.findingsCount,0);
});
test('possible product page reports absent schema, unknown facts and unverified shipping link',()=>{
  const p=page('<meta content="product" property="og:type"><a href="/shipping">Shipping</a><script type="application/ld+json">{bad}</script>');
  assert.equal(p.ecommerceAi.kind,'possible_product_page');
  assert.equal(p.ecommerceAi.checks.structuredData.status,'not_observed');
  assert.equal(p.ecommerceAi.checks.pricing.status,'unknown');
  assert.equal(p.ecommerceAi.checks.shipping.status,'partial');
});
test('robot path exclusions, specific crawler groups and noindex are accurately separated',()=>{
  const p=page('<meta name="robots" content="noindex">'+html(product),'/product?q=1');
  const r=summarize([p],'available','User-agent: *\nAllow: /\nUser-agent: OAI-SearchBot\nDisallow: /product?q=');
  assert.equal(r.crawlerPolicies.find(c=>c.agent==='OAI-SearchBot').blocked,1);
  assert.equal(r.crawlerPolicies.find(c=>c.agent==='Googlebot').allowed,1);
  assert.match(p.ecommerceAi.checks.crawlerAccess.evidence,/Noindex/);
  assert.equal(p.ecommerceAi.checks.crawlerAccess.status,'partial');
});
test('robots failure is unknown, not an allowed policy',()=>{
  const p=page(html(product));
  const r=summarize([p],'unknown','');
  assert.ok(r.crawlerPolicies.every(c=>c.unknown===1&&c.allowed===0));
  assert.equal(p.ecommerceAi.checks.crawlerAccess.status,'unknown');
});
test('a 404 robots file is distinguished from unavailable robot policy',()=>{
  const p=page(html(product));
  const r=summarize([p],'not_found','');
  assert.ok(r.crawlerPolicies.every(c=>c.allowed===1));
  assert.equal(r.robotsState,'not_found');
});
test('findings are bounded but category totals cover all sampled pages',()=>{
  const sample=Array.from({length:30},(_,i)=>page('<meta property="og:type" content="product">','/p'+i));
  const r=summarize(sample,'unknown','');
  assert.equal(r.findings.length,40);
  assert.equal(r.findingsCount,30*Object.keys(CHECKS).length);
  for(const c of r.categories) assert.equal(c.present+c.partial+c.not_observed+c.unknown,30);
});
test('malformed and heavily nested JSON-LD does not crash or claim a complete sample',()=>{
  let nested={...product};
  for(let i=0;i<40;i++) nested={child:nested};
  const p=page('<meta property="og:type" content="product">'+html(nested));
  assert.equal(p.ecommerceAi.kind,'possible_product_page');
  assert.equal(p.ecommerceAi.checks.structuredData.status,'not_observed');
});
test('customer portal report renders findings as escaped text and supports legacy reports',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../public/customer-portal.js'),'utf8');
  const start=source.indexOf('function renderEcommerceAiReadiness(audit)');
  const end=source.indexOf('function renderCustomerSeoReports(',start);
  assert.ok(start>=0&&end>start);
  const escapeHtml=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const render=vm.runInNewContext(source.slice(start,end)+'\nrenderEcommerceAiReadiness',{escapeHtml});
  assert.match(render({}),/Run a new technical audit/);
  const data=summarize([page(html({...product,offers:undefined}))]);
  data.findings[0].evidence='<img src=x onerror=alert(1)>';
  const markup=render({ecommerceAiReadiness:data});
  assert.match(markup,/Ecommerce AI Readiness/);
  assert.match(markup,/Price and currency/);
  assert.match(markup,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(markup,/<img src=x onerror/);
});
test('existing crawl saves readiness and honors its own crawler exclusions without extra AI calls',async t=>{
  const {EventEmitter}=require('node:events');
  const https=require('node:https'),dns=require('node:dns').promises;
  const {crawlWebsite}=require('../lib/seo-crawler');
  const requested=[];
  t.mock.method(dns,'lookup',async()=>[{address:'8.8.8.8',family:4}]);
  t.mock.method(https,'request',(url,options,cb)=>{
    requested.push(String(url));
    assert.match(options.headers['user-agent'],/AutoRevenueSEOAudit/);
    const request=new EventEmitter();
    request.end=()=>queueMicrotask(()=>{
      const response=new EventEmitter();
      response.resume=()=>{};
      const path=url.pathname;
      let body='';
      response.statusCode=200;
      response.headers={'content-type':'text/html'};
      if(path==='/robots.txt'){
        body='User-agent: AutoRevenueSEOAudit\nDisallow: /hidden\nUser-agent: OAI-SearchBot\nDisallow: /product';
        response.headers['content-type']='text/plain';
      }else if(path==='/'){body='<a href="/product">Product</a><a href="/hidden">Hidden</a>';}
      else if(path==='/product'){body=html(product);}
      else {response.statusCode=404;response.headers['content-type']='text/plain';}
      cb(response);
      response.emit('data',Buffer.from(body));
      response.emit('end');
    });
    request.destroy=error=>request.emit('error',error);
    return request;
  });
  const audit=await crawlWebsite(origin);
  assert.equal(audit.ecommerceAiReadiness.productPages,1);
  assert.equal(audit.ecommerceAiReadiness.crawlerPolicies.find(c=>c.agent==='OAI-SearchBot').blocked,1);
  assert.equal(audit.crawlDiagnostics.robotsBlocked,1);
  assert.ok(!requested.includes(origin+'/hidden'));
  assert.equal(requested.filter(x=>x===origin+'/product').length,1);
  assert.equal(audit.pages.find(p=>p.url===origin+'/product').ecommerceAi.checks.pricing.status,'present');
});
