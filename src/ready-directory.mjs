// Read-only readiness filter; short-lived proof, not a payment guarantee.
import {rawFlop,POLICY} from './policy.mjs';
export function createReadyDirectory({directory,probe,clock=Date.now,ttl=45000}){
 const cache=new Map(),flight=new Map();
 const key=(m,w)=>[w,m.id,m.endpoint,m.indexerUrl,m.minFlop].join('|');
 async function check(m,w){
  const k=key(m,w),old=cache.get(k);
  if(old&&old.until>clock())return old;
  if(flight.has(k))return flight.get(k);
  const task=(async()=>{
   let outcome;
   try{await probe(m,w);outcome={ok:true,until:clock()+ttl}}
   catch(e){outcome={ok:false,until:clock()+ttl,reason:String(e?.message??e).slice(0,160)}}
   cache.set(k,outcome);
   if(cache.size>250)for(const [id,v] of cache)if(v.until<=clock()||cache.size>250)cache.delete(id);
   return outcome;
  })().finally(()=>flight.delete(k));
  flight.set(k,task);return task;
 }
 async function load(force=false,preferredId=null,wallet=null){
  if(!wallet)throw Error('Connect SubWallet to verify miner readiness without signing');
  const found=await directory.load(force,preferredId);
  const ordered=preferredId?found.filter(m=>m.id===preferredId):found;
  if(!ordered.length)throw Error('Selected miner is no longer available; no payment');
  const good=[],bad=[];
  for(let i=0;i<ordered.length;i+=3){
   const batch=ordered.slice(i,i+3);
   const checked=await Promise.all(batch.map(m=>check(m,wallet)));
   checked.forEach((r,j)=>{if(r.ok)good.push({...batch[j],preflightReady:true});else bad.push(r.reason)});
  }
  if(!good.length)throw Error('0/'+ordered.length+' miner readiness checks passed. '+(bad[0]??'No ready offer')+'; no payment.');
  return good;
 }
 return {load};
}
export function makeReadOnlyProbe({run,api}){
 const forbid=async()=>{throw Error('Read-only probe cannot sign or submit')};
 return async(m,wallet)=>run({api,signer:{address:wallet,signer:{signPayload:forbid,signRaw:forbid}},miner:m.miner,endpoint:m.endpoint,model:m.model,via:'offer',indexerUrl:m.indexerUrl??POLICY.indexer,maxFlop:rawFlop(m.minFlop),maxDurationSeconds:POLICY.maxDurationSeconds,maxTokens:POLICY.maxTokens,prompt:'Read-only readiness probe',onPrepared:forbid});
}
