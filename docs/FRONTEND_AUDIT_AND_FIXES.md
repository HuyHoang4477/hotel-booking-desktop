# Báo cáo Rà soát & Cập nhật Frontend (LuxHotel Desktop)

- **Ngày thực hiện:** 22/12/2026
- **Phạm vi:** Toàn bộ mã nguồn `frontend/` (Next.js App Router, API Route Handlers, Components, Auth/API Client, AI Gateway, CSS/Tailwind) và phần bảo vệ khóa tài khoản Admin đồng bộ phía `backend/`.
- **Mục tiêu:** Khắc phục lỗi Lint, đóng lỗ hổng bảo mật ở lớp proxy, xử lý bug chức năng/race condition/múi giờ, cải thiện UX/Accessibility/độ tương phản và dọn dẹp mã nguồn thừa.

---

## 1. Bảo mật, API Route Handlers & AI Gateway

### 1.1. Backend API Proxy (`frontend/src/app/api/backend/[...path]/route.ts`)
- **Đóng lỗ hổng lộ JWT (`httpOnly` bypass):** Gỡ `"auth"` khỏi `ALLOWED_PREFIXES`. Trước đây client/script có thể gọi `/api/backend/auth/login` để nhận raw `accessToken`/`refreshToken` dạng JSON.
- **Khôi phục tương thích Electron Smoke Test:** Cho phép prefix `"desktop-test"` chỉ khi biến môi trường `DESKTOP_SMOKE_REPORT` được bật (không mở trên môi trường chạy thật).
- **An toàn HTTP & Giới hạn bộ nhớ:**
  - Bỏ gửi `Content-Type: application/json` trên request `GET`/`HEAD`.
  - Kiểm tra `multipart/form-data;` không phân biệt chữ hoa/thường.
  - Đọc request stream theo giới hạn dung lượng (`MAX_BODY_BYTES = 1 MB`, `MAX_MULTIPART_BYTES = 3 MB`) thay vì buffer toàn bộ vào RAM trước khi kiểm tra.
  - Xử lý an toàn mã trạng thái không cho phép body (`204`, `205`, `304` và method `HEAD`) để tránh `TypeError` khi tạo `NextResponse`.

### 1.2. Các Route Handler nội bộ (`api/auth/*`, `api/bookings/*`, `api/desktop/*`, `api/ai/*`)
- **Không còn tự đăng xuất khi mạng/server gián đoạn (`api/auth/refresh/route.ts`):** Chỉ gọi `clearAuthCookies()` khi backend trả `401` hoặc `403`, không xóa phiên khi gặp lỗi mạng hoặc `502`/`504`/`500`.
- **Chuẩn hóa parse JSON & header (`lib/api/route-helpers.ts`):** Thêm helper `readJsonObject()` và `noStoreJson()`:
  - Trả mã `400` thay vì crash `500` khi nhận JSON không hợp lệ hoặc body rỗng ở toàn bộ route `POST`/`PUT`.
  - Bổ sung `Cache-Control: no-store` cho các endpoint nhạy cảm.
  - Trả kèm `assignedHotelId` trong response của `login` và `refresh`.
  - Sửa `api/auth/me/route.ts` trả `{ message: "Chưa đăng nhập" }` thay vì JSON `null` khi `401`.
  - Chuẩn hóa thông báo tiếng Việt có dấu.
- **Bookings & Desktop Status:**
  - `api/bookings/[id]/route.ts`: Kiểm tra chặt `id` nguyên dương trước khi gọi backend (tránh gửi `/api/bookings/NaN`), chuyển tiếp `expectedFee` khi hủy đơn, thêm `dynamic = "force-dynamic"`.
  - `api/desktop/status/route.ts`: Tách `AbortSignal.timeout(5000)` riêng cho từng bước kiểm tra readiness và fallback `/api/hotels` (ưu tiên `HEAD` trước khi `GET`).
  - `api/ai/[action]/route.ts`: Không gọi `getAccessToken()` thừa khi kiểm tra `GET /api/ai/status`.

### 1.3. AI Gateway (`frontend/src/lib/ai/gateway.ts`)
- Phân biệt lỗi vượt dung lượng từ client (`413`) với phản hồi quá lớn từ AI service (`502`).
- Trả đúng mã `504` khi gặp `TimeoutError` thay vì gộp chung thành `502`.
- Dùng optional chaining `payload?.requestId` để tránh `TypeError` nếu upstream trả về JSON `null`.
- Kiểm tra `content-type` không phân biệt chữ hoa/thường.

---

## 2. Xác thực, Phiên đăng nhập & Middleware

### 2.1. Ổn định trạng thái phiên (`frontend/src/lib/auth/AuthContext.tsx`)
- **Khắc phục lỗi ghi đè form mỗi 60 giây hoặc khi Alt-Tab (`window.focus`):** So sánh sâu các trường của `SessionUser` (`userId`, `email`, `role`, `assignedHotelId`, `fullName`, `phone`) trước khi `setUser(...)`; nếu không đổi thì giữ nguyên reference cũ.
- **Sửa lỗi `logout()` im lặng:** Ném `Error` khi `POST /api/auth/logout` không trả `2xx` để thanh thông báo ở `DesktopShell` báo lỗi đúng.
- Định dạng lại mã nguồn rõ ràng, dễ bảo trì.

### 2.2. Middleware & Luồng Đăng nhập (`middleware.ts`, `login/page.tsx`)
- Định dạng lại `frontend/src/middleware.ts` rõ ràng.
- **`frontend/src/app/login/page.tsx`:**
  - Nếu người dùng đã đăng nhập (hoặc vừa tự refresh token thành công sau khi access token hết hạn) và có quyền truy cập `redirectTo`, tự động chuyển về đúng trang đích mà không cần nhập lại mật khẩu.
  - Nếu đã đăng nhập nhưng vai trò hiện tại không đủ quyền với `redirectTo` (ví dụ `ROLE_GUEST` truy cập `/admin`), giữ ở trang đăng nhập và hiển thị cảnh báo phân quyền rõ ràng, tránh vòng lặp redirect.
  - Bọc `res.json().catch(() => ({}))`, trim email, thêm `autoComplete`, `role="alert"` và `aria-label` cho nút ẩn/hiện mật khẩu.

### 2.3. Hồ sơ cá nhân & Các trang mật khẩu / OTP
- **`frontend/src/app/desktop/profile/page.tsx`:** Chỉ đồng bộ dữ liệu `user` vào ô nhập khi khởi tạo, đổi tài khoản hoặc form chưa bị chỉnh sửa (`profileDirty`), đảm bảo người dùng đang nhập liệu không bao giờ bị mất nội dung.
- **`frontend/src/app/register/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `verify-otp/page.tsx`:**
  - Bọc `res.json().catch(() => ({}))`, trim email/họ tên.
  - Dọn dẹp `setTimeout` khi unmount (tránh redirect ngoài ý muốn sau khi người dùng đã chuyển trang).
  - Sửa `verify-otp`: sửa hiệu ứng đếm ngược `cooldown` không còn tạo lại `setInterval` mỗi giây, hỗ trợ autofill/dán 6 chữ số `one-time-code`, xóa các chữ số dư khi dán chuỗi ngắn, khóa nút gửi sau khi xác thực thành công, thêm `aria-label` cho từng ô OTP và `role="alert"`/`role="status"`.

---

## 3. Chuẩn hóa Ngày/Giờ Việt Nam & Tìm kiếm Địa điểm

### 3.1. Helper ngày giờ thống nhất (`frontend/src/lib/date.ts` — file mới)
- Tập trung toàn bộ xử lý ngày giờ theo múi giờ **`Asia/Ho_Chi_Minh`**:
  - `getHotelToday()`, `addHotelDays()`, `subtractHotelYears()` (xử lý an toàn năm nhuận 29/02), `diffHotelNights()`, `isValidIsoDate()`, `getHotelWeekday()`.
  - `formatIsoDateVi()`, `formatDayMonth()`, `formatDateTimeVi()`, `formatDateVi()`, `formatFullTodayVi()`.
- Loại bỏ hoàn toàn lỗi lệch ngày UTC trong khung **00:00–07:00 giờ Việt Nam** và nguy cơ crash `RangeError: Invalid time value` khi gặp chuỗi ngày sai định dạng.

### 3.2. Cải thiện bộ lọc địa điểm (`frontend/src/lib/search/locations.ts`)
- Sửa lỗi khớp chuỗi con sai ngữ cảnh bằng so khớp theo ranh giới từ (tránh `"Thới An"` bị nhận nhầm là `"Hội An"`, `"Quận 10/11/12"` bị nhận nhầm là `"Quận 1"`).
- Hỗ trợ nhận diện alias trong truy vấn nhiều từ (ví dụ `"Khách sạn Đà Nẵng"`).
- Bảo vệ trước trường `name`/`address` rỗng hoặc `null`.
- Bổ sung thêm các điểm đến phổ biến tại Việt Nam: Huế, Quy Nhơn, Phan Thiết, Ninh Bình, Cần Thơ.

---

## 4. Luồng Khách hàng (Trang chủ, Khách sạn, Tìm kiếm, Đặt phòng, Thanh toán, Đánh giá)

- **`frontend/src/components/SearchForm.tsx`:**
  - Sửa lỗi ESLint `jsx-a11y/role-has-required-aria-props`: bổ sung `aria-controls` + `id` (qua `useId()`) cho combobox và listbox, thêm `role="option"` và `htmlFor`/`id` cho toàn bộ nhãn/ô nhập.
  - Nhận prop tùy chọn `hotels` từ trang cha để loại bỏ lời gọi trùng `hotelApi.list()`.
  - Tự đồng bộ state khi props `default*` thay đổi (không cần remount bằng `key` ở trang tìm kiếm).
  - Sửa `min` ngày trả phòng ở chế độ `compact` tối thiểu +1 ngày so với ngày nhận phòng.
- **`frontend/src/app/page.tsx`:** Định dạng lại mã nguồn, truyền `hotels` xuống `<SearchForm hotels={hotels} />`, thêm cơ chế chống race/unmount.
- **`frontend/src/app/hotels/page.tsx`:** Hiển thị trạng thái lỗi + nút `"Thử lại"` thay vì nuốt lỗi và báo nhầm 0 khách sạn; thêm `aria-label` cho ô tìm kiếm và `aria-pressed` cho các chip điểm đến.
- **`frontend/src/app/hotels/[id]/page.tsx`:**
  - Validate `id`, thêm trạng thái lỗi + nút `"Thử lại"` thay vì hiện `"Không tìm thấy khách sạn"` khi lỗi mạng.
  - Thay danh sách tiện nghi/chính sách hardcode trong modal xem phòng bằng dữ liệu tiện nghi thực (`roomType.amenityIds` đối chiếu `availabilityApi.amenities()`).
  - Bổ sung phím `Escape`, mũi tên `ArrowLeft`/`ArrowRight` (Lightbox), `role="dialog"`, `aria-modal="true"`, ẩn mũi tên chuyển ảnh khi chỉ có 1 ảnh và kiểm tra biên `images[lightboxIndex]`.
- **`frontend/src/app/search/page.tsx` & `frontend/src/components/RoomTypeCard.tsx`:**
  - Chặn crash `RangeError` khi URL có `?checkIn`/`?checkOut` sai định dạng; validate `guests`, `rooms`, `hotelId` và không cho giá âm.
  - Xóa kết quả cũ khi tìm kiếm mới báo lỗi; đợi metadata khách sạn xong mới kết luận 0 kết quả khi lọc theo địa chỉ.
  - Bỏ `key={...}` remount `SearchForm`, truyền `hotels` vào `SearchForm` và truyền đúng `guests` vào `<RoomTypeCard />` để link `/book?...` giữ nguyên số khách đã tìm (mã hóa bằng `URLSearchParams`).
  - Bổ sung nút `"Bỏ bộ lọc nhanh"` ở màn hình 0 kết quả và thêm `aria-label`/`aria-pressed`.
- **`frontend/src/app/book/page.tsx`:**
  - Kiểm tra chặt `isValidIsoDate` và `nights > 0` (tránh hiển thị `0 đêm` / tổng tiền âm).
  - Cho phép người dùng chỉnh sửa trực tiếp ngày nhận phòng, ngày trả phòng và số khách ngay trên trang xác nhận đặt phòng (thay vì cố định ngày mai → ngày kia khi đi từ trang chi tiết khách sạn).
  - Bọc `res.json().catch(() => ({}))` và format ngày an toàn không lệch múi giờ.
- **`frontend/src/app/book/[id]/payment/page.tsx` & `frontend/src/components/CountdownTimer.tsx`:**
  - Tích hợp `<CountdownTimer>` hiển thị đồng hồ đếm ngược thời gian giữ chỗ còn lại cho đơn `PENDING_PAYMENT`.
  - Loại bỏ `setInterval` 1 giây re-render cả trang thanh toán; sửa `CountdownTimer` không tái tạo `setInterval` mỗi giây.
- **`frontend/src/components/BookingActions.tsx`:**
  - Dùng `formatDateTimeVi()` chống crash khi `freeUntil`/`cancelUntil` rỗng hoặc sai định dạng.
  - Thêm `min={today}` cho ngày nhận phòng, `min={checkIn + 1}` cho ngày trả phòng, tự đẩy ngày trả phòng khi chọn ngày nhận phòng lớn hơn, khóa double-submit và đồng bộ lại ngày khi `booking` cập nhật lúc form đang đóng.
- **`frontend/src/components/HotelReviewsSection.tsx`, `BookingReviewPanel.tsx`, `RefundSummary.tsx`:**
  - Tách fetch đánh giá công khai của khách sạn khỏi fetch danh sách đơn đủ điều kiện viết đánh giá để tránh gọi lại `listByHotel()` 2 lần khi `AuthContext` vừa load xong; thêm sequence guard tránh race condition.
  - Guard `averageRating`, `ratingBreakdown`, `createdAt`; bỏ chuỗi enum thô `CHECKED_OUT` trong văn bản UI; thêm khóa double-submit và `aria-label` cho ô nhập phản hồi/đánh giá.
  - Thêm fallback cho trạng thái hoàn tiền lạ trong `RefundSummary`.

---

## 5. Trợ lý AI (`AssistantWorkspace.tsx` & `AssistantResult.tsx`)

- **Hỗ trợ bộ gõ tiếng Việt (IME):** Kiểm tra `!event.nativeEvent.isComposing` khi nhấn `Enter` để không gửi nhầm câu đang gõ dở dấu.
- **Bảo toàn câu hỏi khi lỗi:** Nếu request chat thất bại, khôi phục lại nội dung người dùng vừa gõ vào ô nhập và gỡ tin nhắn chờ mồ côi.
- **Chống crash & đồng bộ logic:**
  - Bọc `.json().catch(() => null)` để không hiển thị `SyntaxError` thô khi gặp lỗi proxy.
  - Lọc an toàn danh sách khách sạn (`item && typeof item === "object"`).
  - Validate `checkOut > checkIn` và `min` ngày trả phòng ở tab tìm kiếm; gửi kèm `hotelId` khi đang tập trung 1 khách sạn; kiểm tra `hotelId` hợp lệ trước khi xem báo cáo công suất; reset `searchState` khi bấm `"Bắt đầu lại"`.
  - Có fallback render thanh tab nếu phần tử portal `#assistant-toolbar-tabs` chưa sẵn sàng.
- **Sửa múi giờ & Accessibility:** Dùng `lib/date.ts` (`Asia/Ho_Chi_Minh`) cho các chip gợi ý ngày cuối tuần / tuần sau, thêm `role="group"`/`role="region"` cho các khối có `aria-label`, ổn định React `key`.

---

## 6. Khu vực Lễ tân (Staff)

- **`frontend/src/lib/staff/useStaffHotel.tsx`:**
  - Phụ thuộc vào `userId`, `role`, `assignedHotelId` thay vì object `user` để không làm nháy skeleton và mất dữ liệu form mỗi 60s / khi chuyển cửa sổ.
  - Theo dõi `loadedForUser` để sửa race condition `ready === true` ở khung hình đầu tiên của Admin.
  - Validate `selectedHotelId` luôn nằm trong danh sách khách sạn đang hoạt động, dọn state khi đăng xuất và trả về `hotelError`.
- **`frontend/src/app/staff/page.tsx`:** Sửa cả 2 lỗi múi giờ (khoảng 14 ngày UTC và nhãn cột `D/M` bị lệch lùi 1 ngày ở múi giờ âm), xóa dữ liệu khách sạn cũ khi đổi khách sạn, thêm báo lỗi + nút `"Thử lại"`, phân biệt Admin chưa có khách sạn hoạt động vs Staff chưa được gán, bổ sung `<thead>` và `overflow-x-auto`.
- **`frontend/src/app/staff/bookings/page.tsx`:** Thêm hiển thị lỗi + `"Thử lại"`, sequence guard tránh race condition, khóa `actingId` chống double-click Check-in/Check-out, gỡ `whitespace-nowrap` làm tràn bảng khi mở `<BookingActions>`, thêm `aria-label`, `scope="col"` và fallback badge/label.
- **`frontend/src/app/staff/checkin/page.tsx`:**
  - **Sửa bug race condition nghiêm trọng khi chuyển tab:** Xóa danh sách cũ khi đổi tab/khách sạn, dùng sequence guard và quyết định hành động Check-in/Check-out dựa trên **`b.status`** thực tế của booking thay vì biến `tab`.
  - Thêm `actingId` chống bấm đúp, `role="tablist"`/`role="tab"`/`aria-selected`, hiển thị rõ trạng thái chưa gán khách sạn.
- **`frontend/src/app/staff/rooms/page.tsx`:** Chờ `ready` trước khi render, thêm `try/catch` + `error` state + `updatingRoomId` khi đổi trạng thái phòng (trước đây có 2 unhandled promise rejections), xóa danh sách cũ khi đổi khách sạn/loại phòng, thêm `aria-label`.
- **`frontend/src/app/staff/walk-in/page.tsx`:** Thêm `min={today}` cho Check-in, `min={checkIn + 1}` cho Check-out, tự cập nhật Check-out khi đổi Check-in, ràng buộc `guestCount` theo `maxOccupancy` của hạng phòng đã chọn, xóa banner thành công/lỗi cũ khi đổi khách sạn, gắn `htmlFor`/`id` cho các nhãn.

---

## 7. Khu vực Quản trị (Admin)

- **Chống race condition, unhandled rejections & cải thiện modal trên toàn bộ trang Admin:**
  - Thêm `try/catch`, hiển thị lỗi nội tuyến + nút `"Thử lại"`, sequence guard, `role="dialog"` / `aria-modal="true"` / đóng bằng `Escape` / chặn đóng modal khi đang lưu, và bỏ gọi lặp `hotelApi.list()` mỗi lần thay đổi bộ lọc.
- **`frontend/src/app/admin/page.tsx`:** Dùng `Promise.allSettled` kèm banner lỗi thay vì im lặng hiện toàn số `0`; hiển thị ngày tiêu đề theo `Asia/Ho_Chi_Minh`; thêm `title` xem đầy đủ số tiền bị cắt ngắn.
- **`frontend/src/app/admin/bookings/page.tsx`:** Thêm báo lỗi, sequence guard, khóa `actingId`, gỡ `whitespace-nowrap` ở cột chứa `<BookingActions>`, gọi `hotelApi.list()` 1 lần duy nhất.
- **`frontend/src/app/admin/hotels/page.tsx`:** Kiểm tra định dạng JPG/PNG và kích thước tối đa 2 MB ở client trước khi upload, giới hạn độ dài `name`/`address`/`phone` khớp backend, bỏ field `active` thừa khi tạo mới, thêm `deletingId`, ẩn nút xóa với khách sạn đã tạm đóng, thêm `overflow-x-auto` và trạng thái rỗng.
- **`frontend/src/app/admin/payments/page.tsx`:** Format `paidAt` theo giờ Việt Nam, giới hạn số tiền đối soát `<= p.amount`, validate mã hoàn tiền 1–15 chữ số và trim input, reset form đối soát khi đổi bộ lọc/làm mới, thêm `aria-pressed`, `title` cho mã giao dịch bị cắt ngắn và trạng thái busy theo từng dòng.
- **`frontend/src/app/admin/reports/page.tsx`:** Dùng `subtractHotelYears()` sửa lỗi ngày bắt đầu ở năm nhuận/múi giờ, bảo vệ `csvCell` và `groupLabels` trước `null`, dọn thẻ `<a>` tải CSV an toàn, thêm trạng thái đang tải khách sạn, nút thử lại, thông báo khi lưu PDF thành công và key bảng an toàn.
- **`frontend/src/app/admin/reviews/page.tsx`:** Tách fetch `hotelApi.list()` chạy 1 lần, thêm sequence guard, format ngày an toàn bằng `formatDateTimeVi()`, báo lỗi nếu nhập phản hồi toàn khoảng trắng, dọn state đang trả lời nếu xóa đúng đánh giá đó, thêm `aria-label` cho `<textarea>`.
- **`frontend/src/app/admin/room-types/page.tsx`:** Hiển thị lỗi tạo/sửa ngay trong modal (`modalError`) thay vì nuốt lỗi vào `console.error`, kiểm tra `standardOccupancy <= maxOccupancy`, thêm `required`/`maxLength={150}`/`type="url"`, cho phép cuộn dọc modal (`max-h-[90vh] overflow-y-auto`), vô hiệu hóa nút thêm khi chưa có khách sạn, thêm `deletingId` và trạng thái rỗng.
- **`frontend/src/app/admin/rooms/page.tsx`:** Bắt lỗi đầy đủ cho cả 3 luồng tải dữ liệu, tự chuyển bộ lọc sang loại phòng vừa tạo nếu khác loại phòng đang xem, cho phép `floor >= 0`, thêm `updatingId`/`deletingId` và báo lỗi khi đổi trạng thái phòng.
- **`frontend/src/app/admin/users/page.tsx` *(kèm đồng bộ Backend)*:**
  - Bổ sung đầy đủ xử lý lỗi (`error`, `modalError`) và trạng thái bận `busyUserId` cho tạo nhân viên, gán khách sạn và khóa/mở khóa.
  - **Chặn khóa tài khoản Admin:** Với mọi tài khoản `ROLE_ADMIN` chưa bị khóa, thay nút `"Khóa"` bằng nhãn `"Được bảo vệ"` và chặn trong `handleToggleLock`; đồng thời chặn ở API trong `backend/src/main/java/com/hotel/booking/admin/service/AdminUserService.java` (kèm unit test `AdminUserServiceTest.java`) để không thể khóa `ROLE_ADMIN` qua API trực tiếp nhưng vẫn mở khóa được nếu đã lỡ bị khóa trước đó.
  - Khớp validation SĐT `maxLength={10}` theo DTO backend `CreateStaffRequest`, thêm `maxLength` cho các trường còn lại và vô hiệu hóa nút tạo nhân viên khi chưa có khách sạn đang hoạt động.

---

## 8. Shell, Giao diện, Accessibility & Dọn dẹp Dead Code

- **Hết lỗi lặp đôi thông báo lỗi (`lib/api/client.ts` & `components/DesktopShell.tsx`):**
  - `apiFetch` chỉ bắn sự kiện `desktop:api-error` cho lỗi máy chủ/hạ tầng (`status >= 500`), không hiển thị banner toàn cục chồng lên lỗi validation `4xx` của từng form.
  - `DesktopShell` tự xóa `notice` khi điều hướng sang trang khác, sửa logic khớp route `active` (`pathname.startsWith(item.href + "/")`), bổ sung nút menu mở/đóng sidebar dạng drawer cho cửa sổ hẹp (`≤ 900px`), định dạng lại mã nguồn dễ đọc.
- **Độ đọc & tương phản WCAG AA (`frontend/src/app/globals.css`):** Nâng cỡ chữ nội dung/nhãn/input desktop từ `10px–11px` lên `12px–13.5px`, làm đậm các tông chữ xám nhạt khó đọc, thêm style responsive drawer `≤ 900px` và sửa media query `.ai-chat-layout`.
- **Cấu hình Tailwind (`frontend/tailwind.config.js`):** Thêm `"./src/lib/**/*.{js,ts,jsx,tsx,mdx}"` vào `content` (để không purge class của `useStaffHotel.tsx`) và xóa animation `count-down` tham chiếu keyframe không tồn tại.
- **Trang lỗi & 404:** Định dạng lại `frontend/src/app/error.tsx` và tạo mới trang 404 tiếng Việt tại `frontend/src/app/not-found.tsx`.
- **Accessibility cho component dùng chung:**
  - `DesktopIcon.tsx`: Siết kiểu `DesktopIconName` nghiêm ngặt và thêm icon `"menu"`.
  - `Toast.tsx`: Thêm `aria-live="polite"`, `role="status"`/`role="alert"`, `type="button"` và `aria-label="Đóng thông báo"`.
  - `StarRating.tsx`: Thêm `role="img"` kèm `aria-label` nêu rõ điểm số ở chế độ đọc; thêm điều hướng phím mũi tên và roving `tabIndex` ở chế độ chọn sao.
  - `LoadingSpinner.tsx`: Thêm `role="status"`, text `sr-only` và `aria-hidden="true"` cho skeleton.
- **Xóa dead code không còn được import:**
  - `frontend/src/components/Navbar.tsx` (0 tham chiếu, chứa link chết `/account/bookings`).
  - `frontend/src/components/Footer.tsx` (0 tham chiếu, chứa link chết `/account/bookings` và SĐT placeholder `1900 xxxx`).
  - `frontend/src/lib/http/postJson.ts` (0 tham chiếu, bản sao đặt sai tên của `server-client.ts`).

---

## 9. Danh sách File Thay đổi trong `frontend/`

### Tạo mới (2 file)
- `frontend/src/lib/date.ts`
- `frontend/src/app/not-found.tsx`

### Xóa bỏ (3 file)
- `frontend/src/components/Navbar.tsx`
- `frontend/src/components/Footer.tsx`
- `frontend/src/lib/http/postJson.ts`

### Chỉnh sửa
- **Cấu hình & Core:** `frontend/tailwind.config.js`, `frontend/src/middleware.ts`, `frontend/src/app/globals.css`, `frontend/src/app/error.tsx`, `frontend/src/lib/auth/AuthContext.tsx`, `frontend/src/lib/api/client.ts`, `frontend/src/lib/api/route-helpers.ts`, `frontend/src/lib/ai/gateway.ts`, `frontend/src/lib/search/locations.ts`, `frontend/src/lib/staff/useStaffHotel.tsx`
- **API Route Handlers:** `api/backend/[...path]/route.ts`, `api/ai/[action]/route.ts`, `api/desktop/{health,status}/route.ts`, `api/bookings/{hold,me,[id]}/route.ts`, `api/auth/{login,logout,me,profile,refresh,register}/route.ts`, `api/auth/otp/{send,verify}/route.ts`, `api/auth/password/{change,forgot,reset}/route.ts`
- **Trang Khách & Auth:** `app/page.tsx`, `app/hotels/page.tsx`, `app/hotels/[id]/page.tsx`, `app/search/page.tsx`, `app/book/page.tsx`, `app/book/[id]/payment/page.tsx`, `app/desktop/profile/page.tsx`, `app/login/page.tsx`, `app/register/page.tsx`, `app/forgot-password/page.tsx`, `app/reset-password/page.tsx`, `app/verify-otp/page.tsx`
- **Trang Staff:** `app/staff/{page,bookings/page,checkin/page,rooms/page,walk-in/page}.tsx`
- **Trang Admin:** `app/admin/{page,bookings/page,hotels/page,payments/page,reports/page,reviews/page,room-types/page,rooms/page,users/page}.tsx`
- **Components:** `DesktopShell.tsx`, `DesktopIcon.tsx`, `SearchForm.tsx`, `RoomTypeCard.tsx`, `CountdownTimer.tsx`, `BookingActions.tsx`, `BookingReviewPanel.tsx`, `HotelReviewsSection.tsx`, `RefundSummary.tsx`, `AssistantWorkspace.tsx`, `AssistantResult.tsx`, `StarRating.tsx`, `Toast.tsx`, `LoadingSpinner.tsx`

---

## 10. Kết quả Kiểm tra & Lưu ý

### Kết quả xác minh
- `npm --prefix frontend run typecheck` (`tsc --noEmit`): **Pass**
- `npm --prefix frontend run lint` (`eslint src --ext .ts,.tsx --max-warnings=0`): **Pass (0 errors, 0 warnings)**
- `npm --prefix frontend run build` (`next build`): **Pass** (biên dịch toàn bộ 28 static pages, dynamic routes, API routes và middleware)
- `npm run check` & `npm test`: **Pass (4/4)**
- Backend `AdminUserServiceTest`: **Pass (3/3)**

### Lưu ý vận hành & kiểm thử
1. **Playwright E2E (`tests/e2e/booking.spec.cjs` dòng 79–81):** Bài test hủy phòng vẫn đang chờ `window.confirm` gốc sau khi bấm `"Hủy đặt phòng"`, trong khi giao diện hiện tại sử dụng luồng 2 bước xem phí hủy dự kiến (`"Hủy đặt phòng"` → `"Xác nhận hủy"`). Cần cập nhật 3 dòng test này nếu chạy bộ E2E.
2. **Đóng gói Electron:** Sau khi cập nhật mã nguồn frontend, chạy `npm run build:frontend` để đồng bộ bản build mới vào thư mục `runtime/` trước khi đóng gói ứng dụng Desktop.
