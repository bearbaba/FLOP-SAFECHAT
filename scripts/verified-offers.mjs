// Signer-free; no payment and no session open. Verify offer terms against finalized chain.
import {FlopClient,connectFlopApi,listDirectSessionOffers} from '@flop-labs/sdk';
import {connectPinnedRpc,connectionTimeout} from '../src/rpc.mjs';
import {selectMeshCandidates,signatureHex,MESH} from '../src/mesh-candidates.mjs';
async function json(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status+' '+new URL(url).hostname);
 return r.json();
}
let api;
try{
 api=await connectPinnedRpc(connectFlopApi,{timeoutMs:connectionTimeout()});
 const head=await api.rpc.chain.getFinalizedHead();
 const block=(await api.rpc.chain.getHeader(head)).number.toString();
 const models=await json('https://gateway.testnet.flop.network/v1/models');
 if(!Array.isArray(models.data))throw Error('Unexpected model response');
 const supported=new Set(['qwen/qwen3-14b','qwen/qwen3-8b','qwen/qwen3-4b','qwen/qwen3-1.7b']);
 const selected=models.data.filter(m=>supported.has(m.id)&&/^0x[0-9a-f]{64}$/i.test(m['x-flop']?.model_hash??''));
 const sources=['https://mailbox.testnet.flop.network',MESH];
 const groups=await Promise.all(sources.flatMap(source=>selected.map(async m=>{
  try{
   const query=new URLSearchParams({model:m['x-flop'].model_hash,minExpiry:String(BigInt(block)+31n),limit:'100',offset:'0'});
   const offers=await json(source+'/api/session-offers?'+query);
   if(!Array.isArray(offers.data))throw Error('Unexpected offer response');
   const rows=offers.data;
   const eligible=selectMeshCandidates(rows,[m],{finalizedBlock:block,includeIndependentForInspection:true});
   console.log(JSON.stringify({source,model:m.id,rows:rows.length,candidates:eligible.length,sample:rows.slice(0,3).map(r=>({expiry:r.offer?.expiry??null,minEscrow:r.offer?.minEscrow??null,endpoint:r.endpoint??null,signatureLength:typeof r.minerSignature==='string'?r.minerSignature.length:null,precision:r.offer?.precision??null,minerType:typeof(r.offer?.miner??r.miner)}))}));
   return eligible.map(c=>({...c,source}));
  }catch(e){console.log(JSON.stringify({source,model:m.id,error:e.message}));return []}
 })));
 const candidates=groups.flat().sort((a,b)=>BigInt(a.minimumRaw)<BigInt(b.minimumRaw)?-1:BigInt(a.minimumRaw)>BigInt(b.minimumRaw)?1:0);
 console.log(JSON.stringify({finalizedBlock:block,candidates:candidates.length}));
 const readOnlyApi=FlopClient.fromApiReadOnly(api).api;
 let exactMatches=0;
 const targets=[...sources.flatMap(source=>candidates.filter(c=>c.source===source).slice(0,5))];
 for(const c of targets){
  try{
   const result=await listDirectSessionOffers({api:readOnlyApi,indexerUrl:c.source,miner:c.miner,modelHash:Buffer.from(c.modelHash.slice(2),'hex'),precision:c.precision,maxFlop:5n*10n**18n});
   const matchingRow=(result.offers??[]).find(r=>signatureHex(r.minerSignature)===c.signature);
   const matching=!!matchingRow;
   if(matching)exactMatches++;
   console.log(JSON.stringify({source:c.source,miner:c.miner,model:c.model,endpoint:c.endpoint,maxDurationBlocks:matchingRow?String(matchingRow.offer.maxDuration):null,maxTurns:matchingRow?String(matchingRow.offer.maxTurns):null,minimumRaw:c.minimumRaw,expiry:c.expiry,verifiedOfferCount:result.offers?.length??0,exactSignatureMatch:matching,endpointStatus:'UNVERIFIED_METADATA',paymentAllowed:false}));
  }catch(e){console.log(JSON.stringify({miner:c.miner,model:c.model,error:e.message,paymentAllowed:false}))}
 }
 console.log('SIGNED_MATCHES:',exactMatches);
 console.log('PAYMENT_SENT: NO');
 console.log('READ ONLY: no miner endpoint was contacted; endpoint authorization and readiness require separate verification; no session opened.');
}catch(e){console.error('Discovery failed: '+e.message);process.exitCode=1}
finally{await api?.disconnect?.()}
