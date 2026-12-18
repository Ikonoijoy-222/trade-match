// Run in a private terminal. Do not commit or share the private JWK.
const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keys.privateKey);
console.log(JSON.stringify(jwk));
