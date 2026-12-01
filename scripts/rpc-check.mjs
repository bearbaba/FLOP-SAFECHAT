#!/usr/bin/env node
// Read-only diagnostics. No wallet or miner is loaded, and no transaction is signed.
import dns from 'node:dns/promises';
import net from 'node:net';
import {connectPinnedRpc,connectionTimeout} from '../src/rpc.mjs';
import {POLICY} from '../src/policy.mjs';

const hostname=new URL(POLICY.rpc).hostname;
console.log('\nFLOP SafeChat · official Testnet RPC diagnostics (READ ONLY)');
console.log('Endpoint: '+POLICY.rpc);
console.log('Expected genesis: '+POLICY.genesis);
try{
 const hosts=await dns.lookup(hostname,{all:true});
 console.log('[DNS] Resolved '+hosts.length+' address(es)');
}catch(e){console.error('[DNS] Failed: '+String(e?.message||e));}
try{
 await new Promise((resolve,reject)=>{
  const conn=net.connect({host:hostname,port:443});
  const timer=setTimeout(()=>{conn.destroy();reject(Error('TCP port 443 timed out'))},7000);
  conn.once('connect',()=>{clearTimeout(timer);conn.destroy();resolve()});
  conn.once('error',e=>{clearTimeout(timer);reject(e)});
 });
 console.log('[TCP] Port 443 reachable. (This does not prove WebSocket RPC is healthy.)');
}catch(e){console.error('[TCP] Cannot connect to port 443: '+String(e?.message||e));}

let api;
try{
 const sdk=await import('@flop-labs/sdk');
 api=await connectPinnedRpc(sdk.connectFlopApi,{timeoutMs:connectionTimeout()});
 const header=await api.rpc.chain.getHeader();
 console.log('[RPC] SUCCESS: chain block '+header.number.toString()+'; genesis verified');
 console.log('[RPC] Testnet is reachable from this machine. If an inference is unresolved, check its on-chain channel before repeating any payment.');
}catch(e){
 console.error('[RPC] UNAVAILABLE: '+String(e?.message||e));
 console.error('[NEXT] Try this read-only check again on a different network (e.g. mobile hotspot).');
 console.error('[NEXT] If the RPC is down for everyone, wait for FLOP Labs to restore the official Testnet endpoint.');
 console.error('[SAFETY] Never use the Devnet RPC as a substitute and never paste a seed/private key.');
 process.exitCode=1;
}finally{try{await api?.disconnect?.()}catch{}}
