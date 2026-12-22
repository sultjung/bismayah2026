(() => {
 const button=document.getElementById('pushToggle'), status=document.getElementById('pushStatus');
 if(!button || !status) return;
 const details=document.getElementById('pushDetails'), dialog=document.getElementById('pushDiagnostics');
 const summary=document.getElementById('pushDiagnosticsSummary'), idField=document.getElementById('pushSubscriptionId');
 const copy=document.getElementById('pushCopyId'), copyStatus=document.getElementById('pushCopyStatus');
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
 let sdk=null, busy=false, timer, unavailable='', detailNotice='';
 const set=s=>{status.textContent=s;};
 const permission=()=>sdk?.Notifications.permission===true && typeof Notification!=='undefined' && Notification.permission==='granted';
 const snapshot=()=>({allowed:permission(), optedIn:sdk?.User.PushSubscription.optedIn===true,id:sdk?.User.PushSubscription.id||'',token:sdk?.User.PushSubscription.token||''});
 const ready=s=>s.allowed&&s.optedIn&&!!s.id&&!!s.token;
 function updateDetails(){
   if(!summary||!idField||!copy)return;
   const s=snapshot();
   summary.textContent=sdk ? ('기기 알림 권한: '+(s.allowed?'허용':'미허용')+' · 구독: '+(s.optedIn?'켜짐':'꺼짐')+' · 푸시 토큰: '+(s.token?'있음':'없음')+' · 등록 ID: '+(s.id?'있음':'없음')+'\n'+(ready(s)?'기기에서 등록 정보가 확인됩니다. 실제 서버 수신은 OneSignal 테스트 알림으로 확인해야 합니다.':'알림 등록이 완료되지 않았거나 꺼져 있습니다.')) : (unavailable||'알림 서버 연결 중입니다.');
   idField.value=s.id; idField.hidden=!s.id; copy.hidden=!s.id;
 }
 function refresh(){
   if(!sdk){updateDetails();return;}
   const s=snapshot();
   if(ready(s)){button.textContent='🔔 알림 켜짐 · 끄기';set('');}
   else if(typeof Notification!=='undefined'&&Notification.permission==='denied'){button.textContent='🔔 알림 권한 확인';set('기기 또는 브라우저 설정에서 알림을 허용하세요.');}
   else if(s.allowed&&s.optedIn){button.textContent='🔔 알림 재등록';set('등록 ID 또는 토큰을 확인하지 못했습니다.');}
   else{button.textContent='🔔 뉴스 알림 켜기';if(!busy)set('');}
   updateDetails();
 }
 function fail(message){clearTimeout(timer);unavailable=message;set(message);button.disabled=false;button.textContent='🔔 알림 연결 재시도';updateDetails();}
 async function waitForRegistration(){
   // Subscription ID and token are assigned asynchronously by the SDK.
   for(let i=0;i<24;i++){if(ready(snapshot()))return true;await new Promise(resolve=>setTimeout(resolve,500));}
   return ready(snapshot());
 }
 if(details&&dialog)details.addEventListener('click',()=>{updateDetails();if(copyStatus)copyStatus.textContent='';if(!dialog.open)dialog.showModal();});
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
     if(ready(current)){await sdk.User.PushSubscription.optOut();}
     else if(typeof Notification!=='undefined'&&Notification.permission==='denied'){detailNotice='기기 설정에서 알림 권한을 허용해 주세요.';}
     else{
       // Make permission request directly from the tap. Do not use Notification.requestPermission().
       if(!current.allowed)await sdk.Notifications.requestPermission();
       if(permission()){
         set('알림 등록 확인 중…');
         await sdk.User.PushSubscription.optIn();
         if(!(await waitForRegistration()))detailNotice='등록 정보가 아직 확인되지 않았습니다. 알림 상태 확인에서 점검해 주세요.';
       }else detailNotice='알림 권한이 필요합니다.';
     }
   }catch(e){detailNotice='알림 설정 실패. 다시 시도해 주세요.';console.warn(e);}
   finally{busy=false;button.disabled=false;refresh();if(detailNotice){set(detailNotice);detailNotice='';}}
 });
 fetch('./push-config.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('config');return r.json();}).then(cfg=>{
   if(!/^[0-9a-f-]{36}$/i.test(cfg.appId||'')){fail('App ID 설정이 아직 배포되지 않았습니다.');return;}
   if(ios&&!standalone()){clearTimeout(timer);unavailable='아이폰은 홈 화면 앱에서 알림을 설정할 수 있습니다.';button.disabled=false;button.textContent='🔔 홈 화면 앱에서 알림 설정';set(unavailable);updateDetails();return;}
   window.OneSignalDeferred=window.OneSignalDeferred||[];
   window.OneSignalDeferred.push(async OneSignal=>{
     try{
       await OneSignal.init({appId:cfg.appId,safari_web_id:'web.onesignal.auto.18427476-d96c-4d38-9e88-40d33a9d693d',serviceWorkerPath:'/bismayah2026/push/OneSignalSDKWorker.js',serviceWorkerParam:{scope:'/bismayah2026/push/'},notifyButton:{enable:false},welcomeNotification:{disable:true},autoResubscribe:false});
       if(!OneSignal.Notifications.isPushSupported()){fail('이 브라우저에서는 알림을 지원하지 않습니다.');return;}
       sdk=OneSignal;clearTimeout(timer);button.disabled=false;refresh();
       sdk.User.PushSubscription.addEventListener('change',refresh);
       sdk.Notifications.addEventListener('permissionChange',refresh);
       window.addEventListener('focus',refresh);
     }catch(e){fail('알림 초기화 실패. 알림 상태 확인에서 점검하세요.');console.warn(e);}
   });
   const script=document.createElement('script');script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';script.async=true;script.onerror=()=>fail('알림 SDK 로딩 실패: 네트워크 또는 차단 설정 확인');document.head.append(script);
 }).catch(e=>{fail('알림 설정 로딩 실패. 다시 시도해 주세요.');console.warn(e);});
})();