// Public GET-only health probes. Never sends a claim or uses a wallet.
for(const path of ['/limits','/health','/chain']){
 try{
  const r=await fetch('https://faucet.flop.network'+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(12000),headers:{accept:'application/json'}});
  const contentType=r.headers.get('content-type')||'';
  const report={path,status:r.status,contentType,retryAfter:r.headers.get('retry-after'),eligibilityVerified:false};
  if(r.ok&&/application\/json|\+json/i.test(contentType)){
   const data=await r.json();
   if(path==='/limits')Object.assign(report,{asOf:data.asOf,indexerReady:data.claimService?.indexerReady,genesis:data.claimService?.genesisHash,minimumSpend:data.faucet?.agent?.minimumRefillSpendFlop,pendingGrants:data.faucet?.pendingGrants,statusFaucet:data.faucet?.status});
   else Object.assign(report,{jsonReceived:true});
  }else{await r.body?.cancel();report.jsonReceived=false;}
  console.log('FAUCET_READ',JSON.stringify(report));
 }catch(e){console.log('FAUCET_READ',JSON.stringify({path,error:String(e.message),eligibilityVerified:false}));}
}
console.log('CLAIM_SENT: NO');
