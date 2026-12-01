# FLOP SafeChat — Hướng dẫn tiếng Việt

**Trạng thái: BẢN THỬ NGHIỆM. CHƯA KIỂM TOÁN ĐỘC LẬP. CHƯA XÁC NHẬN THANH TOÁN TESTNET END-TO-END. KHÔNG QUẢNG BÁ LÀ AN TOÀN TUYỆT ĐỐI.**

FLOP SafeChat là ứng dụng độc lập của cộng đồng, không phải phần mềm chính thức của FLOP Labs. Repo do bearbaba quản lý nhưng vẫn phụ thuộc FLOP SDK, npm, SubWallet và miner độc lập.

## Tại sao repo này giảm rủi ro?

- Chỉ kết nối SubWallet trong trình duyệt; KHÔNG tạo ví hoặc nhập seed phrase/private key/keystore
- Phải bấm riêng nút ký, sau đó người dùng còn phải xác nhận trong SubWallet
- Giới hạn escrow cứng: tối đa 0,95 Test FLOP/phiên và chỉ một phiên đang chạy
- Server local 127.0.0.1:8789; kiểm tra nguồn truy cập, token, mạng/genesis FLOP Testnet
- Lưu nhật ký phiên chưa giải quyết và khóa chi tiêu tiếp sau sự cố; không tự gửi lại
- Không lấy danh sách miner tự động từ địa chỉ tùy ý; cấu hình miner mặc định trống

## Cài trên Windows (PowerShell)

Yêu cầu Node.js 22+ và Git for Windows.

    git clone --branch develop https://github.com/bearbaba/FLOP-SAFECHAT.git
    cd FLOP-SAFECHAT
    npm.cmd ci --ignore-scripts
    npm.cmd test
    npm.cmd start

Chỉ tiếp tục khi tất cả bài kiểm thử PASS. Sau đó mở http://127.0.0.1:8789/ bằng Chrome trên cùng máy và dùng ví **SubWallet Testnet riêng, không chứa tiền thật**. Giữ cửa sổ PowerShell đang chạy; Ctrl+C để dừng.

**Hiện chưa có miner được kích hoạt:** config/miners.json chứa [] để tránh ký trả phí trước khi rà soát miner. Việc clone và khởi động ứng dụng **chưa đồng nghĩa có thể inference trả phí**. Chỉ người quản lý dự án sau khi kiểm chứng miner on-chain mới nên thêm cấu hình.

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
