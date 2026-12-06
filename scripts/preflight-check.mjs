// Run the production discovery and preflight without a signer or a chain submission.
import {connectFlopApi} from '@flop-labs/sdk';
import {decodeAddress,encodeAddress,cryptoWaitReady} from '@polkadot/util-crypto';
import {createDirectSessionRuntime} from '../node_modules/@flop-labs/sdk/dist/compute-channel/direct-session-chain.js';
import {fetchProvenSessionInfo} from '../node_modules/@flop-labs/sdk/dist/compute-channel/peer-info.js';
import {verifyMinerEndpointAd} from '../node_modules/@flop-labs/sdk/dist/miner-admission.js';
import {channelIdV1} from '../node_modules/@flop-labs/sdk/dist/compute-channel/transcript.js';
import {connectPinnedRpc,connectionTimeout} from '../src/rpc.mjs';
import {createMinerDiscovery} from '../src/miners.mjs';
import {createCombinedDiscovery} from '../src/combined-discovery.mjs';
import {createOfferRunner} from '../src/offer-runner.mjs';
import {inspectChainRisk,requireChainRiskScreen} from '../src/chain-risk.mjs';
import {rawFlop,POLICY} from '../src/policy.mjs';
const address=process.argv[2];
let api;
try{
 await cryptoWaitReady();
 if(!address||encodeAddress(decodeAddress(address),42)!==address)throw Error('Provide public Testnet wallet address');
 api=await connectPinnedRpc(connectFlopApi,{timeoutMs:connectionTimeout()});
 const tensor=createMinerDiscovery({decodeAddress,encodeAddress});
 const directory=createCombinedDiscovery({api,tensor,decodeAddress,encodeAddress});
 const candidates=await directory.load(true);
 console.log('DISCOVERY:',JSON.stringify(candidates.map(({model,minFlop,endpoint,indexerUrl})=>({model,minFlop,endpoint,indexerUrl}))));
 const forbid=async()=>{throw Error('DRY RUN: signing or submitting forbidden')};
 const preflight=createOfferRunner({riskScreen:requireChainRiskScreen,createRuntime:createDirectSessionRuntime,verifyAd:verifyMinerEndpointAd,fetchInfo:fetchProvenSessionInfo,channelId:channelIdV1,decodeAddress,runDirectSession:async()=>({preflight:true})});
 let ready=0;
 // Scan every listed candidate, with at most three independent checks in flight.
 async function check(m){
  try{
   const risk=await inspectChainRisk(api,m.miner);
   console.log('CHAIN_RISK:',m.miner,JSON.stringify(risk));
   const result=await preflight({api,signer:{address,signer:{signPayload:forbid,signRaw:forbid}},miner:m.miner,model:m.model,endpoint:m.endpoint,via:'offer',maxFlop:rawFlop(m.minFlop),maxDurationSeconds:POLICY.maxDurationSeconds,maxTokens:POLICY.maxTokens,indexerUrl:m.indexerUrl,prompt:'Read-only diagnostic',onPrepared:forbid});
   if(result.preflight){ready++;console.log('PREFLIGHT_PASS:',m.model,m.minFlop,m.endpoint)}
  }catch(e){console.log('PREFLIGHT_REFUSED:',m.model,m.endpoint,e.message)}
 }
 for(let i=0;i<candidates.length;i+=3)await Promise.all(candidates.slice(i,i+3).map(check));
 console.log('READY:',ready);
 console.log('PAYMENT_SENT: NO');
}catch(e){console.error('DIAGNOSTIC:',e.message);process.exitCode=1}
finally{await api?.disconnect?.()}
