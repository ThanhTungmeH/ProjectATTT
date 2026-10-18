# BÁO CÁO KỸ THUẬT: PHÒNG CHỐNG TẤN CÔNG THAO TÚNG VÀ PHÁT LẠI DỮ LIỆU TÀI CHÍNH

**Đơn vị:** Dự án môn An toàn Thông tin  
**Nhóm tác giả:** 4 thành viên  
**Ngày thực hiện:** Tháng 10/2026  

---

## MỤC LỤC
1. GIỚI THIỆU VÀ ĐẶT VẤN ĐỀ
2. CƠ SỞ LÝ THUYẾT VÀ NGUYÊN LÝ AN NINH
   2.1. Tấn công Thao túng dữ liệu (Data Tampering / MITM)
   2.2. Tấn công Phát lại (Replay Attack)
   2.3. Mã xác thực thông điệp hàm băm (HMAC-SHA256)
   2.4. Số dùng một lần (Nonce) và Cửa sổ thời gian (Timestamp Window)
   2.5. Bảo mật phiên quản trị (HttpOnly JWT & Redis Blacklist)
3. THỰC NGHIỆM VÀ KẾT QUẢ ĐẠT ĐƯỢC
   3.1. Kịch bản 1: Hệ thống cơ sở không bảo mật (Phase 1)
   3.2. Kịch bản 2: Thực thi tấn công Red Team (Phase 2)
   3.3. Kịch bản 3: Kích hoạt lá chắn Blue Team (Phase 3)
4. SO SÁNH HIỆU NĂNG VÀ TÍNH KHẢ THI
5. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

---

## 1. Giới thiệu và Đặt vấn đề
Trong các hệ thống công nghệ tài chính (Fintech), dữ liệu về tỷ giá ngoại tệ, lãi suất liên ngân hàng và chỉ số chứng khoán là huyết mạch quyết định tính chính xác của các thuật toán định giá rủi ro, cho vay và thanh khoản. Dữ liệu trên đường truyền (Data in Transit) nếu không được bảo vệ chặt chẽ sẽ là mục tiêu hàng đầu của tin tặc...

*(Báo cáo hoàn chỉnh sẽ được cập nhật số liệu và ảnh chụp từ các buổi demo thực tế của nhóm)*
