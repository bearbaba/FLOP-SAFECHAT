import test from 'node:test';
import assert from 'node:assert/strict';
import {createCombinedDiscovery} from '../src/combined-discovery.mjs';
const hash='0x'+'ab'.repeat(32);
const miner='5DegktgyqcFjEwYZSe9QxSc8rHSz26w9xe3K94yQRoGUmXKG';
const row={offer:{miner,modelHash:hash,precision:2,minEscrow:'4500000000000000000',expiry:'200'},endpoint:'https://miner.example.com',minerSignature:'0x'+'a1'.repeat(64)};
function fixture(rows,{fail=false,official=[]}={}){
 return createCombinedDiscovery({
  api:{rpc:{chain:{getFinalizedHead:async()=>1,getHeader:async()=>({number:100})}}},
  tensor:{load:async()=>{throw Error('no affordable TensorMesh offers')}},
  decodeAddress:x=>x,encodeAddress:x=>x,
  fetchImpl:async url=>({ok:!fail||url.includes('/v1/models'),status:503,json:async()=>({data:url.includes('/v1/models')?[{id:'qwen/qwen3-14b','x-flop':{model_hash:hash,precision:2}}]:url.includes('mailbox.testnet.flop.network')?official:rows})})
 });
}
test('empty discovery distinguishes unapproved endpoints from no affordable offer',async()=>{
 await assert.rejects(fixture([row]).load(true),/1 offers within cap, all endpoints outside approved list/);
 await assert.rejects(fixture([]).load(true),/No usable offer: TensorMesh 0, signed feed candidates 0 within cap/);
});
test('failed mesh queries are not reported as zero offers',async()=>{
 await assert.rejects(fixture([],{fail:true}).load(true),/Offer feed unavailable/);
});
test('an affordable approved endpoint remains selectable as a candidate, not a readiness proof',async()=>{
 const found=await fixture([{...row,endpoint:'https://m49.flopmesh.com'}]).load(true);
 assert.equal(found.length,1);assert.equal(found[0].minFlop,'4.500000');assert.equal(found[0].indexerUrl,'https://flopmesh.com');
});

test('official mailbox is preferred for identical candidate and preserves the signed feed source',async()=>{
 const candidate={...row,endpoint:'https://m49.flopmesh.com'};
 const found=await fixture([candidate],{official:[candidate]}).load(true);
 assert.equal(found.length,1);assert.equal(found[0].indexerUrl,'https://mailbox.testnet.flop.network');
});
