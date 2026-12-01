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
$('connect').onclick=async()=>{try{const a=$('accounts').value;if(!a)throw Error('Chưa chọn tài khoản');const linked=await api('/api/connect',{address:a});account=linked.wallet;say('Đã kết nối địa chỉ ví công khai.');await refresh()}catch(e){say(e.message)}};
$('send').onclick=async()=>{try{
 const m=$('miner').value,p=$('prompt').value,flop=$('amount').value;
 if(!m)throw Error('Chưa có miner phù hợp mức chi tiêu. Kiểm tra danh bạ hoặc thử lại.');
 const selected=window.__lastMinerCatalog?.find(x=>x.id===m);
 if(!selected)throw Error('Đã thay đổi danh sách miner. Hãy tải lại và chọn lại.');
 if(!confirm('SẼ KÝ GIAO DỊCH TESTNET THẬT\nMiner: '+selected.miner+'\nModel: '+selected.model+'\nEndpoint: '+selected.endpoint+'\nEscrow tối đa: '+flop+' Test FLOP\nMin miner công bố: '+selected.minFlop+' FLOP\nDữ liệu prompt sẽ đến miner. Chi phí có thể không được hoàn. Tiếp tục?'))return;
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
$('clearConversation').onclick=async()=>{try{await api('/api/history/clear',{});say('Đã xóa lịch sử chat trong RAM (không hủy các giao dịch on-chain).');await refresh()}catch(e){say(e.message)}};
$('decline').onclick=async()=>{if(lastSignatureId===null)return;try{await api('/api/signed',{id:lastSignatureId,error:'declined'});say('Đã từ chối chữ ký. Kiểm tra trạng thái channel trước khi thử lại.')}catch(e){say(e.message)}await refresh()};
async function refresh(){try{const s=await api('/api/state');
 account=s.wallet;$('wallet').textContent=s.wallet?'Tài khoản đang dùng: '+s.wallet:'Chưa kết nối';
 $('balance').textContent='Block '+(s.block||'?')+' · FLOP '+(s.balance??'—')+' · Agent Voucher '+(s.voucher??'—')+(s.error?' · RPC error: '+s.error:'');
 const current=$('miner').value,select=$('miner');select.textContent='';
 window.__lastMinerCatalog=s.miners;
 if(!s.miners.length){const o=document.createElement('option');o.value='';o.textContent=s.minerDirectory?.error?'Không tải được miner: '+s.minerDirectory.error:'Không có miner phù hợp trong danh bạ';select.append(o)}
 for(const m of s.miners){const o=document.createElement('option');o.value=m.id;o.textContent=m.label+' · '+m.minFlop+' FLOP · '+new URL(m.endpoint).hostname;select.append(o)}
 if(s.miners.some(x=>x.id===current))select.value=current;
 $('minerInfo').textContent=s.minerDirectory?.error?'Danh bạ gặp lỗi: '+s.minerDirectory.error:s.miners.length+' miner ứng viên từ '+(s.minerDirectory?.source||'nguồn cộng đồng')+' — không chính thức; mỗi phiên vẫn phải xác minh on-chain và duyệt chữ ký.';
 const convo=$('conversation');convo.replaceChildren();
 for(const msg of (s.history||[])){
   const p=document.createElement('div');p.style.padding='12px';p.style.borderRadius='9px';p.style.background=msg.role==='user'?'#e7f1fd':'#f2f5f9';
   const t=document.createElement('b');t.textContent=msg.role==='user'?'Bạn':'Miner AI';p.append(t);
   const text=document.createElement('div');text.textContent=msg.content;p.append(text);convo.append(p);
 }
 const j=s.job;$('session').textContent=j?'Phiên: '+j.stage+(j.error?' · '+j.error:''):'Chưa có phiên';
 $('voucherStatus').textContent=j?.stage==='settled'?
  (j.voucherDelta===null||j.voucherDelta==='0.000000'?'Session đã báo SETTLED; chưa quan sát thấy Voucher tăng on-chain. Kiểm tra FLOPScan hoặc chờ chain cập nhật.':'Voucher tăng được quan sát on-chain từ trước phiên: +'+j.voucherDelta+' Voucher. Số dư hiện tại: '+(s.voucher??'chưa truy vấn được')+'.')
  :(j?.stage==='unresolved'?'Chưa xác nhận settlement; KHÔNG kết luận Voucher đã được ghi nhận.':'Voucher chỉ được xác nhận bằng số dư tài sản trên FLOP Testnet, không phải thông báo trong ứng dụng.');
 $('reply').hidden=!j?.reply;$('reply').textContent=j?.reply||'';
 const id=j?.receipt?.channelId||j?.channelId||s.journal?.channelId;
 const link=$('receipt');if(/^0x[0-9a-fA-F]{64}$/.test(id||'')){link.href='https://testnet.flopscan.io/channels/'+id;link.hidden=false}else link.hidden=true;
 $('blocker').hidden=!s.locked;$('blocker').textContent=s.locked?'Có phiên chưa được xác nhận settlement. App KHÓA thanh toán mới. Kiểm tra channel trên Explorer rồi đọc lệnh recovery trong README.':'';
 lastSignatureId=s.pending?.id??null;
 $('signBox').hidden=!s.pending;$('signInfo').textContent=s.pending?'Loại: '+s.pending.kind+'\nVí: '+s.pending.address+'\nNội dung hex (rút gọn): '+s.pending.preview+'\nXEM LẠI CHI TIẾT TRONG SUBWALLET TRƯỚC KHI KÝ':'';
 }catch(e){say('Không lấy được trạng thái: '+e.message)}}
refresh();setInterval(refresh,2500);
})();
