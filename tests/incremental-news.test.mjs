import assert from "node:assert/strict";
import {test} from "node:test";
import {reconcileArticles,articleIdentity} from "../scripts/incremental-news.mjs";
const now="2026-11-25T00:00:00Z";
const raw={url:"https://example.com/a",title:"Article A",description:"original",category:"overseas",publishedAt:now};
const old={...raw,titleKo:"기사 제목",summaryKo:"한국어 요약 내용",reportUsefulness:"include"};
const fresh={...raw,url:"https://example.com/b",title:"Article B"};
const enrich=a=>({...a,titleKo:"신규 기사",summaryKo:"신규 기사 한국어 요약",reportUsefulness:"include"});
const run=(previous,candidates,opts={})=>reconcileArticles({previous,candidates,requiresAi:true,enrich,now,...opts});
test("reuse existing, retain missing, only translate new",async()=>{let calls=0;const r=await run([old,{...old,url:"https://example.com/missing"}],[raw,fresh],{enrich:a=>{calls++;return enrich(a)}});assert.equal(calls,1);assert.equal(r.articles.length,3);assert.deepEqual(r.articles.find(a=>a.url===old.url),old);});
test("changed content and failure preservation",async()=>{const changed={...raw,description:"new content"};const r=await run([old],[changed]);assert.equal(r.stats.aiProcessed,1);assert.equal(r.articles[0].description,"new content");const f=await run([old],[changed],{enrich:()=>({...changed,translationFailed:true})});assert.deepEqual(f.articles,[old]);assert.equal(f.stats.failed,1);});
test("rejected cache, changed content retry",async()=>{const a=await run([], [raw],{enrich:x=>({...enrich(x),reportUsefulness:"exclude"})});assert.equal(a.articles.length,0);const b=await run([], [raw],{rejected:a.rejected,enrich:()=>{throw Error("must not call")}});assert.equal(b.stats.aiProcessed,0);const c=await run([], [{...raw,description:"updated"}],{rejected:a.rejected});assert.equal(c.stats.aiProcessed,1);});
test("tracking URL, weaker source, domestic",async()=>{assert.equal(articleIdentity({...raw,url:raw.url+"?utm_source=x#here"}),articleIdentity(raw));const richer={...old,cleanText:"complete article body"};const r=await run([richer],[raw]);assert.deepEqual(r.articles,[richer]);assert.equal(r.stats.aiProcessed,0);const d=await run([], [{...raw,category:"domestic"}],{requiresAi:false,enrich:()=>{throw Error("no AI")}});assert.equal(d.articles.length,1);});

import {extractPublishedAt} from "../scripts/collect-news.mjs";
test("publication date never falls back to modified date or generic time",()=>{
  assert.equal(extractPublishedAt('<meta property="article:modified_time" content="2026-11-25T00:00:00Z"><time datetime="2026-11-25"></time>').publishedAt,"");
  assert.equal(extractPublishedAt('<meta property="article:modified_time" content="2026-11-25"><script type="application/ld+json">{"datePublished":"2024-01-02"}</script>').publishedAt,"2024-01-02T00:00:00.000Z");
  assert.equal(extractPublishedAt("", "2026-11-24").publishedDateSource,"rss");
});
test("pending translations persist and can be retried off-feed",async()=>{
  const first=await run([], [fresh],{enrich:()=>({translationFailed:true})});
  assert.equal(first.pending.length,1);assert.equal(first.articles.length,0);
  const second=await run([],first.pending,{pending:first.pending});
  assert.equal(second.articles.length,1);assert.equal(second.pending.length,0);
  assert.equal(second.articles[0].firstSeenAt,now);
});
test("correct legacy publication dates without AI, preserve trusted dates",async()=>{
  const trusted={...raw,publishedAt:"2026-11-20T00:00:00Z",publishedDateSource:"publisher"};
  const revised=await run([old],[trusted]);assert.equal(revised.stats.aiProcessed,0);assert.equal(revised.articles[0].publishedAt,trusted.publishedAt);
  const later=await run(revised.articles,[{...trusted,publishedAt:now}]);assert.equal(later.articles[0].publishedAt,trusted.publishedAt);
});

test("publisher date has priority over re-indexed RSS date",async()=>{
 const trusted={...old,publishedAt:"2026-11-20T00:00:00Z",publishedDateSource:"publisher"};
 const r=await run([trusted],[{...raw,publishedDateSource:"rss"}]);
 assert.equal(r.articles[0].publishedAt,trusted.publishedAt);
 assert.equal(r.articles[0].publishedDateSource,"publisher");
});
test("unverified direct date is removed instead of being shown as recent",async()=>{
 const r=await run([old],[{...raw,publishedAt:"",publishedDateSource:"unknown"}]);
 assert.equal(r.articles[0].publishedAt,"");
});

import {createRssRequester} from "../scripts/rss-request.mjs";
test("RSS 429 retries and honors Retry-After",async()=>{
 let t=0,calls=0;const times=[];
 const req=createRssRequester({now:()=>t,sleep:async ms=>{t+=ms},random:()=>0,fetchImpl:async()=>{times.push(t);return ++calls===1?new Response("",{status:429,headers:{"Retry-After":"15"}}):new Response("<rss/>");}});
 const r=await req("https://example.com/rss");assert.equal(r.retries,1);assert.equal(r.rateLimits,1);assert.equal(r.text,"<rss/>");assert.equal(times[1]-times[0],15000);
});
test("RSS requests share spacing and non-429 errors are not retried",async()=>{
 let t=0,calls=0;const times=[];
 const req=createRssRequester({now:()=>t,sleep:async ms=>{t+=ms},random:()=>0,fetchImpl:async()=>{calls++;times.push(t);return new Response("",{status:404});}});
 const r=await Promise.allSettled([req("a"),req("b")]);assert.equal(calls,2);assert.ok(times[1]-times[0]>=1000);assert.ok(r.every(x=>x.status==="rejected"&&x.reason.status===404));
});
test("RSS retry attempts are bounded",async()=>{
 let t=0,calls=0;
 const req=createRssRequester({now:()=>t,sleep:async ms=>{t+=ms},random:()=>0,fetchImpl:async()=>{calls++;return new Response("",{status:429});}});
 await assert.rejects(req("a"),e=>e.status===429&&e.retries===3);assert.equal(calls,4);
});
