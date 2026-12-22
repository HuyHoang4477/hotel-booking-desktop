import Link from "next/link";

export default function NotFoundPage() {
    return (
        <div className="desktop-settings">
            <p className="eyebrow">LUXHOTEL · 404</p>
            <h1>Không tìm thấy trang yêu cầu</h1>
            <p className="settings-subtitle">
                Đường dẫn bạn vừa mở không tồn tại hoặc đã thay đổi. Vui lòng quay lại trang chủ để tiếp tục.
            </p>
            <div className="settings-actions mt-6">
                <Link href="/" className="btn-primary">
                    Về trang chủ
                </Link>
                <Link href="/hotels" className="btn-secondary">
                    Khám phá khách sạn
                </Link>
            </div>
        </div>
    );
}
