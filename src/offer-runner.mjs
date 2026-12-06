import {httpsEndpoint} from './policy.mjs';
import {signatureHex} from './mesh-candidates.mjs';
// Explicit origins observed in live directory diagnostics. These are candidates,
// not trusted miners: each must pass a fresh SDK offer and readiness check.
const observedHosts=new Set([
 'no201.flopnode202.shop','miner.anguschen.org','miner2.anguschen.org',
 'miner.shachopra.xyz','miner2.flopturnriver.dev','miner12.flopturnriver.dev',
 'miner13.flopturnriver.dev','m2.flop.outcrop.vc','m10.gpupark.xyz','m14.gpupark.xyz'
]);
export function allowedPaidEndpoint(value){
 const endpoint=httpsEndpoint(value),host=new URL(endpoint).hostname;
 if(observedHosts.has(host)||/^m[0-9]+\.flopmesh\.com$/.test(host)||/^edge-[0-9]+\.f\.tensormesh\.app$/.test(host))return endpoint;
 throw Error('Miner endpoint is not in the approved provider list');
}
const hex=v=>signatureHex(v);
const eq=(a,b)=>!!hex(a)&&hex(a)===hex(b);
export function createOfferRunner({runDirectSession,createRuntime,verifyAd,fetchInfo,channelId,decodeAddress,fetchImpl=fetch,clock=Date.now}){
 return async function run(options){
  const {onPrepared,beforeOpen,...input}=options;
  let submitted=false;
  try{
   if(input.via!=='offer'||typeof onPrepared!=='function')throw Error('Signed offer and durable journal required');
   const endpoint=allowedPaidEndpoint(input.endpoint);
   const rt=await createRuntime(input);
   const identity=await rt.resolveIdentity();
   const offers=await rt.offers(identity);
   const sameAccount=(a,b)=>eq(typeof a==='string'?decodeAddress(a):a,typeof b==='string'?decodeAddress(b):b);
   const signed=offers.find(({offer:o})=>!o.forward&&sameAccount(o.miner,input.miner)&&eq(o.modelHash,identity.modelHash)&&o.precision===identity.precision&&o.minEscrow<=input.maxFlop&&(input.maxDurationSeconds===undefined||o.maxDuration>=rt.maxDuration));
   if(!signed)throw Error('No current signed offer matches this miner, model, escrow and duration');
   const o=signed.offer;
   const exactFetch=async (url,init={})=>{
    const target=new URL(typeof url==='string'||url instanceof URL?url:url.url);
    if(target.origin!==endpoint)throw Error('Unexpected endpoint origin');
    return fetchImpl(url,{...init,redirect:'error',signal:init.signal??AbortSignal.timeout(12000)});
   };
   const validAd=ad=>!!ad&&sameAccount(ad.account,input.miner)&&ad.endpoint===endpoint&&eq(ad.enclaveKey,o.enclaveKey)&&eq(ad.genesisHash,rt.genesisHash)&&Number.isSafeInteger(Number(ad.issuedAtMs))&&clock()-Number(ad.issuedAtMs)<=600000&&Number(ad.issuedAtMs)<=clock()+30000;
   // Public discovery only. Never send credentials or try to bypass a worker's 401.
   const response=await exactFetch(endpoint+'/.well-known/flop-miner-endpoint.json');
   let ad;
   if(response.ok){
    ad=await verifyAd(await response.json(),rt.genesisHash);
   }else if([401,403,404].includes(response.status)){
    // Experimental public mailbox read route. Availability and response shape vary.
    // A signed advertisement from this feed is still untrusted until verified.
    const mailbox=new URL('https://mailbox.testnet.flop.network/api/endpoint-ads');
    mailbox.searchParams.set('miner',input.miner);
    const read=await fetchImpl(mailbox.toString(),{redirect:'error',signal:AbortSignal.timeout(12000),headers:{accept:'application/json'}});
    if(!read.ok)throw Error('Miner ad HTTP '+response.status+'; public mailbox ad HTTP '+read.status+'; no authorized endpoint proof');
    const payload=await read.json();
    const rows=Array.isArray(payload?.data)?payload.data:Array.isArray(payload)?payload:[payload?.data??payload];
    for(const row of rows.slice(0,20)){
     try{
      const verified=await verifyAd(row,rt.genesisHash);
      if(validAd(verified)){ad=verified;break}
     }catch{/* Ignore malformed or mismatched signed records. */}
    }
   }else throw Error('Miner endpoint advertisement HTTP '+response.status);
   if(!validAd(ad))throw Error('Miner advertisement identity, key or freshness mismatch');
   // SDK verifies a fresh challenge against exact chain/account/enclave/model.
   const info=await fetchInfo(endpoint,{genesisHash:rt.genesisHash,account:decodeAddress(input.miner),minerAddress:input.miner,enclaveKey:o.enclaveKey,modelIdentity:identity},exactFetch,AbortSignal.timeout(15000),2);
   const model=info?.modelIdentity;
   if(!info?.isReady||!sameAccount(info.minerAddress,input.miner)||!eq(info.enclaveKey,o.enclaveKey)||!model||model.requestedSlug!==input.model||model.registryModel!==identity.registryModel||model.registryVersion!==identity.registryVersion||!eq(model.modelHash,identity.modelHash)||!eq(model.measuredRoot,identity.measuredRoot)||!eq(model.decodePolicyHash,identity.decodePolicyHash)||model.precision!==identity.precision)throw Error('Miner readiness or registry model identity mismatch');
   const chain=new Proxy(rt.chain,{get(target,prop){
    if(prop==='forceOpen')return async()=>{throw Error('Force-open disabled')};
    if(prop==='openChannelWithOffer')return async open=>{
     if(!eq(open.minerSignature,signed.minerSignature)||open.offer.nonce!==o.nonce||open.escrow!==input.maxFlop)throw Error('Selected offer changed');
     const id=channelId(rt.genesisHash,decodeAddress(rt.agentAddress),decodeAddress(input.miner),o.nonce);
     await onPrepared({channelId:id}); // atomic journal callback runs before chain submission
     submitted=true;
     return target.openChannelWithOffer(open);
    };
    const v=Reflect.get(target,prop,target);return typeof v==='function'?v.bind(target):v;
   }});
   const runtime=Object.assign(Object.create(rt),{resolveIdentity:async()=>identity,offers:async()=>[signed],chain});
   // SDK 0.15.0 explicitly forbids onPrepared with via=offer. The wrapped
   // chain call above persists the deterministic channel ID instead.
   return await runDirectSession({...input,beforeOpen:async(method,args)=>{
    if(!['openChannelWithOffer','openChannelWithProfiledOffer'].includes(method)||!eq(args?.[1],signed.minerSignature))throw Error('Selected signed offer changed or unsupported open method');
    if(typeof beforeOpen==='function')await beforeOpen(method,args);
   }},runtime);
  }catch(error){
   if(!submitted){const e=new Error('Preflight refused; no channel submitted: '+String(error?.message??error),{cause:error});e.code='SAFECHAT_PREFLIGHT_REFUSED';throw e}
   throw error;
  }
 };
}
