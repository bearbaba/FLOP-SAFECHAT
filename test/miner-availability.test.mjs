import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMinerDirectory} from '../src/miners.mjs';

const miner='5HbRKi8QKrfUVJ5HDCm5uskkJH3CHxS2WEAoptaULsH7jGHG';
const codec={decodeAddress:a=>a,encodeAddress:a=>a};
const offer={miner,model:'qwen/qwen3-14b',endpoint:'https://m46.flopmesh.com',minEscrowFlop:'4.5',ready:true};

test('ready but explicitly busy miners are not selectable',()=>{
 assert.deepEqual(parseMinerDirectory({data:[{...offer,acceptingNow:false}]},codec),[]);
});
test('available candidate within budget is retained',()=>{
 const list=parseMinerDirectory({data:[{...offer,acceptingNow:true}]},codec);
 assert.equal(list.length,1);
 assert.equal(list[0].minFlop,'4.5');
});
test('miners above the budget are excluded',()=>{
 assert.deepEqual(parseMinerDirectory({data:[{...offer,acceptingNow:true,minEscrowFlop:'10.5'}]},codec),[]);
});
