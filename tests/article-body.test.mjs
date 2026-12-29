import test from 'node:test';
import assert from 'node:assert/strict';
import {extractReadableText, hydrateNewArticle, attachPeerBody, needsReaderBriefRefresh, READER_NEWS_STYLE, READER_BRIEF_VERSION} from '../scripts/collect-news.mjs';

const body = 'أصدرت الهيئة الوطنية للاستثمار إجازتين استثماريتين في نينوى ضمن مبادرة وطن. '.repeat(3);
const html = `<html><title>خبر استثماري</title><aside><p>خبر آخر لا يتعلق بالموضوع</p></aside>
<div class="post-content">خبر قصير آخر</div><div class="post-content">${body}<br/>شركتي قصور الحدباء ومان كروب<div>اجتماع عادل الياسري</div><div class="share-buttons">SHARE</div></div>
<p>خبر آخر عن كرة القدم</p></html>`;

test('NINA div/br body survives while teaser cards and related news are excluded', () => {
 const text = extractReadableText(html);
 assert.ok(text.includes('قصور الحدباء'));
 assert.ok(text.includes('اجتماع عادل الياسري'));
 assert.ok(!text.includes('كرة القدم'));
 assert.ok(!text.includes('خبر قصير آخر'));
 assert.ok(!text.includes('SHARE'));
});
test('unknown layout is not misrepresented as a full article', () => {
 assert.equal(extractReadableText('<body><p>خبر آخر من قائمة الأكثر قراءة وليس نص المقال</p></body>'), '');
});
test('RSS page hydration retains feed identity and records successful body retrieval', async () => {
 const item = {title:'خبر استثماري',url:'https://example.com/news/123',description:'مقدمة',source:'Publisher'};
 const result = await hydrateNewArticle(item, async () => html);
 assert.equal(result.url,item.url);
 assert.equal(result.sourceContentLevel,'body');
 assert.ok(result.cleanText.includes('قصور الحدباء'));
});
test('fetch failure and opaque Google link remain explicitly snippet-only', async () => {
 const failed = await hydrateNewArticle({url:'https://example.com/news/1'}, async()=>{throw Error('blocked');});
 assert.equal(failed.bodyFetchStatus,'fetch-failed');
 const opaque = await hydrateNewArticle({url:'https://news.google.com/rss/articles/QUJD'}, async()=>{throw Error('must not fetch landing page');});
 assert.equal(opaque.bodyFetchStatus,'unresolved-google-link');
});
test('RSS can use exact-title body from the same publisher but not a different publisher', () => {
 const item = {title:'الهيئة الوطنية للاستثمار تصدر إجازتين استثماريتين - NINA',source:'NINA',url:'https://news.google.com/rss/1'};
 const peer = {title:'الهيئة الوطنية للاستثمار تصدر إجازتين استثماريتين',source:'NINA',url:'https://ninanews.com/1',cleanText:body};
 assert.equal(attachPeerBody(item,[peer]).cleanText,body);
 assert.equal(attachPeerBody(item,[{...peer,source:'Other'}]).cleanText,undefined);
});

test('reader news prose is separate from internal report prose', () => {
 assert.match(READER_NEWS_STYLE, /스트레이트 뉴스 기사체/);
 assert.match(READER_NEWS_STYLE, /~했다/);
 assert.match(READER_NEWS_STYLE, /reportBullet과 reportSubBullets에만 적용/);
});

test('recent archived body briefs migrate to the news style with bounded retries', () => {
 const now = Date.parse('2026-12-29T08:00:00Z');
 const archived = { cleanText: body, publishedAt: '2026-12-28T10:00:00Z',
   readerBriefKo: ['투자 허가 발급함.'], readerBriefVersion: 'facts-reader-v1',
   readerBriefAttemptAt:'2026-12-29T07:00:00Z' };
 assert.equal(needsReaderBriefRefresh(archived,now),true);
 assert.equal(needsReaderBriefRefresh({...archived,readerBriefVersion:READER_BRIEF_VERSION},now),false);
 assert.equal(needsReaderBriefRefresh({...archived,readerBriefAttemptVersion:READER_BRIEF_VERSION},now),false);
 assert.equal(needsReaderBriefRefresh({...archived,readerBriefAttemptVersion:READER_BRIEF_VERSION,readerBriefAttemptAt:'2026-12-27T07:00:00Z'},now),true);
 assert.equal(needsReaderBriefRefresh({...archived,sourceContentLevel:'snippet'},now),false);
 assert.equal(needsReaderBriefRefresh({...archived,publishedAt:'2026-12-01T10:00:00Z'},now),false);
});
