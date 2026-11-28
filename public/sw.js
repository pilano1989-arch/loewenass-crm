self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => event.respondWith(fetch(event.request)));
self.addEventListener('push',event=>{
 event.waitUntil(Promise.all([
  self.registration.showNotification('Löwen Assurance',{
   body:'Ein neues Dokument steht in deiner App bereit.',
   icon:'/loewenass-icon.png',badge:'/loewenass-icon.png',tag:'loewenass-contract-document',
   data:{url:'/?page=contracts&newDocuments=1'}
  }),
  self.clients.matchAll({type:'window'}).then(clients=>clients.forEach(client=>client.postMessage({type:'la-document-push'})))
 ]));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 // The destination is fixed by our app, never by a remote notification payload.
 const target=new URL('/?page=contracts&newDocuments=1',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  const client=clients.find(c=>new URL(c.url).origin===self.location.origin&&new URL(c.url).pathname==='/');
  if(client){await client.navigate(target);return client.focus();}
  return self.clients.openWindow(target);
 }));
});
