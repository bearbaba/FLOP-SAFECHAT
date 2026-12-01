#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {POLICY,validateMiners} from './src/policy.mjs';
import {createEngine} from './src/engine.mjs';
import {createLocalServer} from './src/http.mjs';

if(Number(process.versions.node.split('.')[0])<22)throw Error('Node.js 22+ required');
const sdk=await import('@flop-labs/sdk');
const {decodeAddress,encodeAddress,cryptoWaitReady}=await import('@polkadot/util-crypto');
await cryptoWaitReady();
const chain=await sdk.connectFlopApi(POLICY.rpc,undefined,{expectedGenesisHash:POLICY.genesis});
if(chain.genesisHash.toHex().toLowerCase()!==POLICY.genesis)throw Error('FLOP genesis mismatch — do not sign');
const miners=validateMiners(JSON.parse(fs.readFileSync('config/miners.json','utf8')));
for(const m of miners){if(encodeAddress(decodeAddress(m.miner),42)!==m.miner)throw Error('Invalid Testnet miner account in config: '+m.id)}
const engine=createEngine({sdk,api:chain,decodeAddress,encodeAddress,miners,journalFile:path.resolve('.local/session-journal.json')});
const token=crypto.randomBytes(24).toString('hex');
const server=createLocalServer(engine,token);
server.listen(POLICY.port,POLICY.host,()=>{
 console.log('FLOP SafeChat local server: http://127.0.0.1:'+POLICY.port+'/');
 console.log('Browser wallet only. NO seed phrase import. Spend cap: 0.95 Test FLOP per session.');
 console.log('Miners configured:',miners.length,'  Always inspect SubWallet signatures.');
});
