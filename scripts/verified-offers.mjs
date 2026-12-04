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
 const [models,offers]=await Promise.all([json('https://gateway.testnet.flop.network/v1/models'),json(MESH+'/api/session-offers?limit=100')]);
 if(!Array.isArray(models.data)||!Array.isArray(offers.data))throw Error('Unexpected discovery response');
 const candidates=selectMeshCandidates(offers.data,models.data,{finalizedBlock:block});
 console.log(JSON.stringify({finalizedBlock:block,models:models.data.filter(m=>m.id?.startsWith('qwen/')).map(m=>({id:m.id,identity:m['x-flop']?{hash:m['x-flop'].model_hash,precision:m['x-flop'].precision}:null})),candidates:candidates.length}));
 const readOnlyApi=FlopClient.fromApiReadOnly(api).api;
 for(const c of candidates.slice(0,3)){
  try{
   const result=await listDirectSessionOffers({api:readOnlyApi,indexerUrl:MESH,miner:c.miner,modelHash:Buffer.from(c.modelHash.slice(2),'hex'),precision:c.precision,maxFlop:5n*10n**18n});
   const matching=(result.offers??[]).some(r=>signatureHex(r.minerSignature)===c.signature);
   let ad;
   try{
    const d=await json(c.endpoint+'/.well-known/flop-miner-endpoint.json');
    ad={available:true,keys:Object.keys(d),nested:Object.fromEntries(Object.entries(d).filter(([,v])=>v&&typeof v==='object'&&!Array.isArray(v)).map(([k,v])=>[k,Object.keys(v)]))};
   }catch(e){ad={available:false,error:e.message}}
   console.log(JSON.stringify({miner:c.miner,model:c.model,endpoint:c.endpoint,minimumRaw:c.minimumRaw,expiry:c.expiry,verifiedOfferCount:result.offers?.length??0,exactSignatureMatch:matching,endpointAd:ad,paymentAllowed:false}));
  }catch(e){console.log(JSON.stringify({miner:c.miner,model:c.model,error:e.message,paymentAllowed:false}))}
 }
 console.log('READ ONLY: endpoint ads and readiness require separate verification; no session opened.');
}catch(e){console.error('Discovery failed: '+e.message);process.exitCode=1}
finally{await api?.disconnect?.()}
