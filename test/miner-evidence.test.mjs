import test from 'node:test';
import assert from 'node:assert/strict';
import {settledMinerInBlock,findRecentSettlement} from '../src/miner-evidence.mjs';
const id='0x'+'a'.repeat(64),hash='0x'+'b'.repeat(64);
const miner={id:'miner-a',miner:'account-a'};
const tx={isSigned:true,signer:'account-a',hash:{toHex:()=>hash},method:{section:'computeChannel',method:'settle',args:[id]}};
const block={block:{extrinsics:[tx]}};
const event=(section,method,data=[],index=0)=>({phase:{isApplyExtrinsic:true,asApplyExtrinsic:{toNumber:()=>index}},event:{section,method,data}});
const success=event('system','ExtrinsicSuccess'),settled=event('computeChannel','Settled',[id]);
test('miner evidence binds signed settle, event, channel and successful extrinsic',()=>{
 assert.deepEqual(settledMinerInBlock(block,[success,settled],[miner],10,hash),[{id:miner.id,miner:miner.miner,block:10,blockHash:hash,channelId:id,txHash:hash}]);
 for(const records of [[success],[settled],[success,event('computeChannel','Settled',['0x'+'c'.repeat(64)])],[success,event('computeChannel','Settled',[id],1)],[success,event('computeChannel','ChannelOpened',[id])]])assert.deepEqual(settledMinerInBlock(block,records,[miner],10,hash),[]);
 assert.deepEqual(settledMinerInBlock(block,[success,settled],[{...miner,miner:'other'}],10,hash),[]);
 assert.deepEqual(settledMinerInBlock(block,[success,settled],[miner,{...miner,id:'different-offer'}],10,hash),[]);
});
test('bounded scan uses finalized head, and returns no recommendation without evidence',async()=>{
 const calls=[];
 const h={toHex:()=>hash};
 const api={rpc:{chain:{getFinalizedHead:async()=>h,getHeader:async()=>({number:{toNumber:()=>100}}),getBlockHash:async n=>{calls.push(n);return h},getBlock:async()=>block}},at:async()=>({query:{system:{events:async()=>[success]}}})};
 const result=await findRecentSettlement(api,[miner],{limit:4});
 assert.equal(result.recommended,null);assert.equal(result.scanned,4);assert.deepEqual(calls,[99,98,97]);
 await assert.rejects(findRecentSettlement(api,[miner],{limit:25}),/Invalid scan bound/);
});


test('unresponsive finalized RPC returns within scan deadline without selecting a miner',async()=>{
 const api={rpc:{chain:{getFinalizedHead:()=>new Promise(()=>{})}}};
 await assert.rejects(findRecentSettlement(api,[miner],{timeoutMs:15}),/Miner scan RPC deadline/);
});
test('scan stops on slow block read without inventing evidence',async()=>{
 const h={toHex:()=>hash};
 const api={rpc:{chain:{getFinalizedHead:async()=>h,getHeader:async()=>({number:{toNumber:()=>100}}),getBlockHash:async()=>h,getBlock:()=>new Promise(()=>{})}},at:async()=>({query:{system:{events:async()=>[success,settled]}}})};
 const r=await findRecentSettlement(api,[miner],{timeoutMs:20});
 assert.equal(r.recommended,null);assert.ok(r.failed>0);assert.equal(r.timedOut,true);
});
