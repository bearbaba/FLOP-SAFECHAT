#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {POLICY,validateMiners} from './src/policy.mjs';
import {createEngine} from './src/engine.mjs';
import {createLocalServer} from './src/http.mjs';
import {createMinerDiscovery} from './src/miners.mjs';
import {connectPinnedRpc,connectionTimeout} from './src/rpc.mjs';

if(Number(process.versions.node.split('.')[0])<22)throw Error('Node.js 22+ required');
const sdk=await import('@flop-labs/sdk');
const {decodeAddress,encodeAddress,cryptoWaitReady}=await import('@polkadot/util-crypto');
await cryptoWaitReady();
let chain;
try{
 chain=await connectPinnedRpc(sdk.connectFlopApi,{timeoutMs:connectionTimeout()});
}catch(error){
 console.error('\n[SafeChat] '+error.message);
 console.error('[SafeChat] RPC is external infrastructure. No wallet signing or new payment was initiated by this failed startup.');
 console.error('[SafeChat] Check your connection, or run: npm.cmd run rpc:check');
 process.exitCode=1;
 // Avoid a raw unhandled stack trace when the public RPC is unavailable.
} 
if(!chain)process.exit(1);
const miners=validateMiners(JSON.parse(fs.readFileSync('config/miners.json','utf8')));
for(const m of miners){if(encodeAddress(decodeAddress(m.miner),42)!==m.miner)throw Error('Invalid Testnet miner account in config: '+m.id)}
const directory=createMinerDiscovery({decodeAddress,encodeAddress});
const engine=createEngine({sdk,api:chain,decodeAddress,encodeAddress,miners,discoverMiners:directory.load,journalFile:path.resolve('.local/session-journal.json')});
const token=crypto.randomBytes(24).toString('hex');
const server=createLocalServer(engine,token);
server.listen(POLICY.port,POLICY.host,()=>{
 console.log('FLOP SafeChat local server: http://127.0.0.1:'+POLICY.port+'/');
 console.log('Browser wallet only. NO seed phrase import. Spend cap: '+POLICY.spendCap+' Test FLOP per session.');
 console.log('Finding Testnet miner offers from a third-party directory. SDK validates registry identity and receipt.');
 console.log('Signed offer required; no force-open fallback. Inspect every SubWallet signing request.');
});
