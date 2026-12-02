import crypto from 'node:crypto';
import {POLICY,validateMiners,rawFlop,httpsEndpoint} from './policy.mjs';

// Candidates from a public, NON-OFFICIAL miner directory. SDK verifies on-chain
// identity, calibration and signed receipts when runDirectSession actually starts.
const allowedMinerHosts=['.f.tensormesh.app','.flopmesh.com'];
const modelRank={'qwen/qwen3-8b':0,'qwen/qwen3-14b':1,'qwen/qwen3-4b':2,'qwen/qwen3-1.7b':3};

/**
 * Diagnose a non-official directory WITHOUT relaxing payment eligibility.
 * Counts are observations, not verified miner identities or signed offers.
 */
export function diagnoseMinerDirectory(json,{decodeAddress,encodeAddress}){
 if(!Array.isArray(json?.data))return {sourceValid:false,seen:0,modelMatches:0,overCap:0,blockedHost:0,eligible:0,lowestOverCap:null};
 const counts={sourceValid:true,seen:json.data.length,modelMatches:0,overCap:0,blockedHost:0,eligible:0,lowestOverCap:null};
 let minimum=null;
 for(const row of json.data.slice(0,250)){
  try{
   if(!row||!Object.hasOwn(modelRank,row.model))continue;
   if(typeof row.miner!=='string'||encodeAddress(decodeAddress(row.miner),42)!==row.miner)continue;
   counts.modelMatches++;
   const endpoint=httpsEndpoint(row.endpoint);
   const host=new URL(endpoint).hostname.toLowerCase();
   if(!allowedMinerHosts.some(suffix=>host.endsWith(suffix))){counts.blockedHost++;continue}
   const raw=row.minEscrowFlop??row.min_escrow_flop;
   const value=typeof raw==='string'?raw:(typeof raw==='number'&&Number.isFinite(raw)?String(raw):'');
   if(!/^(0|[1-9]\d{0,5})(?:\.\d{1,6})?$/.test(value))continue;
   const [whole,partial='']=value.split('.');
   const micros=BigInt(whole)*1000000n+BigInt(partial.padEnd(6,'0'));
   if(micros>2000000n){
    counts.overCap++;
    if(minimum===null||micros<minimum){minimum=micros;counts.lowestOverCap=value}
    continue;
   }
   if(micros>=10000n)counts.eligible++;
  }catch{/* Untrusted input is never treated as an offer. */}
 }
 return counts;
}
export function missingMinerExplanation(json,context){
 const c=diagnoseMinerDirectory(json,context);
 if(!c.sourceValid)return 'Miner directory format not verified';
 if(c.overCap)return 'No miner within 2 FLOP cap: '+c.overCap+' listed offer(s) exceed 2 FLOP (lowest '+c.lowestOverCap+' FLOP). Metadata not verified; no payment made.';
 if(c.blockedHost)return 'No eligible miner: '+c.blockedHost+' listed endpoint(s) are outside the approved host policy. No payment made.';
 return 'No eligible miner from this directory: '+c.modelMatches+' matching account/model entries, none passed all spend and endpoint checks. No payment made.';
}

export function parseMinerDirectory(json,{decodeAddress,encodeAddress},{preferredId=null}={}){
 if(!json||!Array.isArray(json.data))throw Error('Miner directory response is invalid');
 if(json.data.length>250)throw Error('Unexpected miner directory size');
 const seen=new Set(),candidates=[];
 for(const raw of json.data){
  try{
   if(!raw||typeof raw!=='object'||!Object.hasOwn(modelRank,raw.model))continue;
   if(typeof raw.miner!=='string'||encodeAddress(decodeAddress(raw.miner),42)!==raw.miner)continue;
   const endpoint=httpsEndpoint(raw.endpoint);
   const hostname=new URL(endpoint).hostname.toLowerCase();
   if(!allowedMinerHosts.some(s=>hostname.endsWith(s)))continue;
   const input=raw.minEscrowFlop??raw.min_escrow_flop;
   const minimum=typeof input==='string'?input:typeof input==='number'&&Number.isFinite(input)?String(input):'';
   if(!minimum||rawFlop(minimum)>rawFlop(POLICY.spendCap))continue;
   const id='miner-'+crypto.createHash('sha256').update(raw.miner+'|'+raw.model+'|'+endpoint).digest('hex').slice(0,12);
   if(seen.has(id))continue;seen.add(id);
   candidates.push({id,miner:raw.miner,model:raw.model,endpoint,minFlop:minimum,label:raw.model.split('/')[1].toUpperCase()+' · '+raw.miner.slice(0,7)+'…'});
  }catch{/* Reject individual untrusted directory entries, not the entire catalog. */}
 }
 candidates.sort((a,b)=>(modelRank[a.model]-modelRank[b.model])||Number(a.minFlop)-Number(b.minFlop));
 // A directory can reorder its top 15 offers between display and Send.
 // Keep the EXACT selected miner, model and HTTPS endpoint if it still exists
 // in the fresh directory. Never silently substitute a different operator.
 const preferred=typeof preferredId==='string'?candidates.find(m=>m.id===preferredId):null;
 const limited=candidates.slice(0,15);
 // Keep at least one offer for each available model rather than hiding 14B behind 8B.
 for(const model of Object.keys(modelRank)){
  if(limited.some(x=>x.model===model))continue;
  const offer=candidates.find(x=>x.model===model);
  if(!offer)continue;
  if(limited.length<15){limited.push(offer);continue}
  const index=limited.findLastIndex(x=>limited.filter(y=>y.model===x.model).length>1);
  if(index>=0)limited[index]=offer;
 }
 if(preferred&&!limited.some(m=>m.id===preferred.id)){
  const index=limited.findLastIndex(x=>limited.filter(y=>y.model===x.model).length>1);
  limited[index>=0?index:14]=preferred;
 }
 return validateMiners(limited);
}
export function createMinerDiscovery({decodeAddress,encodeAddress,fetchImpl=fetch,clock=()=>Date.now()}){
 let expires=0,cacheRaw=null,inflight=null;
 async function load(force=false,preferredId=null){
  // A cached raw directory can be re-filtered for a selected miner outside
  // the displayed top 15. A force refresh always requests current offers.
  if(!force&&clock()<expires&&cacheRaw){
   return parseMinerDirectory(cacheRaw,{decodeAddress,encodeAddress},{preferredId});
  }
  if(!inflight){
   inflight=(async()=>{
    const response=await fetchImpl(POLICY.indexer+'/api/miners',{signal:AbortSignal.timeout(12000),redirect:'error',headers:{accept:'application/json'}});
    if(!response.ok)throw Error('Miner directory unavailable: HTTP '+response.status);
    const json=await response.json();
    const result=parseMinerDirectory(json,{decodeAddress,encodeAddress},{preferredId});
    if(!result.length)throw Error(missingMinerExplanation(json,{decodeAddress,encodeAddress}));
    cacheRaw=json;expires=clock()+45000;
    return json;
   })();
  }
  let raw;
  try{raw=await inflight}finally{inflight=null}
  // Re-parse *after* the shared network request for this caller's preferred
  // miner even if the request was initiated by a separate status refresh.
  const candidates=parseMinerDirectory(raw,{decodeAddress,encodeAddress},{preferredId});
  if(!candidates.length)throw Error(missingMinerExplanation(json,{decodeAddress,encodeAddress}));
  return candidates;
 }
 return{load};
}
