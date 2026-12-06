# FLOP SafeChat — Hướng dẫn tiếng Việt

**Trạng thái: BẢN THỬ NGHIỆM. CHƯA KIỂM TOÁN ĐỘC LẬP. CHƯA XÁC NHẬN THANH TOÁN TESTNET END-TO-END. KHÔNG QUẢNG BÁ LÀ AN TOÀN TUYỆT ĐỐI.**

FLOP SafeChat là ứng dụng độc lập của cộng đồng, không phải phần mềm chính thức của FLOP Labs. Repo do bearbaba quản lý nhưng vẫn phụ thuộc FLOP SDK, npm, SubWallet và miner độc lập.

## Tại sao repo này giảm rủi ro?

- Chỉ kết nối SubWallet trong trình duyệt; KHÔNG tạo ví hoặc nhập seed phrase/private key/keystore
- Phải bấm riêng nút ký, sau đó người dùng còn phải xác nhận trong SubWallet
- Giới hạn escrow cứng: tối đa 5 Test FLOP/phiên (ô nhập ban đầu 0,95; chọn model không tự sửa số FLOP đã nhập) và chỉ một phiên đang chạy
- Server local 127.0.0.1:8789; kiểm tra nguồn truy cập, token, mạng/genesis FLOP Testnet
- Lưu nhật ký phiên chưa giải quyết và khóa chi tiêu tiếp sau sự cố; không tự gửi lại
- Tải miner đang quảng bá từ nguồn cộng đồng cố định `https://flop.tensormesh.app/api/miners` (không chính thức); lọc địa chỉ SS58, tên miền HTTPS, model và giá tối thiểu. FLOP SDK vẫn phải xác minh danh tính và biên lai on-chain.

## Cài trên Windows (PowerShell)

Yêu cầu Node.js 22+ và Git for Windows.

    git clone --branch main https://github.com/bearbaba/FLOP-SAFECHAT.git
    cd FLOP-SAFECHAT
    npm.cmd ci --ignore-scripts
    npm.cmd test
    npm.cmd start

Nếu dùng Git Bash (MINGW64), dùng `npm` thay cho `npm.cmd`; thư mục Windows có dạng `/c/Users/Admin/FLOP-SAFECHAT`. Nếu đã cài, dùng `git pull --ff-only origin main`, `npm ci --ignore-scripts` và `npm test`. Không xóa journal khi cập nhật; không dừng ứng dụng chỉ để cập nhật nếu phiên đang xử lý.

Chỉ tiếp tục khi tất cả bài kiểm thử PASS. Sau đó mở http://127.0.0.1:8789/ bằng Chrome trên cùng máy và dùng ví **SubWallet Testnet riêng, không chứa tiền thật**. Giữ cửa sổ PowerShell đang chạy; Ctrl+C để dừng.

**Đã nối chức năng chat trả phí và ghi nhận Voucher:** mở Chrome, chọn SubWallet Testnet riêng, xem miner và giá tối thiểu (thường 0,9 Test FLOP ở một số miner), nhập prompt, xác nhận escrow tối đa 5 Test FLOP, duyệt từng chữ ký SubWallet. Ứng dụng gọi SDK Direct Session, hiển thị câu trả lời, channel/settlement receipt rồi đọc số dư Voucher on-chain trước/sau phiên.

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

## Chọn miner và escrow

Ô chọn chỉ hiển thị qwen3-14b và qwen3-8b; model vẫn chọn được kể cả khi không có offer; nút Gửi chỉ mở khi có miner phù hợp. Mỗi lựa chọn gắn với một miner cụ thể, ưu tiên bằng chứng settlement nếu đã có, sau đó giá tối thiểu thấp nhất. Địa chỉ, endpoint và giá vẫn được hiển thị trong bước xác nhận trước ký. Nhập escrow cho từng câu (0,01–5 FLOP, ô nhập ban đầu 0,95; bạn tự điều chỉnh theo mức tối thiểu miner công bố); toàn bộ escrow có thể được chi. Bằng chứng settlement gần đây chỉ mang tính tham khảo. Kiểm tra settlement chạy độc lập và không chặn gửi. SafeChat không tự đổi miner khi offer biến mất.

Bằng chứng chỉ xác nhận miner account từng có settlement, không chứng minh endpoint/model hiện tại đã phục vụ phiên đó hoặc đảm bảo inference tiếp theo. Quét ngắn có thể bỏ sót miner hoạt động tốt; nếu RPC lỗi hoặc không có dữ liệu, không suy diễn miner hoạt động. SDK vẫn cần xác minh miner và receipt; không bỏ khóa journal cũ.

## Danh sách miner thay đổi khi nhấn gửi

Nếu thấy thông báo **Miner no longer appears in the current directory** từ phiên bản cũ: danh bạ miner cộng đồng có thể đổi thứ tự khi tải lại và miner đã chọn có thể bị đẩy khỏi nhóm 15 ứng viên mặc định. Bản mới kiểm tra lại **đúng địa chỉ miner, model và HTTPS endpoint đã chọn** trong toàn bộ danh bạ khi gửi. Nếu miner vẫn còn thì tiếp tục; nếu đã biến mất hoặc giá vượt giới hạn, SafeChat dừng **trước khi mở channel và ký** — không chuyển tiền sang miner khác.

Nhấn nút **↻** bên cạnh ô chọn miner để làm mới danh sách, kiểm tra lại giá/địa chỉ rồi xác nhận riêng từng lần gửi. Không có việc tự đổi miner rồi tự thanh toán. Nếu có lỗi trước khi bắt đầu, nội dung prompt vẫn giữ nguyên để bạn kiểm tra và gửi lại khi phù hợp.

## Bảng ví đã kết nối và tiến trình thanh toán

- Khi server local đã ghi nhận địa chỉ ví, mục **My Wallet** hiển thị **Connected · FLOP Testnet** và số dư FLOP/Voucher on-chain; các nút **Connect SubWallet / Retry connection / Connect selected** được ẩn đi. Nút **Disconnect Wallet** chỉ khả dụng khi không còn chữ ký hoặc phiên thanh toán đang chạy.
- Bảng tiến trình trong khung chat gồm 6 mốc: chuẩn bị → chữ ký SubWallet được chuyển tới SDK → channel ID đã chuẩn bị → miner output/receipt đã xác minh → SDK trả kết quả settlement → số dư Agent Voucher tăng được quan sát trên chain. Đây là **các trạng thái khác nhau**, không có dấu xác nhận khi chưa có bằng chứng.
- Bộ đếm chỉ thể hiện thời gian kể từ khi bắt đầu phiên, không đoán thời gian hoàn thành. Nếu vượt 20 phút, giao diện cảnh báo kiểm tra trực tiếp Explorer; **không tự động mở lại phiên**.
- Trong lúc status là **Waiting for miner**, **Opening**, **Settling** hoặc đang chờ chữ ký, đừng đóng terminal/chạy lại `npm.cmd start`, đừng gửi lại prompt hoặc chuyển ví. Sau khi kết thúc hoặc xác minh trạng thái chain, mới cập nhật code. Nếu session không rõ kết quả, chạy `npm.cmd run recovery` để đọc journal (lệnh này không tự giải quyết kênh on-chain).
- Lịch sử các phiên được giữ trong RAM; dữ liệu Voucher của một phiên không tự động cộng dồn các lần chuyển Voucher ngoài phiên sau này.

## Khởi động báo RPC timed out / RPC unreachable

Endpoint duy nhất được FLOP Labs công bố cho **Testnet** là `wss://testnet.flop.network`. FLOP SDK 0.14.0 đã có giới hạn thời gian kết nối; SafeChat dùng mặc định **45 giây** thay vì 10 giây, vẫn bắt buộc kiểm tra genesis trước khi sử dụng ví. Nếu máy hoặc public RPC bị chậm/ngắt kết nối, không có cách sửa frontend để tự tạo lại quyền truy cập RPC.

Khi thấy `RPC unreachable`, **đừng xóa `.local/session-journal.json`**, đừng gửi lại một giao dịch chưa xác định và đừng đổi RPC sang Devnet. Trước tiên chạy lệnh kiểm tra **chỉ đọc, không cần kết nối ví**:

    npm.cmd run rpc:check

Kết quả gồm kiểm tra DNS, kết nối TCP 443 và WebSocket RPC, sau đó đối chiếu genesis/block. Nếu muốn điều chỉnh thời gian chờ của FLOP SDK khi mạng chậm, với **Git Bash**:

    export FLOP_RPC_TIMEOUT_MS=60000
    npm.cmd start

Hoặc dùng **PowerShell**:

    $env:FLOP_RPC_TIMEOUT_MS="60000"
    npm.cmd start

Chỉ chấp nhận giá trị 10.000–120.000 ms. Nếu DNS/TCP không thành công, thử kết nối Internet hoặc mạng hotspot khác và kiểm tra firewall/proxy. Nếu DNS/TCP hoạt động nhưng WebSocket RPC vẫn lỗi, có thể phía RPC quá tải/chặn kết nối; theo dõi kênh chính thức của FLOP Labs. **Không có RPC Testnet dự phòng được xác minh trong tài liệu chính thức.** Không có giao dịch nào được tạo ở bước kiểm tra RPC.

**Lưu ý:** Nếu trước đó đã có payment channel đang xử lý, chỉ khởi động lại sau khi xác minh trạng thái kênh; CI PASS không kiểm tra kết nối RPC trực tiếp hoặc bảo đảm thanh toán thành công.

## Khi có lỗi / giao dịch bị treo

Trên thẻ phiên cũ, bấm **Xử lý phiên cũ**. SafeChat kiểm tra đúng channel và ví gốc tại finalized head. Nếu channel Open quá hạn, chưa settlement, không có transcript/turn/dispute hoặc compute đã tiêu thụ, ứng dụng cho phép xác nhận và ký đúng `computeChannel.timeout` bằng SubWallet. Phí mạng ước tính phải không vượt 0,03 Test FLOP (phí thực tế có thể thay đổi). Chỉ mở khóa sau sự kiện hoàn tiền thành công và xác minh channel Closed; nếu channel đã Closed từ trước, cần xác nhận riêng, không tự khẳng định đã hoàn tiền. Nếu kết quả gửi recovery chưa rõ, ứng dụng không tự gửi lại. Các trạng thái khác cần kiểm tra thủ công. Tính năng này chưa được xác minh end-to-end với ví thật.

Lệnh chẩn đoán chỉ đọc vẫn có sẵn:

    npm.cmd run recovery

Không gửi lại prompt trong khi có channel chưa xác minh. Tự đối chiếu giao dịch và settlement trên FLOP Testnet Explorer. Sau khi xác nhận đúng tình trạng chain mới có thể xóa khóa phiên bằng lệnh recovery có xác nhận; hành động này **không hoàn FLOP và không kết thúc channel trên chain**.

## Giới hạn đã biết

- Đạt kiểm thử giả lập không chứng minh toàn hệ thống an toàn
- Chưa có kiểm toán độc lập, chưa có bằng chứng settlement live của chính SafeChat
- Một phiên có thể mất toàn bộ escrow, tối đa 5 Test FLOP nếu bạn chủ động xác nhận; không có bảo đảm hoàn lại
- SDK, miner, endpoint, hệ điều hành, các plugin trình duyệt và thư viện là các vùng tin cậy riêng
- Miner có thể xử lý nội dung prompt — không nhập bí mật, API key hoặc dữ liệu nhạy cảm
- Voucher Testnet không bảo đảm quy đổi token Mainnet

Khi chưa hoàn tất kiểm tra end-to-end và rà soát bảo mật, đây là bản dành cho phát triển/đánh giá, **không phải hướng dẫn yêu cầu cộng đồng chi tiêu Test FLOP**.

## V0.3: Chat qua API chính thức — 06/12/2026

- Direct Wallet Chat vẫn dùng signed offer và proof đầy đủ. Worker HTTP 401/403 là giới hạn truy cập; không vượt xác thực. Route thử nghiệm mailbox endpoint-ads đã trả 404 trong CI live và bị loại bỏ.
- Free broker và Gateway key cá nhân: trong SafeChat chọn AI Chat · Free / Gateway hoặc chạy độc lập `node scripts/gateway-chat.mjs` rồi mở http://127.0.0.1:8790/. Không cần RPC hoặc SubWallet cho hai chế độ API.
- Lấy free API key tại https://broker.testnet.flop.network/; gateway key cá nhân lấy qua https://chat.flop.network/. Nhập key trực tiếp trên localhost, không gửi key cho người khác. Key chỉ truyền đến origin chính thức cố định; không lưu disk, không tự retry.
- Free broker không tiêu FLOP ví. Gateway allowance riêng, không tự xác nhận spend ví/Voucher. Nạp/rút wallet-paid và xác minh settlement sử dụng giao diện chính thức; SafeChat chưa tự ký hoặc chuyển tiền.
- Tài liệu: https://docs.flop.network/docs/send-to-specific-miner và https://docs.flop.network/docs/agent-integration.


## Bảo vệ phí và capacity — 06/12/2026
Đọc runtime và storage cùng finalized head. Hệ số phí tối đa 5x là chính sách bảo thủ riêng của ứng dụng. Capacity rate là telemetry, rate 0 bị từ chối; không áp dụng ngưỡng 4096 từ một lỗi gateway 90-block sang direct session khác. Readiness không bảo đảm capacity còn trống khi giao dịch được đưa vào block.
SDK beforeOpen bắt buộc đúng signed offer; dựng chính extrinsic được đề nghị và gọi paymentInfo bằng public agent address, không ký. Từ chối dự toán phí mở vượt 0.25 FLOP hoặc free balance không đủ escrow + 2 lần phí ước tính + 0.5 FLOP dự phòng. Đây là các ngưỡng local, không phải giới hạn FLOP Labs. Dự toán không phải phí tối đa được cưỡng chế on-chain; chưa tích hợp đầy đủ fee bound cho tất cả lệnh settlement/recovery. Không phát hành main trước khi xác minh live và cơ chế giới hạn phí đầy đủ. Read-only discovery không dựng giao dịch thực tế nên không chứng minh đã có fee quote.
