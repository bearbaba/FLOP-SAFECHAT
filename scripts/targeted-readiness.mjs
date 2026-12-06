// Historical settlement candidates are leads, not endorsements or proof of present availability.
import {connectFlopApi} from '@flop-labs/sdk';
import {connectPinnedRpc} from '../src/rpc.mjs';
import {inspectChainRisk} from '../src/chain-risk.mjs';
import {selectMeshCandidates} from '../src/mesh-candidates.mjs';
const targets=[
 {name:'ada-02',miner:'5GeVBuys6RPFED34XjiF2brn4aE6Rphnxu6PVm5N25zysdWh',model:'qwen/qwen3-14b',endpoint:'https://ada-02.trenddddd.com'},
 {name:'no202',miner:'5CD2biTNt2kaPhmg3YSf3rgq4b8Ma9P7RUBrHTafMzKi2NWq',model:'qwen/qwen3-8b',endpoint:'https://no202.flopnode202.shop'}
];
async function json(url){const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
let api;
try{
 api=await connectPinnedRpc(connectFlopApi,{timeoutMs:120000});
 const registry=await json('https://gateway.testnet.flop.network/v1/models');
 const head=await api.rpc.chain.getFinalizedHead(),block=(await api.rpc.chain.getHeader(head)).number.toString();
 for(const t of targets){
  const model=registry.data.find(x=>x.id===t.model);
  if(!model){console.log('TARGET',t.name,'MODEL_ABSENT');continue}
  const feeds=[];
  for(const source of ['https://mailbox.testnet.flop.network','https://flopmesh.com']){
   try{
    const q=new URLSearchParams({miner:t.miner,model:model['x-flop'].model_hash,minExpiry:String(BigInt(block)+31n),limit:'100',offset:'0'});
    const data=await json(source+'/api/session-offers?'+q);
    if(!Array.isArray(data?.data))throw Error('Invalid feed response');
    const candidates=selectMeshCandidates(data.data,[model],{finalizedBlock:block,includeIndependentForInspection:true}).filter(x=>x.miner===t.miner&&x.endpoint===t.endpoint);
    feeds.push({source,candidates:candidates.map(({minimumRaw,expiry})=>({minimumRaw,expiry})),cryptographicVerification:false});
   }catch(e){feeds.push({source,error:String(e.message)})}
  }
  let risk,adHttp;
  try{risk=await inspectChainRisk(api,t.miner)}catch(e){risk={error:e.message}}
  try{const r=await fetch(t.endpoint+'/.well-known/flop-miner-endpoint.json',{redirect:'error',signal:AbortSignal.timeout(12000)});adHttp=r.status;await r.body?.cancel()}catch(e){adHttp=String(e.message)}
  console.log('TARGET',JSON.stringify({name:t.name,block,feeds,risk,adHttp,readyVerified:false,paymentAuthorized:false}));
 }
}catch(e){console.error('TARGET_DIAGNOSTIC',e.message);process.exitCode=1}
finally{await api?.disconnect?.();console.log('PAYMENT_SENT: NO')}
