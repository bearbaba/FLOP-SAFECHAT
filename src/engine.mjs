import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {POLICY,rawFlop,cleanPrompt} from './policy.mjs';
import {findRecentSettlement} from './miner-evidence.mjs';
import {inspectRecovery,submitTimeout} from './recovery.mjs';

// Browser-extension-only, single-channel, fail-closed. No private keys in this process.
export function createEngine({sdk,api,decodeAddress,encodeAddress,miners,discoverMiners,journalFile,now=()=>Date.now()}){
 let wallet=null,pending=null,sequence=0,job=null,journal=null,sending=false,history=[],recovering=false,recoveryResult=null,avoidMiner=null;
 function event(code){
  if(!job)return;
  if(!Array.isArray(job.events))job.events=[];
  job.events.push({code,at:now()});
  if(job.events.length>24)job.events=job.events.slice(-24);
  job.stageUpdatedAt=now();
 }
 let threads=[],threadId=null; // Volatile only: never persist prompts or chat titles to disk
 function thread(){return threads.find(x=>x.id===threadId)}
 function makeThread(){
  const chat={id:'chat-'+crypto.randomBytes(8).toString('hex'),title:'Cuộc trò chuyện mới',history:[],job:null,updatedAt:now()};
  threads.unshift(chat);threads=threads.slice(0,16);threadId=chat.id;history=chat.history;job=chat.job;
  return chat;
 }
 function resetThreads(){threads=[];threadId=null;history=[];job=null;makeThread()}
 function chatMeta(){return threads.map(x=>({id:x.id,title:x.title,updatedAt:x.updatedAt,count:x.history.filter(m=>m.role==='user').length}))}
 function requireIdle(){if(sending||active()||pending||recovering)throw Error('Finish the active session or signature before switching chats')}
 function newChat(){requireIdle();const t=makeThread();return {id:t.id}}
 function switchChat(id){requireIdle();if(typeof id!=='string'||id.length>50)throw Error('Invalid chat ID');const t=threads.find(x=>x.id===id);if(!t)throw Error('Chat does not exist');threadId=t.id;history=t.history;job=t.job;return{id:t.id}}
 function deleteChat(id){requireIdle();if(typeof id!=='string'||id.length>50)throw Error('Invalid chat ID');const i=threads.findIndex(x=>x.id===id);if(i<0)throw Error('Chat does not exist');threads.splice(i,1);if(!threads.length)makeThread();else if(threadId===id){threadId=threads[0].id;history=threads[0].history;job=threads[0].job}return{ok:true}}
 resetThreads();
 let availableMiners=miners,minerError=null,minerCheckedAt=0,minerRefresh=null;
 try{journal=JSON.parse(fs.readFileSync(journalFile,'utf8'))}catch{}
 const saveJournal=v=>{fs.mkdirSync(path.dirname(journalFile),{recursive:true,mode:0o700});const tmp=journalFile+'.new';fs.writeFileSync(tmp,JSON.stringify(v,null,2),{mode:0o600});fs.renameSync(tmp,journalFile);journal=v};
 async function refreshMiners(force=false,preferredId=null){
  if(!discoverMiners)return availableMiners;
  if(!force&&minerCheckedAt&&now()-minerCheckedAt<45000&&(!preferredId||availableMiners.some(m=>m.id===preferredId)))return availableMiners;
  if(minerRefresh){
   await minerRefresh;
   // /api/state may have started a cached status refresh just before Send.
   // A paid request MUST still request current offers, even in this race.
   const found=await discoverMiners(force,preferredId,wallet);
   if(!Array.isArray(found)||!found.length)throw Error('No usable miner currently advertised');
   availableMiners=found;minerError=null;minerCheckedAt=now();
   return availableMiners;
  }
  minerRefresh=(async()=>{
   try{
    const found=await discoverMiners(force,preferredId,wallet);
    if(!Array.isArray(found)||!found.length)throw Error('No usable miner currently advertised');
    availableMiners=found;minerError=null;minerCheckedAt=now();return availableMiners;
   }catch(e){
    availableMiners=[];minerError=String(e?.message||e).slice(0,200);minerCheckedAt=now();
    // Never spend from stale information if the directory cannot be verified.
    throw Error(minerError);
   }finally{minerRefresh=null}
  })();
  return minerRefresh;
 }
 async function refreshDirectory(){
  if(sending||active())throw Error('Cannot refresh miner offers during an active payment');
  await refreshMiners(true);
  return {miners:availableMiners,checkedAt:minerCheckedAt};
 }
 let recommendationFlight=null,lastRecommendation=null,recommendedAt=0;
 async function recommendMiner(){
  if(sending||active()||pending||recovering)throw Error('Cannot scan during an active payment');
  if(recommendationFlight)return recommendationFlight;
  const cached=lastRecommendation?.recommended;
  const eligible=cached&&cached.miner!==journal?.miner&&cached.miner!==avoidMiner&&availableMiners.some(m=>m.id===cached.id&&m.miner===cached.miner);
  if(eligible&&now()-recommendedAt<600000)return lastRecommendation;
  if(lastRecommendation&&!cached&&now()-recommendedAt<30000)return lastRecommendation;
  recommendationFlight=(async()=>{
   const fresh=await refreshMiners();
   const candidates=fresh.filter(m=>m.miner!==journal?.miner&&m.miner!==avoidMiner);
   const result=await findRecentSettlement(api,candidates);
   if(result.recommended&&(result.recommended.miner===journal?.miner||result.recommended.miner===avoidMiner))result.recommended=null;
   lastRecommendation={...result,checkedAt:now()};recommendedAt=now();
   return lastRecommendation;
  })();
  try{return await recommendationFlight}finally{recommendationFlight=null}
 }
 async function checkRecovery(){
  if(!journal)return {kind:'none'};
  if(sending||active()||pending||recovering)return {kind:'busy'};
  const result=await inspectRecovery(api,journal,wallet,normalize);
  if(result.kind==='timeout'&&journal.recoverySubmitted)return {...result,kind:'unknown',reason:'Prior recovery submission uncertain; verify its outcome before retrying'};
  return result;
 }
 function archiveResolved(result){
  const old=journal;
  const filename=journalFile+'.reviewed-'+now()+'-'+crypto.randomBytes(4).toString('hex');
  fs.writeFileSync(filename,JSON.stringify({...old,recovery:result},null,2),{mode:0o600,flag:'wx'});
  saveJournal(null);
  avoidMiner=old.miner;if(lastRecommendation?.recommended?.miner===avoidMiner||!lastRecommendation?.recommended){lastRecommendation=null;recommendedAt=0;}
  if(job?.stage==='unresolved'){thread().job=null;job=null}
  recoveryResult=result;
 }
 async function recoverChannel({channelId,kind}={}){
  requireIdle();
  if(!journal||!wallet)throw Error('Connect the original wallet to recover this channel');
  recovering=true;
  recoveryResult=null;
  let signatureReturned=false,marked=false;
  try{
   const check=await inspectRecovery(api,journal,wallet,normalize);
   if(!check.owner)throw Error('Original channel wallet required');
   if(check.channelId!==channelId||check.kind!==kind)throw Error('Recovery status changed; check again before signing');
   if(check.kind==='closed'){
    archiveResolved({kind:'closed',channelId:check.channelId,block:check.block});
    return {ok:true,kind:'closed'};
   }
   if(check.kind!=='timeout'||journal.recoverySubmitted)throw Error('Recovery not eligible or a prior submission is unresolved');
   const id=check.channelId,account=wallet;
   const signer={signPayload:async p=>{
    const sig=await ask('payload',p);
    // Save the marker BEFORE handing a signature to the SDK for broadcasting.
    saveJournal({...journal,recoverySubmitted:true,recoverySubmittedAt:now()});marked=true;signatureReturned=true;
    return {id:sig.id,signature:sig.signature};
   }};
   const receipt=await submitTimeout(api,id,account,signer);
   const after=await inspectRecovery(api,journal,wallet,normalize);
   if(after.kind!=='closed'||!after.owner)throw Error('Refund event observed but finalized closure not yet verified');
   archiveResolved({kind:'refunded',channelId:id,block:after.block,...receipt});
   return {ok:true,kind:'refunded',...receipt};
  }catch(err){
   recoveryResult={kind:'error',reason:String(err?.message||err).slice(0,250),uncertain:signatureReturned||marked};
   throw err;
  }finally{recovering=false}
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
 function connect(address){requireIdle();const next=normalize(address);if(next!==wallet){resetThreads();minerCheckedAt=0;availableMiners=discoverMiners?[]:miners;minerError=null}wallet=next;return {wallet}}
 function disconnect(){requireIdle();wallet=null;resetThreads();minerCheckedAt=0;availableMiners=discoverMiners?[]:miners;return {ok:true}}
 function clearHistory(){requireIdle();const t=thread();t.history=[];t.job=null;t.title='Cuộc trò chuyện mới';t.updatedAt=now();history=t.history;job=null;return {ok:true}}
 async function status(){
  let balance=null,voucher=null,block=null,error=null;
  if(!sending&&!active()){try{await refreshMiners()}catch{/* Display directory error; never initiate payment from stale data. */}}
  try{
   if(wallet){const x=await api.query.system.account(wallet);balance=toFlop(x.data.free.toBigInt());
    const raw=await readVoucher(wallet);voucher=raw===null?null:toFlop(raw);
    if(job?.stage==='settled'&&!job.voucherFinalized&&job.voucherBefore!==null&&job.voucherBefore!==undefined&&raw!==null){
      const before=BigInt(job.voucherBefore),delta=raw-before;
      if(delta>0n){
       job.voucherDelta=toFlop(delta);
       job.voucherObservedAt=now();
       job.voucherFinalized=true; // Freeze the first observed increase; don't attribute later unrelated wallet activity.
       event('voucher-observed');
      }else if(delta===0n){
       job.voucherDelta='0.000000'; // Not yet confirmed; may still arrive on subsequent chain blocks.
      }
    }}
   block=(await api.rpc.chain.getHeader()).number.toString();
  }catch(e){error=String(e?.message||e).slice(0,150)}
  return {network:'FLOP Testnet',genesis:POLICY.genesis,wallet,balance,voucher,block,error,miners:availableMiners,minerDirectory:{source:'Official mailbox / TensorMesh / FLOPMesh',official:false,verified:false,checkedAt:minerCheckedAt,error:minerError},history:history.slice(-12),chats:chatMeta(),activeChatId:threadId,job:job?{stage:job.stage,prompt:job.prompt??null,finishedAt:job.finishedAt??null,channelId:job.channelId,reply:job.reply,receipt:job.receipt,voucherDelta:job.voucherDelta??null,error:job.error,startedAt:job.startedAt,stageUpdatedAt:job.stageUpdatedAt??job.startedAt,events:job.events||[],miner:job.miner??null,model:job.model??null,escrowFlop:job.escrowFlop??null}:null,locked:!!journal,journal,recovering,recoveryResult,pending:pending?{id:pending.id,kind:pending.kind,address:pending.payload.address,preview:pending.kind==='payload'?String(pending.payload.method||'').slice(0,48):String(pending.payload.data||'').slice(0,48)}:null};
 }
 function ask(kind,payload){
  if(!wallet||pending)throw Error('No wallet or another signature is pending');
  if(normalize(payload?.address)!==wallet)throw Error('Signature account mismatch');
  if(kind==='payload'&&String(payload.genesisHash).toLowerCase()!==POLICY.genesis)throw Error('Wrong genesis hash in signer request');
  if(kind==='raw'&&(!/^0x[0-9a-f]*$/i.test(payload.data||'')||payload.data.length>8194))throw Error('Raw signing payload invalid');
  return new Promise((resolve,reject)=>{
   const id=++sequence;
   event('signature-requested');
   const timer=setTimeout(()=>{if(pending?.id===id){pending=null;event('signature-timeout');reject(Error('Signature request timed out'))}},120000);
   pending={id,kind,payload,resolve,reject,timer};
  });
 }
 function signRequest(id){if(!pending||pending.id!==id)throw Error('Signature request no longer exists');return{id,kind:pending.kind,payload:pending.payload}}
 function signed({id,signature,signedTransaction,error}){
  if(!pending||pending.id!==id)throw Error('Signature request no longer exists');
  const p=pending;pending=null;clearTimeout(p.timer);
  if(error){event('signature-declined');p.reject(Error('Wallet declined signature'));return{ok:true}}
  if(!/^0x[0-9a-fA-F]{128,260}$/.test(signature||'')){p.reject(Error('Invalid signature'));throw Error('Invalid signature')}
  event('signature-returned');
  p.resolve({id,signature,...(typeof signedTransaction==='string'?{signedTransaction}:{})});return{ok:true};
 }
 async function send({minerId,prompt,flop}){
  if(!wallet)throw Error('Select your SubWallet account first');
  if(journal||recovering)throw Error('Previous session is unresolved. Check chain before spending again');
  if(sending||active())throw Error('Session already running');
  // Reserve immediately before the first await; reject overlapping requests.
  sending=true;
  let m,content,escrow,account;
  try{
   content=cleanPrompt(prompt);escrow=rawFlop(flop);
   await refreshMiners(true,minerId);
   m=availableMiners.find(x=>x.id===minerId);
   if(!m)throw Error('Miner bạn vừa chọn không còn xuất hiện trong danh bạ hiện tại. Chưa mở channel hoặc trừ FLOP. Hãy chọn lại miner khác và xác nhận giao dịch mới.');
   if(escrow<rawFlop(m.minFlop))throw Error('Amount below current miner minimum. Refresh and choose another miner');
   account=wallet;const balance=(await api.query.system.account(account)).data.free.toBigInt();
   if(balance<escrow+30000000000000000n)throw Error('Insufficient Test FLOP with fee buffer');
   const voucherBefore=await readVoucher(account).catch(()=>null);
   // Later paid sessions must never inflate the voucher amount displayed for an older chat.
   for(const t of threads){if(t.job?.stage==='settled')t.job.voucherFinalized=true}
   job={prompt:content,stage:'starting',startedAt:now(),stageUpdatedAt:now(),channelId:null,reply:null,receipt:null,error:null,voucherBefore:voucherBefore===null?null:voucherBefore.toString(),voucherDelta:null,miner:m.miner,model:m.model,escrowFlop:flop,events:[]};
   event('session-started');
   const t=thread();t.job=job;t.updatedAt=now();
   if(t.title==='Cuộc trò chuyện mới')t.title=content.slice(0,54);
   saveJournal({wallet:account,miner:m.miner,amountFlop:flop,channelId:null,stage:'unresolved',startedAt:job.startedAt});
  }finally{sending=false}
  if(!journal)throw Error('Cannot start without a durable journal');
  const signer={signPayload:p=>ask('payload',p),signRaw:p=>ask('raw',p)};
  (async()=>{
   try{
    job.stage='opening';event('session-opening');
    const res=await sdk.runDirectSession({api,signer:{address:account,signer},miner:m.miner,endpoint:m.endpoint,model:m.model,
      chat:{version:'flop.chat-turn.v2',model:m.model,messages:[{role:'system',content:'Answer clearly, accurately and safely.'},...history.slice(-10).map(({role,content})=>({role,content})),{role:'user',content}]},
      maxTokens:POLICY.maxTokens,maxDurationSeconds:POLICY.maxDurationSeconds,maxFlop:escrow,via:'offer',indexerUrl:m.indexerUrl??POLICY.indexer,
      beforeOpen:async method=>{if(!['openChannelWithOffer','openChannelWithProfiledOffer'].includes(method))throw Error('Signed miner offer required; force-open refused. Refresh offers before paying.')},
      onPrepared:async intent=>{job.channelId=typeof intent.channelId==='string'?intent.channelId:('0x'+Buffer.from(intent.channelId).toString('hex'));job.stage='waiting-for-miner';event('channel-prepared');saveJournal({...journal,channelId:job.channelId})},
      onVerified:async receipt=>{job.stage='settling';event('inference-verified');try{const raw=new TextDecoder().decode(receipt.output),data=JSON.parse(raw.slice(raw.indexOf('{')));job.reply=String(data?.content??data?.message?.content??data?.choices?.[0]?.message?.content??'').slice(0,12000)}catch{job.reply='Output verified; consult receipt for details.'}}
    });
    job.channelId=typeof res.channelId==='string'?res.channelId:(res.channelId?('0x'+Buffer.from(res.channelId).toString('hex')):(job.channelId||''));job.reply=String(res.reply??job.reply??'').slice(0,12000);
    job.receipt={channelId:job.channelId,miner:m.miner,escrowFlop:flop,settleTx:res.settleTx??res.settlement?.txHash??null,minerPaidRaw:res.settlement?.minerPaid?.toString?.()??null,cooperative:res.settlement?.cooperative??null};
    job.stage='settled';job.finishedAt=now();event('sdk-settlement-returned');
    history.push({role:'user',content},{role:'assistant',content:job.reply||'[Không nhận được văn bản]',receipt:job.receipt});
    if(history.length>12){history=history.slice(-12);thread().history=history}
    thread().updatedAt=now();saveJournal(null);
   }catch(e){job.error=String(e?.message||e).slice(0,500);job.finishedAt=now();if(e?.code==='SAFECHAT_PREFLIGHT_REFUSED'&&!job.channelId){job.stage='failed';event('preflight-refused');availableMiners=availableMiners.filter(x=>x.id!==m.id);minerCheckedAt=0;saveJournal(null)}else{job.stage='unresolved';event('session-unresolved');saveJournal({...journal,stage:'unresolved',channelId:job.channelId,error:job.error})}}
  })();
  return{ok:true,startedAt:job.startedAt};
 }
 return{connect,disconnect,clearHistory,newChat,switchChat,deleteChat,refreshDirectory,recommendMiner,checkRecovery,recoverChannel,status,send,signRequest,signed};
}
