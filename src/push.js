// Standards-based Web Push (RFC 8291/8292). Generic payload only; no identity or exchange details.
const te=new TextEncoder();
const enc=s=>te.encode(s);
const concat=(...arrays)=>{const out=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let i=0;for(const a of arrays){out.set(a,i);i+=a.length}return out};
export const base64url=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function from64(s,n){
 if(typeof s!=='string'||!s||s.length>256||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('通知の鍵が無効です。');
 const out=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 if(out.length!==n||base64url(out)!==s)throw Error('通知の鍵が無効です。');
 return out;
}
export function validatedEndpoint(value){
 if(typeof value!=='string'||value.length>2048)throw Error('通知のURLが無効です。');
 const u=new URL(value),host=u.hostname.toLowerCase();
 // Only known Web Push service hosts, not arbitrary remote URLs.
 const allowed=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com'||host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host==='notify.windows.com'||host.endsWith('.notify.windows.com');
 if(u.protocol!=='https:'||!allowed||u.username||u.password||u.port||u.hash||u.pathname==='/')throw Error('未対応の通知サービスです。');
 return u.href;
}
export function subscriptionInput(d){
 const endpoint=validatedEndpoint(d?.endpoint),clientKey=from64(d?.keys?.p256dh,65),auth=from64(d?.keys?.auth,16);
 if(clientKey[0]!==4)throw Error('通知の鍵が無効です。');
 return {endpoint,clientKey:d.keys.p256dh,authKey:d.keys.auth};
}
export function pushConfig(e){
 try{
  const jwk=JSON.parse(e.PUSH_VAPID_PRIVATE_JWK||'null');
  if(!jwk||jwk.kty!=='EC'||jwk.crv!=='P-256')return null;
  const x=from64(jwk.x,32),y=from64(jwk.y,32);from64(jwk.d,32);
  const contact=String(e.OPERATOR_CONTACT||'').trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))return null;
  return {jwk,publicKey:base64url(concat(Uint8Array.of(4),x,y)),subject:'mailto:'+contact};
 }catch{return null}
}
async function hmac(key,data){
 const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',k,data));
}
const expand=async(prk,info,n)=>(await hmac(prk,concat(info,Uint8Array.of(1)))).slice(0,n);
export async function encryptedPayload(clientKey,authKey,message='{}'){
 const ua=from64(clientKey,65),auth=from64(authKey,16);
 if(ua[0]!==4)throw Error('Invalid public point');
 const their=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const ephemeral=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const sender=new Uint8Array(await crypto.subtle.exportKey('raw',ephemeral.publicKey));
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:their},ephemeral.privateKey,256));
 const ikm=await expand(await hmac(auth,shared),concat(enc('WebPush: info\0'),ua,sender),32);
 const salt=crypto.getRandomValues(new Uint8Array(16)),prk=await hmac(salt,ikm);
 const cek=await expand(prk,enc('Content-Encoding: aes128gcm\0'),16),nonce=await expand(prk,enc('Content-Encoding: nonce\0'),12);
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const plain=concat(enc(message),Uint8Array.of(2));if(plain.length>4079)throw Error('Payload is too large');
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,plain));
 const rs=new Uint8Array(4);new DataView(rs.buffer).setUint32(0,4096);
 return concat(salt,rs,Uint8Array.of(sender.length),sender,cipher);
}
export async function vapidAuthorization(config,endpoint,now=Date.now()){
 const audience=new URL(validatedEndpoint(endpoint)).origin;
 const signing=await crypto.subtle.importKey('jwk',config.jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const token=base64url(enc(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+base64url(enc(JSON.stringify({aud:audience,exp:Math.floor(now/1000)+3600,sub:config.subject})));
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signing,enc(token)));
 return 'vapid t='+token+'.'+base64url(signature)+', k='+config.publicKey;
}
export async function sendPush(config,sub,fetcher=fetch){
 const endpoint=validatedEndpoint(sub.endpoint),authorization=await vapidAuthorization(config,endpoint);
 const body=await encryptedPayload(sub.client_key,sub.auth_key,JSON.stringify({kind:'update'}));
 // Never follow an endpoint redirect (prevents forwarding capability data or credentials).
 const result=await fetcher(endpoint,{method:'POST',headers:{Authorization:authorization,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'normal'},body,redirect:'manual',signal:AbortSignal.timeout(10000)});
 return result.status;
}
