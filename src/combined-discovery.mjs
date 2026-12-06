import crypto from 'node:crypto';
import {POLICY,validateMiners} from './policy.mjs';
import {MESH,selectMeshCandidates} from './mesh-candidates.mjs';
import {allowedPaidEndpoint} from './offer-runner.mjs';
export const MAILBOX='https://mailbox.testnet.flop.network';
const models=['qwen/qwen3-1.7b','qwen/qwen3-4b','qwen/qwen3-8b','qwen/qwen3-14b'];
function minimum(raw){
 const micro=(BigInt(raw)+999999999999n)/1000000000000n;
 return (micro/1000000n).toString()+'.'+(micro%1000000n).toString().padStart(6,'0');
}
export function mergeCandidates(tensor,mesh,{decodeAddress,encodeAddress},preferredId,official=[]){
 const all=new Map();
 const add=(m,indexerUrl)=>{
  try{
   if(encodeAddress(decodeAddress(m.miner),42)!==m.miner)return;
   allowedPaidEndpoint(m.endpoint);
   const [clean]=validateMiners([m]);
   const old=all.get(clean.id);
   if(!old||indexerUrl===MAILBOX||(old.indexerUrl!==MAILBOX&&Number(clean.minFlop)<Number(old.minFlop)))all.set(clean.id,{...clean,indexerUrl});
  }catch{}
 };
 for(const m of tensor)add(m,POLICY.indexer);
 for(const [c,indexer] of [...official.map(c=>[c,MAILBOX]),...mesh.map(c=>[c,MESH])]){
  const id='miner-'+crypto.createHash('sha256').update(c.miner+'|'+c.model+'|'+c.endpoint).digest('hex').slice(0,12);
  add({id,miner:c.miner,model:c.model,endpoint:c.endpoint,minFlop:minimum(c.minimumRaw),label:c.model.split('/')[1]+' · '+c.miner.slice(0,7)+'…'},indexer);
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
 async function signedFeed(source){
  const [head,registry]=await Promise.all([api.rpc.chain.getFinalizedHead(),json('https://gateway.testnet.flop.network/v1/models')]);
  const block=(await api.rpc.chain.getHeader(head)).number.toString();
  const chosen=registry.data.filter(m=>models.includes(m.id)&&/^0x[0-9a-f]{64}$/i.test(m['x-flop']?.model_hash??''));
  const results=await Promise.allSettled(chosen.map(async m=>{
   const query=new URLSearchParams({model:m['x-flop'].model_hash,minExpiry:String(BigInt(block)+31n),limit:'100',offset:'0'});
   const result=await json(source+'/api/session-offers?'+query);
   if(!Array.isArray(result?.data))throw Error('Invalid signed offer response');
   return selectMeshCandidates(result.data,[m],{finalizedBlock:block,includeIndependentForInspection:true});
  }));
  const candidates=results.flatMap(r=>r.status==='fulfilled'?r.value:[]);
  const failed=results.filter(r=>r.status==='rejected').length;
  if(chosen.length===0||failed===chosen.length)throw Error(source+' model queries unavailable: '+String(results.find(r=>r.status==='rejected')?.reason?.message??'no registered supported model'));
  return {candidates,failed,queried:chosen.length};
 }
 async function load(force=false,preferredId=null){
  if(force&&flight){await flight.catch(()=>{});}
  if(force||!cached||clock()>=expires||preferredId&&!cached.tensor.some(m=>m.id===preferredId)){
   if(!flight){
    flight=Promise.allSettled([tensor.load(force,preferredId),signedFeed(MESH),signedFeed(MAILBOX)]).then(([t,m,o])=>{
     cached={official:o.status==='fulfilled'?o.value.candidates:[],officialError:o.status==='rejected'?String(o.reason?.message??o.reason).slice(0,160):null,officialFailed:o.status==='fulfilled'?o.value.failed:0,tensor:t.status==='fulfilled'?t.value:[],mesh:m.status==='fulfilled'?m.value.candidates:[],tensorError:t.status==='rejected'?String(t.reason?.message??t.reason).slice(0,120):null,meshError:m.status==='rejected'?String(m.reason?.message??m.reason).slice(0,120):null,meshFailed:m.status==='fulfilled'?m.value.failed:0};expires=clock()+30000;return cached;
    }).finally(()=>{flight=null});
   }
   await flight;
  }
  const result=mergeCandidates(cached?.tensor??[],cached?.mesh??[],{decodeAddress,encodeAddress},preferredId,cached?.official??[]);
  if(!result.length){
   const inspected=(cached?.mesh?.length??0)+(cached?.official?.length??0);
   const approved=[...(cached?.mesh??[]),...(cached?.official??[])].filter(m=>{try{allowedPaidEndpoint(m.endpoint);return true}catch{return false}}).length;
   if(inspected&&!approved)throw Error(inspected+' offers within cap, all endpoints outside approved list. No payment.');
   if(cached?.meshError||cached?.officialError)throw Error('Offer feed unavailable: mailbox '+(cached?.officialError??'no eligible candidate')+'; FLOPMesh '+(cached?.meshError??'no eligible candidate')+'; TensorMesh '+(cached?.tensorError??'no eligible candidate'));
   if(cached?.meshFailed||cached?.officialFailed)throw Error('No usable miner; '+((cached?.meshFailed??0)+(cached?.officialFailed??0))+' offer model queries failed. No payment.');
   throw Error('No usable offer: TensorMesh '+(cached?.tensor?.length??0)+', signed feed candidates '+inspected+' within cap, '+approved+' approved endpoints.');
  }
  return result;
 }
 return{load};
}
