(() => {
 const button=document.getElementById('pushToggle'), status=document.getElementById('pushStatus');
 if(!button || !status) return;
 const details=document.getElementById('pushDetails'), dialog=document.getElementById('pushDiagnostics');
 const summary=document.getElementById('pushDiagnosticsSummary'), idField=document.getElementById('pushSubscriptionId');
 const copy=document.getElementById('pushCopyId'), copyStatus=document.getElementById('pushCopyStatus');
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
 let sdk=null, busy=false, timer, unavailable='', detailNotice='', lastError='', workerInfo='미확인', checkSequence=0, autoEnabled=false;
 const prefKey='bncp-push-preference-v1';
 const getPref=()=>{try{return localStorage.getItem(prefKey);}catch{return null;}};
 const setPref=value=>{try{localStorage.setItem(prefKey,value);return true;}catch{return false;}};
 const scope='/bismayah2026/push/';
 const workerPath=scope+'OneSignalSDKWorker.js';
 const set=s=>{status.textContent=s;};
 const permission=()=>sdk?.Notifications.permission===true && typeof Notification!=='undefined' && Notification.permission==='granted';
 const snapshot=()=>({allowed:permission(), optedIn:sdk?.User.PushSubscription.optedIn===true,id:sdk?.User.PushSubscription.id||'',token:sdk?.User.PushSubscription.token||''});
 const ready=s=>s.allowed&&s.optedIn&&!!s.id&&!!s.token;
 async function checkWorker(){
   const sequence=++checkSequence;
   try{
     if(!('serviceWorker' in navigator)){workerInfo='지원하지 않음';return;}
     const expected=new URL(scope,location.origin).href;
     const reg=await navigator.serviceWorker.getRegistration(expected);
     if(sequence!==checkSequence)return;
     if(!reg||reg.scope!==expected){workerInfo='전용 워커 미등록';return;}
     if(!reg.active){workerInfo='전용 워커 활성화 대기';return;}
     const sub=await reg.pushManager.getSubscription();
     if(sequence!==checkSequence)return;
     workerInfo='전용 워커 활성 · 브라우저 구독 '+(sub?'있음':'없음');
   }catch(e){if(sequence===checkSequence)workerInfo='확인 실패 ('+(e?.name||'Error')+')';}
   finally{if(sequence===checkSequence)updateDetails();}
 }
 function updateDetails(){
   if(!summary||!idField||!copy)return;
   const s=snapshot();
   summary.textContent=sdk ? ('기기 알림 권한: '+(s.allowed?'허용':'미허용')+' · 구독: '+(s.optedIn?'켜짐':'꺼짐')+' · 푸시 토큰: '+(s.token?'있음':'없음')+' · 등록 ID: '+(s.id?'있음':'없음')+'\n'+(ready(s)?'기기에서 등록 정보가 확인됩니다. 실제 서버 수신은 OneSignal 테스트 알림으로 확인해야 합니다.':'알림 등록이 완료되지 않았거나 꺼져 있습니다.')) : (unavailable||'알림 서버 연결 중입니다.');
   summary.textContent+='\n기기 연결: '+workerInfo+(lastError?'\n최근 알림 오류: '+lastError:'')+'\n확인 버전: 2026-12-22-r2';
   idField.value=s.id; idField.hidden=!s.id; copy.hidden=!s.id;
 }
 function refresh(){
   if(!sdk){updateDetails();return;}
   const s=snapshot();
   if(ready(s)){if(getPref()!== 'off' && !busy)setPref('on');button.textContent='🔔 알림 켜짐 · 끄기';set('');}
   else if(typeof Notification!=='undefined'&&Notification.permission==='denied'){button.textContent='🔔 알림 권한 확인';set('기기 또는 브라우저 설정에서 알림을 허용하세요.');}
   else if(s.allowed&&(s.optedIn||getPref()==='on')){button.textContent='🔔 알림 재등록';set('등록 ID 또는 토큰을 확인하지 못했습니다.');}
   else{button.textContent='🔔 뉴스 알림 켜기';if(!busy)set('');}
   updateDetails();
 }
 function fail(message){clearTimeout(timer);unavailable=message;set(message);button.disabled=false;button.textContent='🔔 알림 연결 재시도';updateDetails();}
 async function waitForRegistration(){
   // Subscription ID and token are assigned asynchronously by the SDK.
   for(let i=0;i<40;i++){if(ready(snapshot()))return true;await new Promise(resolve=>setTimeout(resolve,500));}
   return ready(snapshot());
 }
 if(details&&dialog)details.addEventListener('click',()=>{updateDetails();if(copyStatus)copyStatus.textContent='';if(!dialog.open)dialog.showModal();void checkWorker();});
 if(copy)copy.addEventListener('click',async()=>{
   const id=snapshot().id;if(!id)return;
   try{await navigator.clipboard.writeText(id);copyStatus.textContent='등록 ID를 복사했습니다.';}
   catch{idField.focus();idField.select();copyStatus.textContent='선택된 ID를 복사해 주세요.';}
 });
 set('알림 서비스 연결 중…');button.disabled=true;
 timer=setTimeout(()=>{if(!sdk)fail('알림 서버 연결 시간 초과. 다시 시도해 주세요.');},18000);
 button.addEventListener('click',async()=>{
   if(ios&&!standalone()){set('아이폰은 홈 화면 앱에서 알림을 설정해 주세요.');return;}
   if(!sdk){location.reload();return;}
   if(busy)return;busy=true;button.disabled=true;
   try{
     const current=snapshot();
     lastError='';
     if(ready(current)){await sdk.User.PushSubscription.optOut();setPref('off');}
     else if(typeof Notification!=='undefined'&&Notification.permission==='denied'){detailNotice='기기 설정에서 알림 권한을 허용해 주세요.';}
     else{
       // Make permission request directly from the tap. Do not use Notification.requestPermission().
       if(!current.allowed || !current.token){
         try{await sdk.Notifications.requestPermission();}catch(e){if(!permission())throw e;lastError='권한 확인: '+(e?.name||'Error');}
       }
       if(permission()){
         const saved=setPref('on');
         set('알림 재등록 확인 중…');
         // Repair only this device's incomplete SDK subscription, after an explicit tap.
         if(current.allowed&&current.optedIn&&!current.id&&!current.token&&!ready(snapshot())){
           try{await sdk.User.PushSubscription.optOut();}catch(e){lastError='구독 초기화: '+(e?.name||'Error');}
         }
         await sdk.User.PushSubscription.optIn();
         if(!(await waitForRegistration())){
           // A fresh SDK initialization with autoResubscribe enabled can restore
           // an already-permitted device. Reload once, never loop automatically.
           if(saved&&!autoEnabled){set('알림 연결을 다시 초기화합니다…');location.reload();return;}
           lastError='재등록 후 토큰 또는 ID 미발급';
           detailNotice='재등록 실패. 알림 확인에서 기기 연결 상태를 확인하세요.';
         }
       }else detailNotice='알림 권한이 필요합니다.';
     }
   }catch(e){lastError=e?.name||'Error';detailNotice='알림 설정 실패. 알림 확인에서 상태를 확인해 주세요.';console.warn(e);}
   finally{busy=false;button.disabled=false;refresh();if(detailNotice){set(detailNotice);detailNotice='';}void checkWorker();}
 });
 fetch('./push-config.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('config');return r.json();}).then(cfg=>{
   if(!/^[0-9a-f-]{36}$/i.test(cfg.appId||'')){fail('App ID 설정이 아직 배포되지 않았습니다.');return;}
   if(ios&&!standalone()){clearTimeout(timer);unavailable='아이폰은 홈 화면 앱에서 알림을 설정할 수 있습니다.';button.disabled=false;button.textContent='🔔 홈 화면 앱에서 알림 설정';set(unavailable);updateDetails();return;}
   window.OneSignalDeferred=window.OneSignalDeferred||[];
   window.OneSignalDeferred.push(async OneSignal=>{
     try{
       autoEnabled=getPref()==='on' && typeof Notification!=='undefined' && Notification.permission==='granted';
       await OneSignal.init({appId:cfg.appId,safari_web_id:'web.onesignal.auto.18427476-d96c-4d38-9e88-40d33a9d693d',serviceWorkerPath:workerPath,serviceWorkerParam:{scope},notifyButton:{enable:false},welcomeNotification:{disable:true},autoResubscribe:autoEnabled});
       if(!OneSignal.Notifications.isPushSupported()){fail('이 브라우저에서는 알림을 지원하지 않습니다.');return;}
       sdk=OneSignal;clearTimeout(timer);button.disabled=false;refresh();
       sdk.User.PushSubscription.addEventListener('change',()=>{refresh();void checkWorker();});
       sdk.Notifications.addEventListener('permissionChange',refresh);
       window.addEventListener('focus',()=>{refresh();void checkWorker();});
       void checkWorker();
     }catch(e){lastError=e?.name||'Error';fail('알림 초기화 실패. 알림 상태 확인에서 점검하세요.');console.warn(e);}
   });
   const script=document.createElement('script');script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';script.async=true;script.onerror=()=>fail('알림 SDK 로딩 실패: 네트워크 또는 차단 설정 확인');document.head.append(script);
 }).catch(e=>{fail('알림 설정 로딩 실패. 다시 시도해 주세요.');console.warn(e);});
})();