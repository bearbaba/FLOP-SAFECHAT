import crypto from 'node:crypto';
import {POLICY,validateMiners} from './policy.mjs';
import {MESH,selectMeshCandidates} from './mesh-candidates.mjs';
import {allowedPaidEndpoint} from './offer-runner.mjs';
const models=['qwen/qwen3-1.7b','qwen/qwen3-4b','qwen/qwen3-8b','qwen/qwen3-14b'];
function minimum(raw){
 const micro=(BigInt(raw)+999999999999n)/1000000000000n;
 return (micro/1000000n).toString()+'.'+(micro%1000000n).toString().padStart(6,'0');
}
export function mergeCandidates(tensor,mesh,{decodeAddress,encodeAddress},preferredId){
 const all=new Map();
 const add=(m,indexerUrl)=>{
  try{
   if(encodeAddress(decodeAddress(m.miner),42)!==m.miner)return;
   allowedPaidEndpoint(m.endpoint);
   const [clean]=validateMiners([m]);
   const old=all.get(clean.id);
   if(!old||Number(clean.minFlop)<Number(old.minFlop))all.set(clean.id,{...clean,indexerUrl});
  }catch{}
 };
 for(const m of tensor)add(m,POLICY.indexer);
 for(const c of mesh){
  const id='miner-'+crypto.createHash('sha256').update(c.miner+'|'+c.model+'|'+c.endpoint).digest('hex').slice(0,12);
  add({id,miner:c.miner,model:c.model,endpoint:c.endpoint,minFlop:minimum(c.minimumRaw),label:c.model.split('/')[1]+' · '+c.miner.slice(0,7)+'…'},MESH);
 }
 const sorted=[...all.values()].sort((a,b)=>Number(a.minFlop)-Number(b.minFlop)||a.id.localeCompare(b.id));
 const must=[sorted.find(m=>m.id===preferredId),...models.map(model=>sorted.find(m=>m.model===model))].filter(Boolean);
 const selected=[...new Map([...must,...sorted].map(m=>[m.id,m])).values()].slice(0,15);
 return selected.sort((a,b)=>Number(a.minFlop)-Number(b.minFlop)||a.id.localeCompare(b.id));
}
export function createCombinedDiscovery({api,tensor,decodeAddress,encodeAddress,fetchImpl=fetch,clock=Date.now}){
 let cached=null,expires=0,flight=null;
 async function json(url){
  const r=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/json'}});
  if(!r.ok)throw Error('Directory HTTP '+r.status);
  return r.json();
 }
 async function mesh(){
  const [head,registry]=await Promise.all([api.rpc.chain.getFinalizedHead(),json('https://gateway.testnet.flop.network/v1/models')]);
  const block=(await api.rpc.chain.getHeader(head)).number.toString();
  const chosen=registry.data.filter(m=>models.includes(m.id)&&/^0x[0-9a-f]{64}$/i.test(m['x-flop']?.model_hash??''));
  const results=await Promise.allSettled(chosen.map(async m=>{
   const query=new URLSearchParams({model:m['x-flop'].model_hash,minExpiry:String(BigInt(block)+31n),limit:'100',offset:'0'});
   const result=await json(MESH+'/api/session-offers?'+query);
   return selectMeshCandidates(result.data,[m],{finalizedBlock:block,includeIndependentForInspection:true});
  }));
  return results.flatMap(r=>r.status==='fulfilled'?r.value:[]);
 }
 async function load(force=false,preferredId=null){
  if(force&&flight){await flight.catch(()=>{});}
  if(force||!cached||clock()>=expires||preferredId&&!cached.tensor.some(m=>m.id===preferredId)){
   if(!flight){
    flight=Promise.allSettled([tensor.load(force,preferredId),mesh()]).then(([t,m])=>{
     cached={tensor:t.status==='fulfilled'?t.value:[],mesh:m.status==='fulfilled'?m.value:[]};expires=clock()+30000;return cached;
    }).finally(()=>{flight=null});
   }
   await flight;
  }
  const result=mergeCandidates(cached?.tensor??[],cached?.mesh??[],{decodeAddress,encodeAddress},preferredId);
  if(!result.length)throw Error('No eligible miner on TensorMesh/FLOPMesh within 5 FLOP');
  return result;
 }
 return{load};
}
