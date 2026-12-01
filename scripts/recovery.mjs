import fs from 'node:fs';
const path='.local/session-journal.json';
if (!fs.existsSync(path)) {console.log('No unresolved sessions.');process.exit(0);}
const data=JSON.parse(fs.readFileSync(path,'utf8'));
if (!data) {console.log('No unresolved sessions.');process.exit(0);}
console.log('UNRESOLVED SESSION — DO NOT SEND MORE PAYMENTS UNTIL YOU CHECK THE CHAIN');
console.log(JSON.stringify(data,null,2));
if(process.argv.includes('--ack-after-onchain-check') && process.env.I_CHECKED_ONCHAIN==='YES'){
  fs.renameSync(path,path+'.reviewed-'+Date.now());
  console.log('Acknowledged; archived the local journal. THIS DOES NOT CANCEL OR REFUND ANY ON-CHAIN CHANNEL.');
}else{
  console.log('After confirming this channel status independently in the FLOP Testnet Explorer, and if no outstanding obligation remains, you can unlock with:');
  console.log('PowerShell: $env:I_CHECKED_ONCHAIN="YES"; npm run recovery -- --ack-after-onchain-check');
}
