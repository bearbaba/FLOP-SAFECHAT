import test from 'node:test';
import assert from 'node:assert/strict';
import {POLICY} from '../src/policy.mjs';
import {connectPinnedRpc,connectionTimeout,DEFAULT_RPC_TIMEOUT_MS} from '../src/rpc.mjs';

const logger={info(){}};
test('RPC uses a longer bounded timeout with the official Testnet genesis pin',async()=>{
 let args;
 const api={genesisHash:{toHex:()=>POLICY.genesis}};
 const result=await connectPinnedRpc(async(...values)=>{args=values;return api},{logger});
 assert.equal(result,api);
 assert.equal(args[0],'wss://testnet.flop.network');
 assert.equal(args[1],undefined);
 assert.equal(args[2].expectedGenesisHash,POLICY.genesis);
 assert.equal(args[2].timeoutMs,60000);
 assert.equal(DEFAULT_RPC_TIMEOUT_MS,60000);
});
test('RPC timeout override validates bounds',()=>{
 assert.equal(connectionTimeout({}),60000);
 assert.equal(connectionTimeout({FLOP_RPC_TIMEOUT_MS:'60000'}),60000);
 for(const value of ['10','9.5','0','200000','Infinity','NaN','60s','10000.01','-2']){
  assert.throws(()=>connectionTimeout({FLOP_RPC_TIMEOUT_MS:value}));
 }
});
test('RPC cannot start if the network genesis differs',async()=>{
 let disconnected=false;
 await assert.rejects(connectPinnedRpc(async()=>({genesisHash:{toHex:()=>('0x'+'ab'.repeat(32))},disconnect:async()=>{disconnected=true}}),{logger}),/genesis mismatch/);
 assert.equal(disconnected,true);
});
test('upstream timeout is reported clearly without falling back to another chain',async()=>{
 let calls=0;
 await assert.rejects(connectPinnedRpc(async()=>{calls++;throw Error('timed out after 45 seconds')},{logger}),/Run "npm.cmd run rpc:check"/);
 assert.equal(calls,1,'never silently switches to an alternate RPC');
});
test('SDK explicit GENESIS_MISMATCH must not be treated as transient connectivity failure',async()=>{
 const error=Object.assign(new Error('Wrong genesis'),{code:'GENESIS_MISMATCH'});
 await assert.rejects(connectPinnedRpc(async()=>{throw error},{logger}),/genesis mismatch/);
});
