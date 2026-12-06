import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMeshCandidates} from '../src/mesh-candidates.mjs';
const hash='0x'+'ab'.repeat(32);
const miner='5DegktgyqcFjEwYZSe9QxSc8rHSz26w9xe3K94yQRoGUmXKG';
const models=[{id:'qwen/qwen3-14b','x-flop':{model_hash:hash,precision:2}}];
const row={offer:{miner,modelHash:hash,precision:2,minEscrow:'4500000000000000000',expiry:'200'},endpoint:'https://m49.flopmesh.com',minerSignature:'0x'+'a1'.repeat(64)};
test('mesh candidate must have matching model hash and precision, fresh expiry, strict host, signature shape and affordable escrow',()=>{
 const pick=rows=>selectMeshCandidates(rows,models,{finalizedBlock:'100'});
 assert.equal(pick([row]).length,1);
 for(const bad of [
 {...row,endpoint:'https://m49.flopmesh.com.evil.test'},
 {...row,minerSignature:'0x1234'},
 {...row,offer:{...row.offer,expiry:'130'}},
 {...row,offer:{...row.offer,minEscrow:'5000000000000000001'}},
 {...row,offer:{...row.offer,minEscrow:'20000000001'}},
 {...row,offer:{...row.offer,precision:1}},
 {...row,ready:false}
 ])assert.deepEqual(pick([bad]),[]);
});
