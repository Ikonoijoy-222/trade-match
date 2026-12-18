// Web Push only. Do not cache authenticated requests, HTML, or exchange data.
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  await self.registration.showNotification('生写真マッチ',{
   body:'交換候補・申請などの新着情報があります。サイトで確認してください。',
   icon:'/icon-192.png',badge:'/icon-192.png',tag:'trade-match-update',
   data:{url:'/?tab=notifications'}
  });
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){
   if(new URL(client.url).origin===self.location.origin){
    client.postMessage({type:'open-notifications'});await client.focus();return;
   }
  }
  await self.clients.openWindow('/?tab=notifications');
 })());
});
