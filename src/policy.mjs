import net from 'node:net';
export const POLICY=Object.freeze({genesis:'0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800',rpc:'wss://testnet.flop.network',indexer:'https://flop.tensormesh.app',host:'127.0.0.1',port:8789,maxTokens:512,maxDurationSeconds:1200,spendCap:'5'});
export function rawFlop(input){
 const s=String(input??'');
 if(!/^(0|[1-9]\d{0,2})(?:\.\d{1,6})?$/.test(s))throw Error('Invalid amount (up to 6 decimals)');
 const [a,b='']=s.split('.'),micro=BigInt(a)*1000000n+BigInt((b+'000000').slice(0,6));
 if(micro<10000n||micro>5000000n)throw Error('Allowed amount: 0.01–5 Test FLOP');
 return micro*1000000000000n;
}
export function cleanPrompt(p){
 if(typeof p!=='string'||!p.trim()||p.trim().length>1000||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(p))throw Error('Prompt must be plain text, 1–1000 characters');
 return p.trim();
}
export function httpsEndpoint(s){
 if(typeof s!=='string'||s.length>240)throw Error('Invalid miner endpoint');
 let u;try{u=new URL(s)}catch{throw Error('Invalid URL')}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||(u.port&&u.port!=='443'))throw Error('Expected clean HTTPS origin');
 const h=u.hostname.toLowerCase().replace(/\.$/,'');
 if(!h.includes('.')||net.isIP(h)||!(/^[a-z0-9.-]+$/.test(h))||['.local','.localhost','.internal','.test','.invalid','.onion'].some(x=>h.endsWith(x)))throw Error('Miner endpoint cannot be local/IP/private name');
 return u.origin;
}
export function validateMiners(items){
 if(!Array.isArray(items)||items.length>15)throw Error('Miner list must be an array (max 15)');
 const ids=new Set();return items.map(m=>{
  if(!m||typeof m!=='object'||!(/^[a-z0-9-]{2,32}$/.test(m.id||''))||ids.has(m.id))throw Error('Duplicate/invalid miner ID');ids.add(m.id);
  if(typeof m.miner!=='string'||!/^5[1-9A-HJ-NP-Za-km-z]{45,50}$/.test(m.miner))throw Error('Miner address invalid');
  if(typeof m.model!=='string'||!/^qwen\/qwen3-(1\.7b|4b|8b|14b)$/.test(m.model))throw Error('Model not allowlisted');
  const endpoint=httpsEndpoint(m.endpoint); const min=rawFlop(m.minFlop);
  if(min>rawFlop(POLICY.spendCap))throw Error('Miner minimum exceeds spend cap');
  return Object.freeze({id:m.id,miner:m.miner,model:m.model,endpoint,minFlop:m.minFlop,label:String(m.label||m.id).slice(0,60)});
 });
}
