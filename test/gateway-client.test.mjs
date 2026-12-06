import test from 'node:test';
import assert from 'node:assert/strict';
import {createGatewayClient} from '../src/gateway-client.mjs';
const key='flop_test_fake_key_only',body={mode:'free',key,model:'qwen/qwen3-8b',messages:[{role:'user',content:'Hello'}],maxTokens:128,confirm:true};
test('free broker and gateway requests use only fixed official origins, with no settlement claim',async()=>{
 const calls=[];const g=createGatewayClient({fetchImpl:async(url,init)=>{calls.push({url,init});return{ok:true,json:async()=>url.endsWith('/models')?{data:[{id:'qwen/qwen3-8b'}]}:{choices:[{message:{content:'Hello from test fixture'}}]}}}});
 assert.deepEqual(await g.models(body),{models:['qwen/qwen3-8b']});const a=await g.chat(body);assert.equal(a.walletSettlementVerified,false);assert.equal(a.voucherVerified,false);
 await g.chat({...body,mode:'gateway'});assert.equal(calls[0].url,'https://broker.testnet.flop.network/v1/models');assert.equal(calls[1].url,'https://broker.testnet.flop.network/v1/chat/completions');assert.equal(calls[2].url,'https://gateway.testnet.flop.network/v1/chat/completions');assert.equal(calls[2].init.redirect,'error');
});
test('invalid modes, absent confirmation and bad message roles never contact provider',async()=>{let n=0;const g=createGatewayClient({fetchImpl:async()=>{n++}});for(const b of [{...body,mode:'https://evil.example'},{...body,confirm:false},{...body,messages:[{role:'system',content:'x'}]}])await assert.rejects(g.chat(b));assert.equal(n,0)});
test('rate limits and upstream errors do not echo key and do not retry',async()=>{let n=0;const g=createGatewayClient({fetchImpl:async()=>{n++;return {ok:false,status:429,json:async()=>({key})}}});await assert.rejects(g.chat(body),/HTTP 429/);assert.equal(n,1)});
test('parallel paid allowance requests are rejected rather than queued or retried',async()=>{let release;const g=createGatewayClient({fetchImpl:async()=>{await new Promise(r=>release=r);return{ok:true,json:async()=>({choices:[{message:{content:'OK'}}]})}}});const a=g.chat(body);await assert.rejects(g.chat(body),/active/);release();await a});
