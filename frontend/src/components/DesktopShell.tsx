"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { OFFLINE_MESSAGE, UNAVAILABLE_MESSAGE, type BackendConnection } from "@/lib/api/connection";
import { useAuth } from "@/lib/auth/AuthContext";
import { DesktopIcon as Icon, type DesktopIconName } from "./DesktopIcon";

type Item = { href: string; label: string; icon: DesktopIconName };

const guest: Item[] = [
    { href: "/", label: "Khám phá", icon: "home" },
    { href: "/hotels", label: "Khách sạn", icon: "hotel" },
    { href: "/search", label: "Tìm phòng", icon: "search" },
    { href: "/desktop/assistant", label: "Trợ lý LuxHotel", icon: "assistant" },
    { href: "/desktop/bookings", label: "Đặt phòng của tôi", icon: "bookings" },
];

const staff: Item[] = [
    { href: "/staff", label: "Tổng quan lễ tân", icon: "chart" },
    { href: "/staff/bookings", label: "Danh sách đặt phòng", icon: "bookings" },
    { href: "/staff/checkin", label: "Nhận / trả phòng", icon: "check" },
    { href: "/staff/walk-in", label: "Đặt phòng tại quầy", icon: "users" },
    { href: "/staff/rooms", label: "Trạng thái phòng", icon: "room" },
];

const admin: Item[] = [
    { href: "/admin", label: "Tổng quan", icon: "chart" },
    { href: "/admin/bookings", label: "Đặt phòng", icon: "bookings" },
    { href: "/admin/hotels", label: "Khách sạn", icon: "hotel" },
    { href: "/admin/room-types", label: "Hạng phòng", icon: "room" },
    { href: "/admin/rooms", label: "Danh mục phòng", icon: "room" },
    { href: "/admin/users", label: "Tài khoản", icon: "users" },
    { href: "/admin/payments", label: "Giao dịch", icon: "payment" },
    { href: "/admin/reviews", label: "Đánh giá", icon: "assistant" },
    { href: "/admin/reports", label: "Báo cáo", icon: "chart" },
];

const titles: Record<string, string> = {
    "/": "Khám phá kỳ nghỉ",
    "/login": "Đăng nhập",
    "/register": "Tạo tài khoản",
    "/verify-otp": "Xác minh email",
    "/desktop/assistant": "Trợ lý LuxHotel",
    "/desktop/bookings": "Đặt phòng của tôi",
    "/desktop/profile": "Tài khoản của tôi",
    "/forgot-password": "Quên mật khẩu",
    "/reset-password": "Đặt lại mật khẩu",
};

export function DesktopShell({ children }: { children: React.ReactNode }) {
    const { user, logout, loading } = useAuth();
    const pathname = usePathname();
    const router = useRouter();
    const [connection, setConnection] = useState<BackendConnection>("checking");
    const [version, setVersion] = useState("");
    const [notice, setNotice] = useState("");
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const probe = useRef<AbortController | null>(null);

    const checkConnection = useCallback(async () => {
        probe.current?.abort();
        const request = new AbortController();
        probe.current = request;
        try {
            const result = await fetch("/api/desktop/status", { cache: "no-store", signal: request.signal });
            const state = result.ok ? "online" : (await result.json().catch(() => null))?.state;
            if (!request.signal.aborted) {
                setConnection(state === "online" || state === "offline" ? state : "unavailable");
            }
        } catch {
            if (!request.signal.aborted) setConnection("offline");
        }
    }, []);

    useEffect(() => {
        const check = () => {
            void checkConnection();
        };
        const onVisible = () => {
            if (document.visibilityState === "visible") check();
        };
        check();
        const interval = setInterval(check, 15000);
        window.addEventListener("online", check);
        window.addEventListener("offline", check);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            clearInterval(interval);
            probe.current?.abort();
            window.removeEventListener("online", check);
            window.removeEventListener("offline", check);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [checkConnection]);

    useEffect(() => {
        void window.desktop?.getInfo().then((info) => setVersion(info.version)).catch(() => {});
    }, []);

    useEffect(() => {
        const report = (event: Event) => {
            const { message, status } = (event as CustomEvent<{ message: string; status: number }>).detail;
            if (status === 502 || status === 503 || status === 504) void checkConnection();
            setNotice(message);
        };
        window.addEventListener("desktop:api-error", report);
        return () => window.removeEventListener("desktop:api-error", report);
    }, [checkConnection]);

    // Clear transient notices and collapse narrow-screen sidebar on navigation.
    useEffect(() => {
        setNotice("");
        setSidebarOpen(false);
    }, [pathname]);

    const isAdmin = user?.role === "ROLE_ADMIN";
    const isStaff = user?.role === "ROLE_STAFF";
    const guestItems = guest.filter((item) => item.href !== "/desktop/bookings" || !isStaff);
    const staffItems = isStaff || isAdmin ? staff : [];
    const adminItems = isAdmin ? admin : [];
    const items = [...guestItems, ...staffItems, ...adminItems];

    const active =
        items.find((item) => item.href === pathname) ||
        [...items]
            .sort((a, b) => b.href.length - a.href.length)
            .find((item) => item.href !== "/" && pathname.startsWith(item.href + "/"));

    const title =
        titles[pathname] ||
        active?.label ||
        (pathname.startsWith("/book")
            ? "Đặt phòng"
            : pathname.startsWith("/hotels/")
                ? "Chi tiết khách sạn"
                : "LuxHotel");

    const documentAction = async (kind: "print" | "pdf") => {
        try {
            setNotice("");
            if (!window.desktop) {
                window.print();
                return;
            }
            if (kind === "print") {
                const result = await window.desktop.print();
                if (!result.success && result.message !== "cancelled") {
                    setNotice("Chưa in được tài liệu.");
                }
            } else {
                const result = await window.desktop.savePdf();
                if (!result.cancelled) setNotice("Đã lưu tài liệu PDF.");
            }
        } catch {
            setNotice("Không thể thực hiện. Vui lòng thử lại.");
        }
    };

    return (
        <div className="desktop-shell">
            {sidebarOpen && (
                <div
                    className="desktop-sidebar-backdrop"
                    aria-hidden="true"
                    onClick={() => setSidebarOpen(false)}
                />
            )}
            <aside className={"desktop-sidebar" + (sidebarOpen ? " is-open" : "")}>
                <Link href="/" className="desktop-brand">
                    <span className="desktop-monogram">L</span>
                    <span>
                        LuxHotel<small>DESKTOP EXPERIENCE</small>
                    </span>
                </Link>
                <div className="desktop-workspace">
                    <span className="workspace-dot" />
                    <span>
                        {isAdmin ? "Không gian quản trị" : isStaff ? "Không gian lễ tân" : "Không gian của bạn"}
                    </span>
                    <span className="workspace-badge">VN</span>
                </div>
                <div className="desktop-nav-label">KHÁM PHÁ & ĐẶT PHÒNG</div>
                <nav aria-label="Điều hướng chính">
                    {items.map((item, index) => (
                        <div key={item.href}>
                            {staffItems.length > 0 && index === guestItems.length && (
                                <div className="desktop-nav-label">LỄ TÂN (STAFF)</div>
                            )}
                            {adminItems.length > 0 && index === guestItems.length + staffItems.length && (
                                <div className="desktop-nav-label">QUẢN TRỊ (ADMIN)</div>
                            )}
                            <Link
                                href={item.href}
                                className={"desktop-nav-item " + (active?.href === item.href ? "active" : "")}
                                aria-current={active?.href === item.href ? "page" : undefined}
                            >
                                <Icon name={item.icon} />
                                <span>{item.label}</span>
                                {active?.href === item.href && <span className="nav-active-dot" />}
                            </Link>
                        </div>
                    ))}
                </nav>
                <div className="desktop-sidebar-bottom">
                    <div className="desktop-tip">
                        <span className="tip-line" />
                        <p>
                            Một nơi dừng chân.
                            <br />
                            <strong>Nhiều điều đáng nhớ.</strong>
                        </p>
                    </div>
                    {user && (
                        <Link
                            href="/desktop/profile"
                            className={"desktop-nav-item " + (pathname === "/desktop/profile" ? "active" : "")}
                        >
                            <Icon name="users" />
                            <span>Tài khoản của tôi</span>
                        </Link>
                    )}
                    <div className="desktop-account">
                        <div className="desktop-avatar">{user?.email?.charAt(0).toUpperCase() || "K"}</div>
                        <div>
                            <strong>{loading ? "Đang tải…" : user?.email || "Khách ghé thăm"}</strong>
                            <small>
                                {isAdmin
                                    ? "Quản trị viên"
                                    : isStaff
                                        ? "Nhân viên khách sạn"
                                        : user
                                            ? "Thành viên LuxHotel"
                                            : "Chào mừng đến LuxHotel"}
                            </small>
                        </div>
                        {user ? (
                            <button
                                type="button"
                                onClick={() =>
                                    void logout().catch(() => setNotice("Không thể đăng xuất. Vui lòng thử lại."))
                                }
                                title="Đăng xuất"
                                aria-label="Đăng xuất"
                            >
                                <Icon name="logout" size={17} />
                            </button>
                        ) : (
                            <Link href="/login" title="Đăng nhập" aria-label="Đăng nhập">
                                <Icon name="arrow" size={17} />
                            </Link>
                        )}
                    </div>
                </div>
            </aside>

            <div className="desktop-body">
                <header className="desktop-header">
                    <div className="desktop-header-left">
                        <div className="desktop-nav-controls">
                            <button
                                type="button"
                                className="desktop-menu-toggle"
                                onClick={() => setSidebarOpen((open) => !open)}
                                aria-label={sidebarOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
                                aria-expanded={sidebarOpen}
                            >
                                <Icon name="menu" size={18} />
                            </button>
                            <button
                                type="button"
                                onClick={() => router.back()}
                                title="Quay lại"
                                aria-label="Quay lại"
                            >
                                <Icon name="back" size={18} />
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    router.refresh();
                                    void checkConnection();
                                }}
                                title="Làm mới dữ liệu"
                                aria-label="Làm mới dữ liệu"
                            >
                                <Icon name="refresh" size={18} />
                            </button>
                        </div>
                        <span className="desktop-toolbar-divider" />
                        {pathname === "/desktop/assistant" ? (
                            <div id="assistant-toolbar-tabs" className="desktop-assistant-tabs" />
                        ) : (
                            <div className="desktop-breadcrumb">
                                LuxHotel <span>/</span> <strong>{title}</strong>
                            </div>
                        )}
                    </div>
                    <div className="desktop-toolbar">
                        <button
                            type="button"
                            onClick={() => void documentAction("print")}
                            title="In trang hiện tại"
                            aria-label="In trang hiện tại"
                        >
                            <Icon name="print" size={18} />
                        </button>
                        <button
                            type="button"
                            onClick={() => void documentAction("pdf")}
                            className="desktop-pdf"
                        >
                            Lưu PDF
                        </button>
                    </div>
                </header>

                {(connection === "offline" || connection === "unavailable") && (
                    <div className="desktop-offline" role="status">
                        <span>{connection === "offline" ? OFFLINE_MESSAGE : UNAVAILABLE_MESSAGE}</span>
                        <button type="button" onClick={() => void checkConnection()}>
                            Thử lại
                        </button>
                    </div>
                )}

                {notice && (
                    <div className="desktop-notice" role="status">
                        <span>{notice}</span>
                        <button type="button" onClick={() => setNotice("")} aria-label="Đóng thông báo">
                            ×
                        </button>
                    </div>
                )}

                <main className="desktop-content">{children}</main>

                <footer className="desktop-status">
                    <span>
                        <i
                            className={
                                connection === "online"
                                    ? "online"
                                    : connection === "checking"
                                        ? ""
                                        : "offline"
                            }
                        />
                        {connection === "online"
                            ? "Đã kết nối máy chủ"
                            : connection === "checking"
                                ? "Đang kiểm tra kết nối"
                                : connection === "offline"
                                    ? "Ngoại tuyến"
                                    : "Máy chủ chưa sẵn sàng"}
                    </span>
                    <span>
                        LuxHotel Desktop {version && <b>v{version}</b>}
                    </span>
                </footer>
            </div>
        </div>
    );
}
