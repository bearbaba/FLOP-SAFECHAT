import {POLICY} from './policy.mjs';

// This client is intentionally pinned to the ONE officially published FLOP
// Testnet RPC. A different chain/provider is never used as a silent fallback.
export const DEFAULT_RPC_TIMEOUT_MS=60_000;
export function connectionTimeout(env=process.env){
 const value=env.FLOP_RPC_TIMEOUT_MS;
 if(value===undefined||value==='')return DEFAULT_RPC_TIMEOUT_MS;
 const n=Number(value);
 if(!Number.isSafeInteger(n)||n<10_000||n>120_000){
  throw new Error('FLOP_RPC_TIMEOUT_MS must be an integer between 10000 and 120000 (milliseconds)');
 }
 return n;
}
export async function connectPinnedRpc(connectFlopApi,{timeoutMs=DEFAULT_RPC_TIMEOUT_MS,logger=console}={}){
 if(typeof connectFlopApi!=='function')throw new Error('Missing official FLOP SDK connectFlopApi');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<10_000||timeoutMs>120_000)throw new Error('Invalid FLOP Testnet RPC timeout');
 logger.info('[RPC] Connecting to official FLOP Testnet '+POLICY.rpc+' (timeout '+Math.round(timeoutMs/1000)+'s; SDK may retry within this limit)');
 let api;
 try{
  api=await connectFlopApi(POLICY.rpc,undefined,{timeoutMs,expectedGenesisHash:POLICY.genesis});
 }catch(e){
  if(/unsupported runtime spec version/i.test(String(e?.message||e)))throw new Error('FLOP Testnet runtime changed. Update the pinned FLOP SDK and run npm run rpc:check before starting SafeChat. No payment started.',{cause:e});
  if(e?.code==='GENESIS_MISMATCH')throw new Error('FLOP Testnet genesis mismatch — refused connection. Never sign.',{cause:e});
  throw new Error('FLOP Testnet RPC is unreachable or overloaded. The server cannot safely start a payment session. Run "npm.cmd run rpc:check", or test connectivity to testnet.flop.network port 443. Do not switch to Devnet or an unverified RPC. Original error: '+String(e?.message||e).slice(0,280),{cause:e});
 }
 try{
  const actual=api?.genesisHash?.toHex?.()?.toLowerCase?.();
  if(actual!==POLICY.genesis)throw new Error('FLOP Testnet genesis mismatch — refusing untrusted endpoint');
 }catch(e){
  try{await api?.disconnect?.()}catch{}
  throw e;
 }
 logger.info('[RPC] Connected and verified official FLOP Testnet genesis');
 return api;
}
