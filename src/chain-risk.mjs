// Conservative local policy, not a runtime fee quote or guarantee of admission.
const SCALE=10n**18n;
export const MAX_FEE_MULTIPLIER=5n*SCALE;
export const MIN_CAPACITY_RATE=4096n; // 368640 / 90, observed official Chat failure 2026-12-06; local screening only
function uint(value,label){const s=String(value?.toString?.()??value??'');if(!/^\d+$/.test(s))throw Error(label+' unavailable or invalid');return BigInt(s)}
export async function inspectChainRisk(api,miner){
 if(!api?.rpc?.chain?.getFinalizedHead||!api.at)throw Error('Finalized chain risk reads unavailable');
 const head=await api.rpc.chain.getFinalizedHead();
 const at=await api.at(head);
 const runtime=uint(at.runtimeVersion?.specVersion??api.runtimeVersion?.specVersion,'Runtime version');
 if(![1014042n,1014047n].includes(runtime))throw Error('Unsupported runtime for local fee policy: '+runtime);
 if(!at.query?.transactionPayment?.nextFeeMultiplier||!at.query?.computeChannel?.minerCapacityReservationRate)throw Error('Required fee/capacity storage unavailable');
 const multiplier=uint(await at.query.transactionPayment.nextFeeMultiplier(),'Fee multiplier');
 if(multiplier===0n)throw Error('Invalid zero fee multiplier');
 let raw=await at.query.computeChannel.minerCapacityReservationRate(miner);
 if(raw?.isNone)throw Error('Explicit miner capacity rate unavailable; calibration fallback not verified');
 if(raw?.isSome)raw=raw.unwrap();
 const rate=uint(raw,'Miner capacity rate');
 const reasons=[];
 if(multiplier>MAX_FEE_MULTIPLIER)reasons.push('FEE_MULTIPLIER_HIGH');
 if(rate<MIN_CAPACITY_RATE)reasons.push('CAPACITY_RATE_LOW');
 return {finalizedHead:String(head),runtime:runtime.toString(),feeMultiplierRaw:multiplier.toString(),feeMultiplierX:(Number(multiplier)/1e18).toFixed(3),capacityRate:rate.toString(),minCapacityRate:MIN_CAPACITY_RATE.toString(),maxFeeMultiplierX:'5',blocked:!!reasons.length,reasons,exactFeeBoundVerified:false,capacityAvailabilityVerified:false};
}
export async function requireChainRiskScreen(api,miner){
 const r=await inspectChainRisk(api,miner);
 if(r.blocked)throw Error(r.reasons.join(', ')+' (fee multiplier '+r.feeMultiplierX+'x; miner rate '+r.capacityRate+'; local guard only)');
 return r;
}
