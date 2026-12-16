import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {sourceInput, validSummary, rewriteSaved, VERSION} from '../scripts/rewrite-saved-summaries.mjs';

test('headline-only evidence cannot import the old opinion as source text', () => {
  const input=sourceInput({title:'فيديو غرق شوارع بسماية', description:'فيديو غرق شوارع بسماية', summaryKo:'기후변화로 인프라 개선 필요.'});
  assert.equal(input.coverage,'headline');
  assert.equal(input.evidence,'');
  assert.equal(validSummary({titleKo:'비스마야 도로 침수',summaryKo:'비스마야의 도로 침수 상황을 담은 영상.'},input),true);
  assert.equal(validSummary({titleKo:'비스마야 도로 침수',summaryKo:'기후 변화에 따른 인프라 개선 필요.'},input),false);
});

test('all sections are rewritten, identical evidence is translated once, and restart reuses checkpoints', async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'news-rewrite-'));
  try {
    await fs.mkdir(path.join(root,'data'));
    const filenames=['overseas-news.json','weekly-context-news.json','iraq-political-actors.json'];
    const article={title:'خبر العراق',description:'خبر العراق',summaryKo:'사업 영향 점검 필요.',reportImplication:'사업 영향 점검 필요.'};
    for(const name of filenames)await fs.writeFile(path.join(root,'data',name),JSON.stringify({generatedAt:'2026-12-01T00:00:00Z',articles:[{...article}]}));
    let calls=0;
    const translate=async batch=>{calls++;assert.equal(batch.length,1);return new Map([[batch[0].id,{titleKo:'이라크 소식',summaryKo:'이라크 관련 소식 보도.'}]]);};
    await rewriteSaved({root,translate});
    assert.equal(calls,1);
    for(const name of filenames){const data=JSON.parse(await fs.readFile(path.join(root,'data',name)));assert.equal(data.summaryRewrite.remaining,0);assert.equal(data.articles[0].aiSummaryVersion,VERSION);assert.equal(data.articles[0].reportImplication,'');assert.equal(data.generatedAt,'2026-12-01T00:00:00Z');}
    await rewriteSaved({root,translate:()=>assert.fail('completed evidence should not be translated again')});
  } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('translation failure preserves old articles and reports incomplete work',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'news-rewrite-'));
  try {
    await fs.mkdir(path.join(root,'data'));
    for(const name of ['overseas-news.json','weekly-context-news.json','iraq-political-actors.json'])await fs.writeFile(path.join(root,'data',name),JSON.stringify({articles:[{title:'original',summaryKo:'기존 요약'}]}));
    await assert.rejects(rewriteSaved({root,translate:async()=>{throw new Error('HTTP 429');}}),/3 stored articles remain/);
    const data=JSON.parse(await fs.readFile(path.join(root,'data','overseas-news.json')));
    assert.equal(data.articles[0].summaryKo,'기존 요약');
    assert.equal(data.summaryRewrite.remaining,1);
  } finally {await fs.rm(root,{recursive:true,force:true});}
});
