import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const context = vm.createContext({ btoa, document: { querySelector: () => ({}), querySelectorAll: () => [] }, crypto: { randomUUID: () => "test" } });
const bootBoundary = source.search(/^\[\s*els\.searchInput,/m);
assert.ok(bootBoundary > 0, "Find the browser event bindings after the news helpers.");
vm.runInContext(source.slice(0, bootBoundary), context);

// Stable synthetic variants of a single payment story. Do not read today's feed:
// publishing-date corrections and the rolling article window change that dataset.
const payload = {
  category: "overseas",
  articles: [
    ["بسماية.. إطلاق 111 مليون دولار لشركة هانوا", "비스마야, 한화에 1억 1천 1백만 달러 지급", "2026-11-05T16:38:49.000Z"],
    ["صرف ١١١ مليون دولار من مستحقات شركة هنوا عن مشروع بسماية", "한화 비스마야 공사대금 일부 지급", "2026-11-05T16:23:29.000Z"],
    ["إطلاق 111 مليون دولار من مستحقات هانوا لمشروع بسماية", "이라크, 한화에 미지급 공사대금 송금", "2026-11-06T09:12:00.000Z"],
    ["تسديد 111 مليون دولار إلى شركة هانوا في بسماية", "비스마야 한화 공사대금 1차 지급", "2026-11-05T18:00:00.000Z"],
    ["Hanwha receives 111 million dollar Bismayah project payment", "한화, 비스마야 사업 미수금 수령", "2026-11-06T13:40:00.000Z"],
  ].map(([title, titleKo, publishedAt], i) => ({
    title, titleKo, publishedAt, publishedDateSource: "publisher",
    summaryKo: "비스마야 공사대금 지급 관련 보도.",
    source: `Publisher ${i + 1}`,
    url: `https://example.com/payment-${i + 1}`,
  })),
};
context.payload = payload;
const items = vm.runInContext('payload.articles.map(a => normalizeArticle(normalizeLegacyArticle(a, payload, "global")))', context);
context.items = items;
const groups = vm.runInContext("collapseRelatedNews(items)", context);
assert.equal(groups.length, 1);
assert.equal(groups[0].related_articles.length, 4);
assert.equal(groups[0].published_date, "2026-11-05T16:23:29.000Z");
assert.equal(groups[0].url, "https://example.com/payment-2");
context.earlier = { ...items[0], url: "https://example.com/earlier", published_date: "2026-10-18T07:00:00Z" };
context.different = { ...items[0], url: "https://example.com/different", title_original: "اطلاق 300 مليون دولار لشركة هانوا في بسماية", title_ko: "한화에 3억 달러 지급" };
context.unrelated = { ...items[0], url: "https://example.com/school", title_original: "افتتاح مدرسة في بسماية", title_ko: "비스마야 학교 개교", summary_ko: "학교 개교 행사" };
for (const comparison of ["earlier", "different", "unrelated"]) {
  assert.equal(vm.runInContext(`sameNewsEvent(items[0], ${comparison})`, context), false);
}
assert.ok(source.includes("<summary>관련기사 ("));
console.log("Related news: varied payment headlines group; representative date and exclusion checks passed.");
