import test from 'node:test';
import assert from 'node:assert/strict';

// Import after installing the fake transport: no network dependency.
const urls=[];
const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>{
  urls.push(new URL(url));
  const items=Array.from({length:100},(_,i)=>`<item><title>한화 건설 사업 ${i}</title><link>https://example.com/article/${i}</link><pubDate>${new Date(Date.now()-(100-i)*60000).toUTCString()}</pubDate><source>테스트신문</source></item>`).join('');
  return new Response(`<rss><channel>${items}</channel></rss>`);
};
const {collectGoogleNews,CATEGORIES}=await import('../scripts/collect-news.mjs');
globalThis.fetch=originalFetch;

test('domestic searches short windows and retains fresh articles beyond RSS position 30',async()=>{
 const previous={articles:[{title:'기존 보관 기사',url:'https://example.com/archive',publishedAt:'2026-01-01T00:00:00Z',category:'domestic'}]};
 const result=await collectGoogleNews('domestic',{...CATEGORIES.domestic,queries:['한화 건설']},previous,{});
 assert.deepEqual(urls.map(u=>u.searchParams.get('q')),['한화 건설 when:1d','한화 건설 when:7d','한화 건설 when:60d']);
 assert.ok(result.articles.some(a=>a.url==='https://example.com/article/99'));
 assert.ok(result.articles.some(a=>a.url==='https://example.com/archive'));
 assert.equal(result.incremental.added,100);
 assert.equal(result.incremental.aiProcessed,0);
 assert.equal(result.collectionStatus,'ok');
 assert.deepEqual(result.debug.map(d=>d.beforeFilter),[100,100,100]);
});
