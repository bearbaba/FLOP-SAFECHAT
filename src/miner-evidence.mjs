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
export async function findRecentSettlement(api,miners,{limit=24}={}){
 if(!Number.isInteger(limit)||limit<1||limit>24)throw Error('Invalid scan bound');
 if(!miners.length)return {recommended:null,scanned:0,failed:0,head:null};
 const headHash=await api.rpc.chain.getFinalizedHead();
 const head=(await api.rpc.chain.getHeader(headHash)).number.toNumber();
 let scanned=0,failed=0;
 for(let offset=0;offset<limit&&head-offset>=0;offset+=4){
  const numbers=Array.from({length:Math.min(4,limit-offset,head-offset+1)},(_,i)=>head-offset-i);
  const results=await Promise.all(numbers.map(async n=>{
   try{
    const hash=n===head?headHash:await api.rpc.chain.getBlockHash(n);
    const [block,at]=await Promise.all([api.rpc.chain.getBlock(hash),api.at(hash)]);
    const events=await at.query.system.events();
    scanned++;
    return settledMinerInBlock(block,events,miners,n,hash.toHex());
   }catch{failed++;return []}
  }));
  const hits=results.flat();
  if(hits.length)return {recommended:hits[0],scanned,failed,head};
 }
 return {recommended:null,scanned,failed,head};
}
