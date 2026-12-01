// Shared request pacing and bounded retry for Google News RSS.
export function createRssRequester({fetchImpl=globalThis.fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now,random=Math.random,minGap=1000,maxGap=3000,maxRetries=3,maxCooldown=120000}={}){
 let gate=Promise.resolve(), nextAt=0, blockedUntil=0;
 async function startRequest(url){
   const turn=gate.then(async()=>{
     for(;;){
       const wait=Math.max(nextAt,blockedUntil)-now();
       if(wait>maxCooldown){const e=new Error("HTTP 429: server cooldown exceeds per-run limit");e.status=429;e.retryDeferred=true;throw e;}
       if(wait<=0)break;
       await sleep(wait);
     }
     nextAt=now()+minGap+Math.floor(random()*(maxGap-minGap));
     // Invoke fetch within the gate, not in a later microtask. Release the gate without waiting for the response.
     return {response:fetchImpl(url,{signal:AbortSignal.timeout(15000),headers:{"user-agent":"Mozilla/5.0 Bismayah News Monitor GitHub Actions","accept":"application/rss+xml,application/xml,text/xml,*/*;q=0.8"}})};
   });
   gate=turn.catch(()=>{});
   const {response}=await turn;
   return response;
 }
 return async function request(url){
   let retries=0,rateLimits=0;
   for(;;){
     const res=await startRequest(url);
     if(res.ok)return {text:await res.text(),retries,rateLimits};
     const err=new Error("HTTP "+res.status+" "+res.statusText);
     err.status=res.status;
     if(res.status===429){
       rateLimits++;
       const header=res.headers.get("retry-after");
       const seconds=header===null?NaN:Number(header);
       const serverMs=Number.isFinite(seconds)?seconds*1000:Date.parse(header||"")-now();
       const wait=Math.max(10000*2**retries,Number.isFinite(serverMs)?serverMs:0)+Math.floor(random()*2000);
       blockedUntil=Math.max(blockedUntil,now()+wait);
       // Do not ignore a long server-requested cooldown; defer remaining queries until next run.
       if(wait>maxCooldown){err.retryDeferred=true;err.retries=retries;err.rateLimits=rateLimits;await res.body?.cancel().catch(()=>{});throw err;}
     }
     await res.body?.cancel().catch(()=>{});
     if(res.status!==429||retries>=maxRetries){err.retries=retries;err.rateLimits=rateLimits;throw err;}
     retries++;
   }
 };
}
