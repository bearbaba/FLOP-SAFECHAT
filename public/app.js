(()=>{'use strict';
const $=x=>document.getElementById(x),token=document.querySelector('meta[name="safechat-token"]').content;
let ext=null,account=null,lastSignatureId=null,busySign=false;
async function api(path,body){const o={headers:{'x-safechat-token':token}};if(body!==undefined){o.method='POST';o.headers['content-type']='application/json';o.body=JSON.stringify(body)}const r=await fetch(path,o);const j=await r.json();if(!r.ok)throw Error(j.error||'Request failed');return j}
function say(s){$('notice').textContent=s}
async function enableSubWallet(){
 const source=(window.injectedWeb3||{})['subwallet-js'];if(!source)throw Error('Cài SubWallet extension trong Chrome trước.');
 ext=await source.enable('FLOP SafeChat');const accounts=(await ext.accounts.get()).filter(x=>!x.type||['sr25519','ed25519'].includes(x.type));
 const select=$('accounts');select.textContent='';for(const a of accounts){const o=document.createElement('option');o.value=a.address;o.textContent=(a.name||'Account')+' — '+a.address;select.append(o)}
 if(!accounts.length)throw Error('SubWallet chưa cung cấp tài khoản.');return ext;
}
$('loadWallet').onclick=async()=>{try{await enableSubWallet();say('Đã tìm thấy tài khoản trong SubWallet. Chọn ví Testnet riêng.')}catch(e){say(e.message)}};
$('connect').onclick=async()=>{try{const a=$('accounts').value;if(!a)throw Error('Chưa chọn tài khoản');await api('/api/connect',{address:a});account=a;say('Đã kết nối địa chỉ ví công khai.');await refresh()}catch(e){say(e.message)}};
$('send').onclick=async()=>{try{
 const m=$('miner').value,p=$('prompt').value,flop=$('amount').value;
 if(!m)throw Error('Chưa có miner trong danh sách rà soát của chủ repo.');
 if(!confirm('Bạn sắp tạo một kênh thanh toán Testnet, escrow '+flop+' Test FLOP. Miner có thể nhìn thấy prompt. Chỉ tiếp tục nếu bạn hiểu rủi ro và sử dụng ví Testnet riêng.'))return;
 $('send').disabled=true;await api('/api/send',{minerId:m,prompt:p,flop});say('Phiên đã bắt đầu. Theo dõi trạng thái và duyệt từng yêu cầu ký nếu có.');await refresh();
 }catch(e){say(e.message)}finally{$('send').disabled=false}};
$('sign').onclick=async()=>{if(busySign||lastSignatureId===null)return;busySign=true;try{
 const {id,kind,payload}=await api('/api/sign-request?id='+lastSignatureId);
 if(!ext)await enableSubWallet();
 if(payload.address!==account)throw Error('Địa chỉ người ký khác tài khoản hiện tại. Từ chối chữ ký.');
 const sg=ext.signer;
 const result=kind==='payload'?await sg.signPayload(payload):await sg.signRaw(payload);
 await api('/api/signed',{id,signature:result.signature,signedTransaction:result.signedTransaction});say('Chữ ký đã trả về cho phiên đang chạy.');
 }catch(e){say('Không ký được: '+e.message)}finally{busySign=false;await refresh()}};
$('decline').onclick=async()=>{if(lastSignatureId===null)return;try{await api('/api/signed',{id:lastSignatureId,error:'declined'});say('Đã từ chối chữ ký. Kiểm tra trạng thái channel trước khi thử lại.')}catch(e){say(e.message)}await refresh()};
async function refresh(){try{const s=await api('/api/state');
 account=s.wallet;$('wallet').textContent=s.wallet?'Tài khoản đang dùng: '+s.wallet:'Chưa kết nối';
 $('balance').textContent='Block '+(s.block||'?')+' · FLOP '+(s.balance??'—')+' · Agent Voucher '+(s.voucher??'—')+(s.error?' · RPC error: '+s.error:'');
 const current=$('miner').value,select=$('miner');select.textContent='';
 if(!s.miners.length){const o=document.createElement('option');o.value='';o.textContent='Chủ repo chưa kích hoạt miner đã rà soát';select.append(o)}
 for(const m of s.miners){const o=document.createElement('option');o.value=m.id;o.textContent=m.label+' / '+m.model+' / tối thiểu '+m.minFlop+' FLOP';select.append(o)}
 if(s.miners.some(x=>x.id===current))select.value=current;
 const j=s.job;$('session').textContent=j?'Phiên: '+j.stage+(j.error?' · '+j.error:''):'Chưa có phiên';
 $('reply').hidden=!j?.reply;$('reply').textContent=j?.reply||'';
 const id=j?.receipt?.channelId||j?.channelId||s.journal?.channelId;
 const link=$('receipt');if(/^0x[0-9a-fA-F]{64}$/.test(id||'')){link.href='https://testnet.flopscan.io/channels/'+id;link.hidden=false}else link.hidden=true;
 $('blocker').hidden=!s.locked;$('blocker').textContent=s.locked?'Có phiên chưa được xác nhận settlement. App KHÓA thanh toán mới. Kiểm tra channel trên Explorer rồi đọc lệnh recovery trong README.':'';
 lastSignatureId=s.pending?.id??null;
 $('signBox').hidden=!s.pending;$('signInfo').textContent=s.pending?'Loại: '+s.pending.kind+'\nVí: '+s.pending.address+'\nNội dung hex (rút gọn): '+s.pending.preview+'\nXEM LẠI CHI TIẾT TRONG SUBWALLET TRƯỚC KHI KÝ':'';
 }catch(e){say('Không lấy được trạng thái: '+e.message)}}
refresh();setInterval(refresh,2500);
})();
