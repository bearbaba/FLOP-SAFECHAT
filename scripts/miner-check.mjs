// Public, read-only discovery diagnostics. No signer, wallet, or channel.
const sources=[
 ['TensorMesh candidates','https://flop.tensormesh.app/api/miners'],
 ['Official mailbox offers','https://mailbox.testnet.flop.network/api/session-offers?limit=10'],
 ['FLOPMesh community offers','https://flopmesh.com/api/session-offers?limit=10']
];
const supported=new Set(['qwen/qwen3-14b','qwen/qwen3-8b','qwen/qwen3-4b','qwen/qwen3-1.7b']);
function rawAmount(value){
 const s=String(value??'');
 return /^\d+$/.test(s)?BigInt(s):null;
}
function flop(raw){
 if(raw===null)return null;
 return (raw/10n**18n).toString()+'.'+(raw%10n**18n).toString().padStart(18,'0').replace(/0+$/,'').padEnd(1,'0');
}
await Promise.all(sources.map(async ([source,url])=>{
 try{
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/json'}});
  if(!res.ok){console.log(JSON.stringify({source,http:res.status}));return}
  const body=await res.json();
  if(!Array.isArray(body.data)){console.log(JSON.stringify({source,error:'unexpected data shape',keys:Object.keys(body).slice(0,20)}));return}
  const rows=body.data;
  const summary=rows.slice(0,10).map(r=>{
   const o=r.offer??{};
   const n=Number(r.minEscrowFlop??r.min_escrow_flop);
   const raw=rawAmount(o.minEscrow);
   return {miner:r.miner??o.miner??null,model:r.model??o.modelHash??o.model??null,
    precision:o.precision??null,endpoint:r.endpoint??null,ready:r.ready??null,acceptingNow:r.acceptingNow??null,
    minimum:Number.isFinite(n)?n:flop(raw),expiry:o.expiry??null,
    signedOffer:typeof r.minerSignature==='string'};
  });
  const stats=source==='TensorMesh candidates'?{
   busy:rows.filter(r=>r.ready===false||r.acceptingNow===false).length,
   supportedModel:rows.filter(r=>supported.has(r.model)).length,
   withinBudget:rows.filter(r=>{const n=Number(r.minEscrowFlop??r.min_escrow_flop);return Number.isFinite(n)&&n>=0.01&&n<=5}).length
  }:undefined;
  console.log(JSON.stringify({source,http:res.status,rows:rows.length,stats,sample:summary},null,2));
 }catch(e){console.log(JSON.stringify({source,error:String(e?.message??e)}))}
}));
console.log('READ ONLY: listings are not proof of valid signatures, finalized eligibility, or endpoint readiness.');
