"use client";

import Link from "next/link";

export default function ErrorPage({
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    return (
        <div className="desktop-settings">
            <p className="eyebrow">LUXHOTEL DESKTOP</p>
            <h1>Chưa thể mở trang này</h1>
            <p className="settings-subtitle">
                Vui lòng thử tải lại hoặc kiểm tra kết nối với máy chủ.
            </p>
            <div className="settings-actions mt-6">
                <button type="button" onClick={reset} className="btn-primary">
                    Thử lại
                </button>
                <Link href="/" className="btn-secondary">
                    Về trang chủ
                </Link>
            </div>
        </div>
    );
}
