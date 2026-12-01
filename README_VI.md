# FLOP SafeChat — Hướng dẫn tiếng Việt

**Trạng thái: BẢN THỬ NGHIỆM. CHƯA KIỂM TOÁN ĐỘC LẬP. CHƯA XÁC NHẬN THANH TOÁN TESTNET END-TO-END. KHÔNG QUẢNG BÁ LÀ AN TOÀN TUYỆT ĐỐI.**

FLOP SafeChat là ứng dụng độc lập của cộng đồng, không phải phần mềm chính thức của FLOP Labs. Repo do bearbaba quản lý nhưng vẫn phụ thuộc FLOP SDK, npm, SubWallet và miner độc lập.

## Tại sao repo này giảm rủi ro?

- Chỉ kết nối SubWallet trong trình duyệt; KHÔNG tạo ví hoặc nhập seed phrase/private key/keystore
- Phải bấm riêng nút ký, sau đó người dùng còn phải xác nhận trong SubWallet
- Giới hạn escrow cứng: tối đa 0,95 Test FLOP/phiên và chỉ một phiên đang chạy
- Server local 127.0.0.1:8789; kiểm tra nguồn truy cập, token, mạng/genesis FLOP Testnet
- Lưu nhật ký phiên chưa giải quyết và khóa chi tiêu tiếp sau sự cố; không tự gửi lại
- Tải miner đang quảng bá từ nguồn cộng đồng cố định `https://flop.tensormesh.app/api/miners` (không chính thức); lọc địa chỉ SS58, tên miền HTTPS, model và giá tối thiểu. FLOP SDK vẫn phải xác minh danh tính và biên lai on-chain.

## Cài trên Windows (PowerShell)

Yêu cầu Node.js 22+ và Git for Windows.

    git clone --branch develop https://github.com/bearbaba/FLOP-SAFECHAT.git
    cd FLOP-SAFECHAT
    npm.cmd ci --ignore-scripts
    npm.cmd test
    npm.cmd start

Chỉ tiếp tục khi tất cả bài kiểm thử PASS. Sau đó mở http://127.0.0.1:8789/ bằng Chrome trên cùng máy và dùng ví **SubWallet Testnet riêng, không chứa tiền thật**. Giữ cửa sổ PowerShell đang chạy; Ctrl+C để dừng.

**Đã nối chức năng chat trả phí và ghi nhận Voucher:** mở Chrome, chọn SubWallet Testnet riêng, xem miner và giá tối thiểu (thường 0,9 Test FLOP ở một số miner), nhập prompt, xác nhận escrow tối đa 0,95 Test FLOP, duyệt từng chữ ký SubWallet. Ứng dụng gọi SDK Direct Session, hiển thị câu trả lời, channel/settlement receipt rồi đọc số dư Voucher on-chain trước/sau phiên.

**Mỗi tin nhắn là một phiên trả phí riêng.** Lịch sử hội thoại ngắn chỉ giữ trong RAM và dùng làm ngữ cảnh lần gửi tiếp theo; nhấn Xóa lịch sử để xóa. Nếu danh bạ miner không phản hồi hoặc không có miner dưới giới hạn chi tiêu, ứng dụng từ chối mở phiên — không đoán giá hay miner.

**Giới hạn cần hiểu:** Luồng Direct Session đã được nối và qua bài kiểm thử giả lập. Chúng tôi **chưa chạy giao dịch settlement thật bằng ví người dùng trên chính SafeChat** để xác minh một Voucher tăng thực tế. Vì vậy chỉ thử ở mức Testnet sau khi tự đọc kỹ giao dịch; không quảng cáo là đã kiểm toán hoặc có tỷ lệ thành công 100%.

## Giao diện SafeChat mới

Giao diện dạng 3 khu vực theo phong cách chat hiện đại: **sidebar tối** (New chat và hội thoại gần đây), **khung chat chính** (câu trả lời, receipt và khung nhập dưới cùng), **bảng ví bên phải** (SubWallet, số dư FLOP, Agent Voucher và trạng thái settlement). Ở điện thoại, sidebar và bảng ví thu gọn thành các panel có thể mở bằng nút trên thanh tiêu đề.

- **New chat:** tạo hội thoại mới độc lập, không mang ngữ cảnh từ chat khác.
- **Recent chats:** chọn, chuyển và xóa hội thoại ngay trong sidebar.
- **Enter để gửi**, Shift+Enter để xuống dòng; mỗi lượt vẫn yêu cầu xác nhận escrow và ký SubWallet.
- **Dữ liệu hội thoại chỉ giữ trong RAM của tiến trình local:** không lưu lời nhắn vào cơ sở dữ liệu hay server bên ngoài, và sẽ mất khi dừng ứng dụng hoặc ngắt kết nối ví. Việc xóa chat không xóa receipt/payment đã ghi trên blockchain.
- **Không có số dư hoặc receipt giả:** bảng ví chỉ hiển thị dữ liệu truy vấn trực tiếp từ FLOP Testnet.

## Kết nối SubWallet và ngôn ngữ

- Trên ứng dụng local, nhấp **Connect Wallet** ở góc trên. Đây là nút kết nối SubWallet thật, không chỉ mở bảng ví.
- Mở khóa extension và chấp thuận quyền truy cập cho địa chỉ `http://127.0.0.1:8789/`. Nếu chỉ chia sẻ **một tài khoản Substrate/SS58**, ứng dụng sẽ tự kết nối. Nếu có nhiều tài khoản, chọn tài khoản Testnet rồi nhấn **Connect selected**.
- Nếu không thấy popup: mở SubWallet → **Settings → Manage website access**, kiểm tra quyền của địa chỉ local; tải lại trang. Bạn cũng có thể thử `http://localhost:8789/`. Không dùng tài khoản EVM-only cho mạng FLOP Testnet.
- Nếu màn hình bị kẹt ở **Waiting for SubWallet permission**, SafeChat sẽ trả lại quyền bấm sau **15 giây** và hiện **Retry connection**. Mở extension để chấp thuận/từ chối yêu cầu đang chờ trước khi thử lại; app không tự tạo thêm yêu cầu đồng thời. Không cần nhập seed hay key.
- Các thông báo hướng dẫn tương tác, lỗi chat và yêu cầu ký dùng **tiếng Việt**; bốn câu hỏi **gợi ý để chat dùng tiếng Anh**. Bảng **Wallet / Agent Voucher và trạng thái của bảng ví dùng tiếng Anh**.
- Không nhập seed phrase hoặc private key. Việc **Disconnect** trong SafeChat ngắt kết nối và xóa hội thoại local; để thu hồi quyền website trong extension, vào **Manage website access** của SubWallet.

## Danh sách miner thay đổi khi nhấn gửi

Nếu thấy thông báo **Miner no longer appears in the current directory** từ phiên bản cũ: danh bạ miner cộng đồng có thể đổi thứ tự khi tải lại và miner đã chọn có thể bị đẩy khỏi nhóm 15 ứng viên mặc định. Bản mới kiểm tra lại **đúng địa chỉ miner, model và HTTPS endpoint đã chọn** trong toàn bộ danh bạ khi gửi. Nếu miner vẫn còn thì tiếp tục; nếu đã biến mất hoặc giá vượt giới hạn, SafeChat dừng **trước khi mở channel và ký** — không chuyển tiền sang miner khác.

Nhấn nút **↻** bên cạnh ô chọn miner để làm mới danh sách, kiểm tra lại giá/địa chỉ rồi xác nhận riêng từng lần gửi. Không có việc tự đổi miner rồi tự thanh toán. Nếu có lỗi trước khi bắt đầu, nội dung prompt vẫn giữ nguyên để bạn kiểm tra và gửi lại khi phù hợp.

## Khi có lỗi / giao dịch bị treo

    npm.cmd run recovery

Không gửi lại prompt trong khi có channel chưa xác minh. Tự đối chiếu giao dịch và settlement trên FLOP Testnet Explorer. Sau khi xác nhận đúng tình trạng chain mới có thể xóa khóa phiên bằng lệnh recovery có xác nhận; hành động này **không hoàn FLOP và không kết thúc channel trên chain**.

## Giới hạn đã biết

- Đạt kiểm thử giả lập không chứng minh toàn hệ thống an toàn
- Chưa có kiểm toán độc lập, chưa có bằng chứng settlement live của chính SafeChat
- Một phiên có thể mất toàn bộ escrow, tối đa 0,95 Test FLOP; không có bảo đảm hoàn lại
- SDK, miner, endpoint, hệ điều hành, các plugin trình duyệt và thư viện là các vùng tin cậy riêng
- Miner có thể xử lý nội dung prompt — không nhập bí mật, API key hoặc dữ liệu nhạy cảm
- Voucher Testnet không bảo đảm quy đổi token Mainnet

Khi chưa hoàn tất kiểm tra end-to-end và rà soát bảo mật, đây là bản dành cho phát triển/đánh giá, **không phải hướng dẫn yêu cầu cộng đồng chi tiêu Test FLOP**.
