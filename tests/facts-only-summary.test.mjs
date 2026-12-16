import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSummaryFromAiFields, scoreDomesticArticle} from '../scripts/collect-news.mjs';
import {buildImportantSummary} from '../scripts/ensure-important-summaries.mjs';

test('important summaries never append analysis fields', () => {
  const summary = buildSummaryFromAiFields({summaryKo:'정부가 신규 주택사업을 발표함.', reportImplication:'사업 지연 점검 필요.', possibleImpact:'인프라 개선 필요.', weeklySignal:'정국 변화 가능성.'});
  assert.equal(summary, '정부가 신규 주택사업을 발표함.');
});

test('saved analysis suffixes are removed without deleting attributed forecasts', () => {
  const factual = '장관은 연말까지 준공할 것으로 전망함.';
  assert.equal(buildImportantSummary({summaryKo:factual+'\n사업 영향 점검 필요.', reportImplication:'사업 영향 점검 필요.'}), factual);
  assert.equal(buildImportantSummary({summaryKo:'폭우로 도로가 침수됨.'}), '폭우로 도로가 침수됨.');
});

test('Gyeonggi construction and economic-cycle news survive sports filtering', () => {
  assert.ok(scoreDomesticArticle({title:'한화 건설부문, 경기 지역 주택사업 수주'}).score >= 15);
  assert.ok(scoreDomesticArticle({title:'한화 건설부문 건설경기 회복 전망'}).score >= 15);
  assert.equal(scoreDomesticArticle({title:'한화 이글스 야구 경기 결과'}).score, -999);
});
