import crypto from 'node:crypto';
import {POLICY,validateMiners,rawFlop,httpsEndpoint} from './policy.mjs';

// Candidates from a public, NON-OFFICIAL miner directory. SDK verifies on-chain
// identity, calibration and signed receipts when runDirectSession actually starts.
const allowedMinerHosts=['.f.tensormesh.app','.flopmesh.com'];
const modelRank={'qwen/qwen3-8b':0,'qwen/qwen3-14b':1,'qwen/qwen3-4b':2,'qwen/qwen3-1.7b':3};
export function parseMinerDirectory(json,{decodeAddress,encodeAddress}){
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
 return validateMiners(candidates.slice(0,15));
}
export function createMinerDiscovery({decodeAddress,encodeAddress,fetchImpl=fetch,clock=()=>Date.now()}){
 let expires=0,cache=[],inflight=null;
 async function load(force=false){
  if(!force&&clock()<expires)return cache;
  if(inflight)return inflight;
  inflight=(async()=>{
   const response=await fetchImpl(POLICY.indexer+'/api/miners',{signal:AbortSignal.timeout(12000),redirect:'error',headers:{accept:'application/json'}});
   if(!response.ok)throw Error('Miner directory unavailable: HTTP '+response.status);
   const json=await response.json();
   const miners=parseMinerDirectory(json,{decodeAddress,encodeAddress});
   if(!miners.length)throw Error('No eligible miner currently offers sessions within the spending cap');
   cache=miners;expires=clock()+45000;return cache;
  })();
  try{return await inflight}finally{inflight=null}
 }
 return{load};
}
