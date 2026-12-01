// Read-only finalized settlement evidence; never opens a channel or signs.
export function settledMinerInBlock(block,records,miners,number,hash){
 const byAccount=new Map();
 for(const m of miners){const list=byAccount.get(m.miner)||[];list.push(m);byAccount.set(m.miner,list)}
 const hits=[];
 for(let i=0;i<block.block.extrinsics.length;i++){
  const tx=block.block.extrinsics[i],call=tx.method;
  if(!tx.isSigned||String(call.section)!=='computeChannel'||!['settle','certificateSettle'].includes(String(call.method)))continue;
  const choices=byAccount.get(tx.signer.toString());
  if(!choices?.length)continue;
  const channelId=String(call.args[0]).toLowerCase();
  if(!/^0x[0-9a-f]{64}$/.test(channelId))continue;
  const events=Array.from(records).filter(r=>r.phase.isApplyExtrinsic&&r.phase.asApplyExtrinsic.toNumber()===i).map(r=>r.event);
  if(!events.some(e=>String(e.section)==='system'&&String(e.method)==='ExtrinsicSuccess'))continue;
  const settled=events.find(e=>String(e.section)==='computeChannel'&&String(e.method)==='Settled'&&Array.from(e.data).some(v=>String(v).toLowerCase()===channelId));
  if(!settled)continue;
  // Event proves an account settled a channel, not that all its model/endpoints are identical.
  // Multiple offers from the same account are not proof of which endpoint served.
  if(choices.length===1){const m=choices[0];hits.push({id:m.id,miner:m.miner,block:number,blockHash:hash,channelId,txHash:tx.hash.toHex()});}
 }
 return hits;
}
// A slow public RPC must not keep the UI waiting indefinitely.
async function within(promise,ms){
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Miner scan RPC deadline')),ms)})])}
 finally{clearTimeout(timer)}
}
export async function findRecentSettlement(api,miners,{limit=24,timeoutMs=12000}={}){
 if(!Number.isInteger(limit)||limit<1||limit>24)throw Error('Invalid scan bound');
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>12000)throw Error('Invalid scan timeout');
 if(!miners.length)return {recommended:null,scanned:0,failed:0,head:null};
 const deadline=Date.now()+timeoutMs;
 const remaining=()=>Math.max(1,deadline-Date.now());
 const headHash=await within(api.rpc.chain.getFinalizedHead(),remaining());
 const head=(await within(api.rpc.chain.getHeader(headHash),remaining())).number.toNumber();
 let scanned=0,failed=0;
 for(let offset=0;offset<limit&&head-offset>=0&&Date.now()<deadline;offset+=4){
  const numbers=Array.from({length:Math.min(4,limit-offset,head-offset+1)},(_,i)=>head-offset-i);
  const results=await Promise.all(numbers.map(async n=>{
   try{
    const hash=n===head?headHash:await within(api.rpc.chain.getBlockHash(n),remaining());
    if(Date.now()>=deadline)throw Error('Scan deadline');
    const [block,events]=await within(Promise.all([api.rpc.chain.getBlock(hash),api.query?.system?.events?.at?api.query.system.events.at(hash):(async()=>{const at=await api.at(hash);return at.query.system.events()})()]),remaining());
    scanned++;
    return settledMinerInBlock(block,events,miners,n,hash.toHex());
   }catch{failed++;return []}
  }));
  const hits=results.flat();
  if(hits.length)return {recommended:hits[0],scanned,failed,head};
 }
 return {recommended:null,scanned,failed,head,timedOut:Date.now()>=deadline};
}
