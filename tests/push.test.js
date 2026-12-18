import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createDecipheriv,createPublicKey,verify} from 'node:crypto';
import {base64url,encryptedPayload,pushConfig,validatedEndpoint,vapidAuthorization,sendPush} from '../src/push.js';

const buf=s=>Buffer.from(s,'base64url');
const hmac=(k,v)=>createHmac('sha256',k).update(v).digest();
const expand=(prk,label,size)=>hmac(prk,Buffer.concat([Buffer.from(label),Buffer.of(1)])).subarray(0,size);

test('Web Push aes128gcmを受信側の鍵で独立復号できる',async()=>{
 const keys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const ua=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)),auth=crypto.getRandomValues(new Uint8Array(16));
 const payload=Buffer.from(await encryptedPayload(base64url(ua),base64url(auth),'{"kind":"update"}'));
 const salt=payload.subarray(0,16);assert.equal(payload.readUInt32BE(16),4096);assert.equal(payload[20],65);
 const sender=payload.subarray(21,86),cypher=payload.subarray(86),their=await crypto.subtle.importKey('raw',sender,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=Buffer.from(await crypto.subtle.deriveBits({name:'ECDH',public:their},keys.privateKey,256));
 const info=Buffer.concat([Buffer.from('WebPush: info\0'),ua,sender]);
 const ikm=hmac(hmac(auth,shared),Buffer.concat([info,Buffer.of(1)]));
 const prk=hmac(salt,ikm),cek=expand(prk,'Content-Encoding: aes128gcm\0',16),nonce=expand(prk,'Content-Encoding: nonce\0',12);
 const decipher=createDecipheriv('aes-128-gcm',cek,nonce);decipher.setAuthTag(cypher.subarray(-16));
 assert.deepEqual(Buffer.concat([decipher.update(cypher.subarray(0,-16)),decipher.final()]),Buffer.concat([Buffer.from('{"kind":"update"}'),Buffer.of(2)]));
});

test('VAPID署名と対象オリジン、任意URL・リダイレクト拒否、一般的な通知本文',async()=>{
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',keys.privateKey),config=pushConfig({PUSH_VAPID_PRIVATE_JWK:JSON.stringify(jwk),OPERATOR_CONTACT:'test@example.com'});
 assert(config);const endpoint='https://fcm.googleapis.com/fcm/send/example';
 for(const bad of ['http://fcm.googleapis.com/fcm/send/a','https://fcm.googleapis.com.evil.example/a','https://127.0.0.1/a','https://user@fcm.googleapis.com/a','https://fcm.googleapis.com:444/a'])assert.throws(()=>validatedEndpoint(bad));
 const header=await vapidAuthorization(config,endpoint,10000000);
 const [,jwt,key]=header.match(/^vapid t=([^,]+), k=(.+)$/);const [head,claims,sig]=jwt.split('.');
 assert.equal(key,config.publicKey);
 assert.deepEqual(JSON.parse(buf(claims)),{aud:'https://fcm.googleapis.com',exp:13600,sub:'mailto:test@example.com'});
 assert(verify('sha256',Buffer.from(head+'.'+claims),{key:createPublicKey({key:jwk,format:'jwk'}),dsaEncoding:'ieee-p1363'},buf(sig)));
 const client=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),client_key=base64url(new Uint8Array(await crypto.subtle.exportKey('raw',client.publicKey))),auth_key=base64url(crypto.getRandomValues(new Uint8Array(16)));
 const status=await sendPush(config,{endpoint,client_key,auth_key},async(url,opts)=>{
  assert.equal(url,endpoint);assert.equal(opts.redirect,'manual');assert.equal(opts.headers['Content-Encoding'],'aes128gcm');assert(opts.body.length>90);
  return new Response(null,{status:302,headers:{Location:'https://evil.example/'}});
 });
 assert.equal(status,302);
});
