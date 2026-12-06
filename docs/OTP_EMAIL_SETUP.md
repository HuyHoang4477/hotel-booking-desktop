# Cấu hình gửi OTP qua email (Gmail SMTP)

Dành cho mọi thành viên chạy backend trên máy mình. **Mỗi người dùng Gmail và App Password riêng; không chia sẻ và không commit.**

## 1. Cách hoạt động

1. Khách đăng ký (`POST /api/auth/register`) → backend tạo tài khoản `UNVERIFIED`, sinh OTP 6 số lưu Redis (hết hạn 300 giây, tối đa 5 lần sai, gửi lại cách nhau 60 giây).
2. Backend gửi email OTP **đồng bộ** qua Gmail SMTP (`smtp.gmail.com:587`, STARTTLS).
3. Gửi thất bại → API trả **503** "Khong gui duoc email xac thuc...", OTP bị huỷ, không lưu tài khoản (đăng ký mới).
4. Khách nhập OTP ở `/verify-otp` → tài khoản `ACTIVE`.

Các tham số OTP nằm trong `backend/src/main/resources/application.yml` (mục `otp`).

## 2. Tạo App Password Gmail

1. Đăng nhập tài khoản Gmail dùng để gửi.
2. Bật **Xác minh 2 bước**: <https://myaccount.google.com/security>.
3. Mở <https://myaccount.google.com/apppasswords>, đặt tên (ví dụ `luxstay`) và nhấn Tạo.
4. Google hiển thị mật khẩu **16 chữ cái thường**, dạng `abcd efgh ijkl mnop`. Bỏ dấu cách khi điền.

Không dùng mật khẩu Gmail thường; Google sẽ trả `535 Username and Password not accepted`.

## 3. Điền vào `backend/.env`

```powershell
cd backend
Copy-Item .env.example .env   # chỉ lần đầu; .env đã bị Git bỏ qua
```

```env
GMAIL_USERNAME=ten_ban@gmail.com
GMAIL_APP_PASSWORD=abcdefghijklmnop
```

Quy tắc: không dấu nháy, không dấu cách thừa, `GMAIL_USERNAME` phải là chính tài khoản đã tạo App Password.

## 4. Áp dụng cấu hình

Docker chỉ đọc `.env` lúc tạo container, nên sau khi sửa phải tạo lại:

```powershell
cd backend
docker compose up -d --force-recreate app
```

## 5. Kiểm tra

Kiểm tra kết nối SMTP (không gửi email):

```powershell
(Invoke-RestMethod http://localhost:8080/actuator/health).components.mail
```

`status: UP` là đạt. `DOWN` kèm `535` là sai tài khoản/mật khẩu.

Kiểm tra gửi thật: mở app, đăng ký bằng một email bạn truy cập được, kiểm tra hộp thư (cả Spam), nhập mã ở màn hình OTP.

## 6. Lỗi thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `mail: DOWN`, `535 Username and Password not accepted` | Dùng mật khẩu thường, App Password sai/thiếu ký tự, hoặc chưa bật 2 bước | Tạo lại App Password, điền 16 chữ cái liền |
| Sửa `.env` nhưng vẫn lỗi | Container chưa tạo lại | `docker compose up -d --force-recreate app` |
| Đăng ký trả 503 | Gửi email thất bại | Xem `docker compose logs app --tail 50` |
| 429 khi gửi lại OTP | Cooldown 60 giây | Đợi rồi thử lại |
| Email vào Spam | Gmail dùng tài khoản mới | Đánh dấu "Không phải spam" |
| Gmail giới hạn gửi | Giới hạn của Gmail (khoảng 500 thư mỗi ngày) | Chỉ phù hợp phát triển/demo |

## 7. Lưu ý bảo mật

- `backend/.env` bị Git bỏ qua. Không dán vào chat, issue hay commit. Nếu lộ, thu hồi App Password ngay tại trang App Passwords.
- Gmail SMTP chỉ phù hợp phát triển. Production nên dùng dịch vụ gửi thư riêng (SendGrid, SES, Mailgun…).
