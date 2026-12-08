// Conservative local screening, not a consensus fee bound or a capacity guarantee.
const SCALE=10n**18n;
export const MAX_FEE_MULTIPLIER=5n*SCALE;
export const MAX_OPEN_FEE_ESTIMATE=SCALE/4n;
export const EXTRA_RECOVERY_RESERVE=SCALE/2n;
function uint(value,label){const s=String(value?.toString?.()??value??'');if(!/^\d+$/.test(s))throw Error(label+' unavailable or invalid');return BigInt(s)}
export async function inspectChainRisk(api,miner){
 if(!api?.rpc?.chain?.getFinalizedHead||!api.at||!api.rpc.state?.getRuntimeVersion)throw Error('Finalized chain risk reads unavailable');
 const head=await api.rpc.chain.getFinalizedHead();
 const at=await api.at(head);
 const runtime=uint((await api.rpc.state.getRuntimeVersion(head))?.specVersion,'Runtime version');
 if(![1014042n,1014047n,1014049n].includes(runtime))throw Error('Unsupported runtime for local fee policy: '+runtime);
 if(!at.query?.transactionPayment?.nextFeeMultiplier||!at.query?.computeChannel?.minerCapacityReservationRate)throw Error('Required fee/capacity storage unavailable');
 const multiplier=uint(await at.query.transactionPayment.nextFeeMultiplier(),'Fee multiplier');
 if(multiplier===0n)throw Error('Invalid zero fee multiplier');
 let raw=await at.query.computeChannel.minerCapacityReservationRate(miner);
 if(raw?.isNone)throw Error('Explicit miner capacity rate unavailable; calibration fallback not verified');
 if(raw?.isSome)raw=raw.unwrap();
 const rate=uint(raw,'Miner capacity rate');
 const reasons=[];
 if(multiplier>MAX_FEE_MULTIPLIER)reasons.push('FEE_MULTIPLIER_HIGH');
 if(rate===0n)reasons.push('CAPACITY_RATE_ZERO');
 // Rate alone cannot establish free capacity or required work for a different model,
 // prompt or duration. Do not apply the gateway's observed 90-block work to direct offers.
 return {finalizedHead:String(head),runtime:runtime.toString(),feeMultiplierRaw:multiplier.toString(),feeMultiplierX:(Number(multiplier)/1e18).toFixed(3),capacityRate:rate.toString(),maxFeeMultiplierX:'5',blocked:!!reasons.length,reasons,exactFeeBoundVerified:false,capacityAvailabilityVerified:false};
}
export async function requireChainRiskScreen(api,miner){
 const r=await inspectChainRisk(api,miner);
 if(r.blocked)throw Error(r.reasons.join(', ')+' (fee multiplier '+r.feeMultiplierX+'x; miner rate '+r.capacityRate+'; local guard only)');
 return r;
}
export async function estimateOpeningCost({api,method,args,address,escrow}){
 if(!['openChannelWithOffer','openChannelWithProfiledOffer'].includes(method)||!Array.isArray(args)||!address)throw Error('Unsupported opening call or signer');
 const fn=api?.tx?.computeChannel?.[method];
 if(typeof fn!=='function'||!api?.query?.system?.account)throw Error('Exact opening fee estimation unavailable');
 const tx=fn(...args);
 if(typeof tx?.paymentInfo!=='function')throw Error('Opening fee RPC unavailable');
 const quote=await tx.paymentInfo(address);
 const fee=uint(quote?.partialFee,'Opening fee estimate');
 if(fee===0n)throw Error('Unexpected zero opening fee estimate');
 if(fee>MAX_OPEN_FEE_ESTIMATE)throw Error('OPEN_FEE_ESTIMATE_HIGH: '+fee+' raw; local maximum '+MAX_OPEN_FEE_ESTIMATE);
 const balance=uint((await api.query.system.account(address))?.data?.free,'Free balance');
 const escrowRaw=uint(escrow,'Escrow');
 if(balance<escrowRaw+2n*fee+EXTRA_RECOVERY_RESERVE)throw Error('Insufficient balance for escrow, estimated fee headroom and recovery reserve');
 return {estimatedOpenFeeRaw:fee.toString(),recoveryReserveRaw:EXTRA_RECOVERY_RESERVE.toString(),exactFeeBoundVerified:false};
}
