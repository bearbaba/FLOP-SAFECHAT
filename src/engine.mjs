import fs from 'node:fs';
import path from 'node:path';
import {POLICY,rawFlop,cleanPrompt} from './policy.mjs';

// Browser-extension-only, single-channel, fail-closed. No private keys in this process.
export function createEngine({sdk,api,decodeAddress,encodeAddress,miners,discoverMiners,journalFile,now=()=>Date.now()}){
 let wallet=null,pending=null,sequence=0,job=null,journal=null,sending=false,history=[];
 let availableMiners=miners,minerError=null,minerCheckedAt=0,minerRefresh=null;
 try{journal=JSON.parse(fs.readFileSync(journalFile,'utf8'))}catch{}
 const saveJournal=v=>{journal=v;fs.mkdirSync(path.dirname(journalFile),{recursive:true,mode:0o700});const tmp=journalFile+'.new';fs.writeFileSync(tmp,JSON.stringify(v,null,2),{mode:0o600});fs.renameSync(tmp,journalFile)};
 async function refreshMiners(force=false){
  if(!discoverMiners)return availableMiners;
  if(!force&&minerCheckedAt&&now()-minerCheckedAt<45000)return availableMiners;
  if(minerRefresh)return minerRefresh;
  minerRefresh=(async()=>{
   try{
    const found=await discoverMiners(force);
    if(!Array.isArray(found)||!found.length)throw Error('No usable miner currently advertised');
    availableMiners=found;minerError=null;minerCheckedAt=now();return availableMiners;
   }catch(e){
    minerError=String(e?.message||e).slice(0,200);
    // Sending must fail closed; status may still show stale candidates marked unavailable.
    throw Error(minerError);
   }finally{minerRefresh=null}
  })();
  return minerRefresh;
 }
 async function readVoucher(address){
  const cfg=(await api.query.retainedBootstrap.configuration()).toJSON();
  const assetId=cfg?.deployment?.instruments?.[0];
  if(!assetId)return null;
  const entry=await api.query.assets.account(assetId,address);
  return entry.isSome?entry.unwrap().balance.toBigInt():0n;
 }
 function toFlop(raw){return (Number(raw/1000000000000n)/1e6).toFixed(6)}
 function normalize(address){if(typeof address!=='string'||address.length>80)throw Error('Invalid wallet');try{return encodeAddress(decodeAddress(address),42)}catch{throw Error('Wallet must be a valid SS58 account')}}
 function active(){return ['starting','opening','waiting-for-miner','settling'].includes(job?.stage)}
 function connect(address){if(sending||active()||pending)throw Error('Cannot change wallet while a session/signature is active');const next=normalize(address);if(next!==wallet)history=[];wallet=next;return {wallet}}
 function disconnect(){if(sending||active()||pending)throw Error('Finish session first');wallet=null;history=[];return {ok:true}}
 function clearHistory(){if(sending||active()||pending)throw Error('Wait for current session before clearing chat');history=[];return {ok:true}}
 async function status(){
  let balance=null,voucher=null,block=null,error=null;
  try{await refreshMiners()}catch{/* Miner discovery failure is reported separately, never silently treated as verified. */}
  try{
   if(wallet){const x=await api.query.system.account(wallet);balance=toFlop(x.data.free.toBigInt());
    const raw=await readVoucher(wallet);voucher=raw===null?null:toFlop(raw);
    if(job?.stage==='settled'&&job.voucherBefore!==null&&job.voucherBefore!==undefined&&raw!==null){
      const before=BigInt(job.voucherBefore),delta=raw-before;
      job.voucherDelta=delta>=0n?toFlop(delta):null;
    }}
   block=(await api.rpc.chain.getHeader()).number.toString();
  }catch(e){error=String(e?.message||e).slice(0,150)}
  return {network:'FLOP Testnet',genesis:POLICY.genesis,wallet,balance,voucher,block,error,miners:availableMiners,minerDirectory:{source:POLICY.indexer,official:false,verified:false,checkedAt:minerCheckedAt,error:minerError},history:history.slice(-12),job:job?{stage:job.stage,channelId:job.channelId,reply:job.reply,receipt:job.receipt,voucherDelta:job.voucherDelta??null,error:job.error,startedAt:job.startedAt}:null,locked:!!journal,journal,pending:pending?{id:pending.id,kind:pending.kind,address:pending.payload.address,preview:pending.kind==='payload'?String(pending.payload.method||'').slice(0,48):String(pending.payload.data||'').slice(0,48)}:null};
 }
 function ask(kind,payload){
  if(!wallet||pending)throw Error('No wallet or another signature is pending');
  if(normalize(payload?.address)!==wallet)throw Error('Signature account mismatch');
  if(kind==='payload'&&String(payload.genesisHash).toLowerCase()!==POLICY.genesis)throw Error('Wrong genesis hash in signer request');
  if(kind==='raw'&&(!/^0x[0-9a-f]*$/i.test(payload.data||'')||payload.data.length>8194))throw Error('Raw signing payload invalid');
  return new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{if(pending?.id===id){pending=null;reject(Error('Signature request timed out'))}},120000);pending={id,kind,payload,resolve,reject,timer}});
 }
 function signRequest(id){if(!pending||pending.id!==id)throw Error('Signature request no longer exists');return{id,kind:pending.kind,payload:pending.payload}}
 function signed({id,signature,signedTransaction,error}){
  if(!pending||pending.id!==id)throw Error('Signature request no longer exists');
  const p=pending;pending=null;clearTimeout(p.timer);
  if(error){p.reject(Error('Wallet declined signature'));return{ok:true}}
  if(!/^0x[0-9a-fA-F]{128,260}$/.test(signature||'')){p.reject(Error('Invalid signature'));throw Error('Invalid signature')}
  p.resolve({id,signature,...(typeof signedTransaction==='string'?{signedTransaction}:{})});return{ok:true};
 }
 async function send({minerId,prompt,flop}){
  if(!wallet)throw Error('Select your SubWallet account first');
  if(journal)throw Error('Previous session is unresolved. Check chain before spending again');
  if(sending||active())throw Error('Session already running');
  // Reserve immediately before the first await; reject overlapping requests.
  sending=true;
  let m,content,escrow,account;
  try{
   content=cleanPrompt(prompt);escrow=rawFlop(flop);
   await refreshMiners(true);
   m=availableMiners.find(x=>x.id===minerId);if(!m)throw Error('Miner no longer appears in the current directory. Refresh and choose again');
   if(escrow<rawFlop(m.minFlop))throw Error('Amount below current miner minimum. Refresh and choose another miner');
   account=wallet;const balance=(await api.query.system.account(account)).data.free.toBigInt();
   if(balance<escrow+30000000000000000n)throw Error('Insufficient Test FLOP with fee buffer');
   const voucherBefore=await readVoucher(account).catch(()=>null);
   job={stage:'starting',startedAt:now(),channelId:null,reply:null,receipt:null,error:null,voucherBefore:voucherBefore===null?null:voucherBefore.toString(),voucherDelta:null};
   saveJournal({wallet:account,miner:m.miner,amountFlop:flop,channelId:null,stage:'unresolved',startedAt:job.startedAt});
  }finally{sending=false}
  if(!journal)throw Error('Cannot start without a durable journal');
  const signer={signPayload:p=>ask('payload',p),signRaw:p=>ask('raw',p)};
  (async()=>{
   try{
    job.stage='opening';
    const res=await sdk.runDirectSession({api,signer:{address:account,signer},miner:m.miner,endpoint:m.endpoint,model:m.model,
      chat:{version:'flop.chat-turn.v2',model:m.model,messages:[{role:'system',content:'Answer clearly, accurately and safely.'},...history.slice(-10),{role:'user',content}]},
      maxTokens:POLICY.maxTokens,maxDurationSeconds:POLICY.maxDurationSeconds,maxFlop:escrow,via:'force',indexerUrl:POLICY.indexer,
      onPrepared:async intent=>{job.channelId=typeof intent.channelId==='string'?intent.channelId:('0x'+Buffer.from(intent.channelId).toString('hex'));job.stage='waiting-for-miner';saveJournal({...journal,channelId:job.channelId})},
      onVerified:async receipt=>{job.stage='settling';try{const raw=new TextDecoder().decode(receipt.output),data=JSON.parse(raw.slice(raw.indexOf('{')));job.reply=String(data?.content??data?.message?.content??'').slice(0,12000)}catch{job.reply='Output verified; consult receipt for details.'}}
    });
    job.channelId=typeof res.channelId==='string'?res.channelId:(res.channelId?('0x'+Buffer.from(res.channelId).toString('hex')):(job.channelId||''));job.reply=String(res.reply??job.reply??'').slice(0,12000);
    job.receipt={channelId:job.channelId,miner:m.miner,escrowFlop:flop,settleTx:res.settleTx??res.settlement?.txHash??null,minerPaidRaw:res.settlement?.minerPaid?.toString?.()??null,cooperative:res.settlement?.cooperative??null};
    job.stage='settled';history.push({role:'user',content},{role:'assistant',content:job.reply||'[No text returned]'});if(history.length>12)history=history.slice(-12);saveJournal(null);
   }catch(e){job.error=String(e?.message||e).slice(0,500);job.stage='unresolved';saveJournal({...journal,stage:'unresolved',channelId:job.channelId,error:job.error})}
  })();
  return{ok:true,startedAt:job.startedAt};
 }
 return{connect,disconnect,clearHistory,status,send,signRequest,signed};
}
