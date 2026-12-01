// Only an existing journal channel; no new payment or arbitrary call.
export async function inspectRecovery(api,journal,wallet,normalize){
 const id=journal?.channelId;
 if(!/^0x[0-9a-f]{64}$/i.test(id||''))return {kind:'unknown',reason:'Missing channel ID'};
 const head=await api.rpc.chain.getFinalizedHead();
 const [at,header]=await Promise.all([api.at(head),api.rpc.chain.getHeader(head)]);
 const q=at.query.computeChannel;
 const raw=await q.channels(id);
 const c=raw.toJSON();
 if(!c||!c.state||typeof c.agent!=='string'||typeof c.miner!=='string')return {kind:'unknown',reason:'Missing channel or participant data'};
 if(normalize(c.agent)!==normalize(journal.wallet)||normalize(c.miner)!==normalize(journal.miner))return {kind:'unknown',reason:'Journal participant mismatch'};
 const block=header.number.toNumber();
 const owner=!!wallet&&normalize(wallet)===normalize(journal.wallet);
 const base={channelId:id,block,owner};
 const state=typeof c.state==='string'?c.state.toLowerCase():Object.keys(c.state)[0]?.toLowerCase();
 if(state==='closed')return {...base,kind:'closed'};
 if(state!=='open')return {...base,kind:'blocked',reason:'Channel state: '+state};
 const [authored,turns,dispute]=await Promise.all([q.channelAuthoredOpenedAt(id),q.settledTurns(id),q.disputes(id)]);
 const opened=Math.max(Number(c.openedAt),Number(authored.toJSON()??c.openedAt));
 const duration=Number(c.sla?.maxDuration);
 const deadline=opened+duration;
 if(!Number.isSafeInteger(opened)||opened<=0||!Number.isSafeInteger(duration)||duration<=0||!Number.isSafeInteger(deadline))return {...base,kind:'unknown',reason:'Unrecognized SLA'};
 const noTurns=turns.toJSON()===null||String(turns.toJSON())==='0';
 if(!noTurns||dispute.toJSON()!==null||c.transcriptRef!==null||String(c.lockedComputeConsumed)!=='0')return {...base,kind:'blocked',reason:'Possible work or dispute; manual review required'};
 if(block<=deadline)return {...base,kind:'waiting',deadline};
 return {...base,kind:owner?'timeout':'wrong-wallet',deadline};
}
export async function submitTimeout(api,id,wallet,signer){
 const tx=api.tx.computeChannel.timeout(id);
 const expectedMethod=tx.method.toHex().toLowerCase();
 const restrictedSigner={signPayload:p=>{if(String(p.method).toLowerCase()!==expectedMethod)throw Error('Unexpected recovery call');return signer.signPayload(p)}};
 const fee=await tx.paymentInfo(wallet);
 if(fee.partialFee.toBigInt()>30000000000000000n)throw Error('Estimated recovery fee exceeds 0.03 Test FLOP');
 return new Promise((resolve,reject)=>{
  let unsub,finished=false;
  const finish=(err,value)=>{if(finished)return;finished=true;clearTimeout(timer);try{unsub?.()}catch{};err?reject(err):resolve(value)};
  const timer=setTimeout(()=>finish(Error('Recovery confirmation unknown; check chain before retrying')),180000);
  Promise.resolve().then(()=>tx.signAndSend(wallet,{signer:restrictedSigner},result=>{
   if(finished)return;
   if(result.status.isInvalid||result.status.isDropped||result.status.isUsurped||result.status.isRetracted||result.status.isFinalityTimeout)return finish(Error('Recovery transaction outcome unknown'));
   if(!result.status.isFinalized)return;
   const events=result.events.map(r=>r.event);
   if(result.dispatchError||events.some(e=>String(e.section)==='system'&&String(e.method)==='ExtrinsicFailed'))return finish(Error('Recovery transaction failed on chain'));
   const refunded=events.some(e=>String(e.section)==='computeChannel'&&String(e.method)==='TimedOutRefunded'&&Array.from(e.data).some(v=>String(v).toLowerCase()===id.toLowerCase()));
   if(!refunded||!events.some(e=>String(e.section)==='system'&&String(e.method)==='ExtrinsicSuccess'))return finish(Error('Finalized without matching refund event; check channel'));
   finish(null,{txHash:tx.hash.toHex(),blockHash:result.status.asFinalized.toHex()});
  })).then(fn=>{unsub=fn;if(finished)try{unsub?.()}catch{}},e=>finish(e));
 });
}
