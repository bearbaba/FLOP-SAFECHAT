import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectRecovery,submitTimeout} from '../src/recovery.mjs';
const id='0x'+'a'.repeat(64),hash='0x'+'b'.repeat(64);
const journal={channelId:id,wallet:'agent',miner:'miner'};
const json=v=>({toJSON:()=>v});
function mock({block=1202,state={open:null},agent='agent',turns=null,dispute=null,transcriptRef=null,lockedComputeConsumed=0}={}){
 const c={agent,miner:'miner',state,openedAt:1,sla:{maxDuration:1200},transcriptRef,lockedComputeConsumed};
 return {rpc:{chain:{getFinalizedHead:async()=>hash,getHeader:async()=>({number:{toNumber:()=>block}})}},at:async()=>({query:{computeChannel:{channels:async()=>json(c),channelAuthoredOpenedAt:async()=>json(2),settledTurns:async()=>json(turns),disputes:async()=>json(dispute)}}})};
}
test('timeout checks original agent, finalized block, open state and no settlement',async()=>{
 const check=(opts,wallet='agent')=>inspectRecovery(mock(opts),journal,wallet,x=>x);
 assert.equal((await check({block:1202})).kind,'waiting');
 assert.equal((await check({block:1203})).kind,'timeout');
 assert.equal((await check({block:1203},'another')).kind,'wrong-wallet');
 assert.equal((await check({agent:'another'})).kind,'unknown');
 assert.equal((await check({state:{closed:null}})).kind,'closed');
 for(const opts of [{turns:1},{dispute:{}},{transcriptRef:{}},{lockedComputeConsumed:1},{state:{forceSettled:{}}}])assert.equal((await check({...opts,block:1300})).kind,'blocked');
 assert.equal((await inspectRecovery(mock(),{...journal,channelId:null},'agent',x=>x)).kind,'unknown');
});
function txApi({method='0x0102',fee=1n,refund=true,success=true}={}){
 const tx={method:{toHex:()=> '0x0102'},hash:{toHex:()=>hash},paymentInfo:async()=>({partialFee:{toBigInt:()=>fee}}),signAndSend:async(wallet,{signer},cb)=>{
  await signer.signPayload({method,address:wallet});
  cb({status:{isFinalized:true,asFinalized:{toHex:()=>hash}},events:[...(success?[{event:{section:'system',method:'ExtrinsicSuccess',data:[]}}]:[]),...(refund?[{event:{section:'computeChannel',method:'TimedOutRefunded',data:[id]}}]:[])]});
  return ()=>{};
 }};
 return {tx:{computeChannel:{timeout:channel=>{assert.equal(channel,id);return tx}}}};
}
test('timeout submission binds exact call and requires refund plus success at finalized block',async()=>{
 let signatures=0;const signer={signPayload:async()=>{signatures++;return {signature:'0x'+'b'.repeat(128)}}};
 assert.equal((await submitTimeout(txApi(),id,'agent',signer)).txHash,hash);
 await assert.rejects(submitTimeout(txApi({method:'0x9999'}),id,'agent',signer),/Unexpected recovery call/);
 await assert.rejects(submitTimeout(txApi({fee:30000000000000001n}),id,'agent',signer),/Estimated recovery fee/);
 assert.equal(signatures,1);
 await assert.rejects(submitTimeout(txApi({refund:false}),id,'agent',signer),/without matching refund/);
 await assert.rejects(submitTimeout(txApi({success:false}),id,'agent',signer),/without matching refund/);
});
