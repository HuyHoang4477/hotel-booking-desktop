"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { sessionFetch } from "@/lib/auth/session-fetch";
import { LoadingSpinner, PageLoading } from "@/components/LoadingSpinner";

type Notice = { kind: "ok" | "error"; text: string } | null;

const roleLabel = {
    ROLE_GUEST: "Khách hàng",
    ROLE_STAFF: "Nhân viên khách sạn",
    ROLE_ADMIN: "Quản trị viên",
} as const;

async function send(url: string, method: string, body: unknown): Promise<{ ok: boolean; message: string }> {
    try {
        const res = await sessionFetch(url, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) return { ok: true, message: "" };
        const fieldMessage = Array.isArray(data.fieldErrors) && data.fieldErrors[0]?.message;
        return { ok: false, message: fieldMessage || data.message || "Thao tác thất bại" };
    } catch {
        return { ok: false, message: "Không thể kết nối đến server" };
    }
}

export default function ProfilePage() {
    const { user, loading, reloadSession } = useAuth();
    const [fullName, setFullName] = useState("");
    const [phone, setPhone] = useState("");
    const [profileNotice, setProfileNotice] = useState<Notice>(null);
    const [savingProfile, setSavingProfile] = useState(false);
    const initializedForUserId = useRef<number | null>(null);
    const profileDirty = useRef(false);

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [passwordNotice, setPasswordNotice] = useState<Notice>(null);
    const [savingPassword, setSavingPassword] = useState(false);

    useEffect(() => {
        if (!user) {
            initializedForUserId.current = null;
            profileDirty.current = false;
            return;
        }
        // Only hydrate form fields on initial load / account switch or when untouched,
        // so background 60s / window-focus session checks never erase unsaved user input.
        if (initializedForUserId.current !== user.userId || !profileDirty.current) {
            initializedForUserId.current = user.userId;
            setFullName(user.fullName ?? "");
            setPhone(user.phone ?? "");
        }
    }, [user]);

    if (loading) return <PageLoading />;
    if (!user) return null;

    const submitProfile = async (e: FormEvent) => {
        e.preventDefault();
        setProfileNotice(null);
        const trimmedName = fullName.trim();
        if (!trimmedName) {
            setProfileNotice({ kind: "error", text: "Họ tên không được để trống" });
            return;
        }
        setSavingProfile(true);
        const result = await send("/api/auth/profile", "PUT", { fullName: trimmedName, phone: phone.trim() });
        setSavingProfile(false);
        if (result.ok) {
            profileDirty.current = false;
            await reloadSession();
            setProfileNotice({ kind: "ok", text: "Đã lưu thông tin" });
        } else {
            setProfileNotice({ kind: "error", text: result.message });
        }
    };

    const submitPassword = async (e: FormEvent) => {
        e.preventDefault();
        setPasswordNotice(null);
        if (newPassword.length < 8) {
            setPasswordNotice({ kind: "error", text: "Mật khẩu mới phải từ 8 ký tự trở lên" });
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordNotice({ kind: "error", text: "Mật khẩu xác nhận không khớp" });
            return;
        }
        setSavingPassword(true);
        const result = await send("/api/auth/password/change", "POST", { currentPassword, newPassword });
        setSavingPassword(false);
        if (result.ok) {
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
            setPasswordNotice({
                kind: "ok",
                text: "Đã đổi mật khẩu. Các thiết bị khác sẽ phải đăng nhập lại.",
            });
        } else {
            setPasswordNotice({ kind: "error", text: result.message });
        }
    };

    const banner = (n: Notice) =>
        n && (
            <div
                role={n.kind === "error" ? "alert" : "status"}
                className={
                    "rounded-xl border px-4 py-3 text-sm " +
                    (n.kind === "error"
                        ? "border-danger-500/20 bg-danger-50 text-danger-600"
                        : "border-success-500/20 bg-success-50 text-success-600")
                }
            >
                {n.text}
            </div>
        );

    return (
        <div className="mx-auto max-w-2xl space-y-10 px-4 py-8">
            <section>
                <h1 className="font-heading text-2xl font-bold text-navy-900">Thông tin tài khoản</h1>
                <p className="mt-1 text-sm text-gray-500">
                    {user.email} · {roleLabel[user.role]}
                </p>
                <form onSubmit={submitProfile} className="mt-6 space-y-5">
                    {banner(profileNotice)}
                    <div>
                        <label htmlFor="fullName" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Họ tên
                        </label>
                        <input
                            id="fullName"
                            className="input"
                            value={fullName}
                            maxLength={150}
                            onChange={(e) => {
                                profileDirty.current = true;
                                setFullName(e.target.value);
                            }}
                        />
                    </div>
                    <div>
                        <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Số điện thoại
                        </label>
                        <input
                            id="phone"
                            type="tel"
                            className="input"
                            value={phone}
                            maxLength={20}
                            inputMode="tel"
                            placeholder="Không bắt buộc"
                            onChange={(e) => {
                                profileDirty.current = true;
                                setPhone(e.target.value);
                            }}
                        />
                    </div>
                    <button type="submit" disabled={savingProfile} className="btn-primary">
                        {savingProfile ? <LoadingSpinner size="sm" label="Đang lưu..." /> : "Lưu thông tin"}
                    </button>
                </form>
            </section>

            <section>
                <h2 className="font-heading text-xl font-bold text-navy-900">Đổi mật khẩu</h2>
                <form onSubmit={submitPassword} className="mt-6 space-y-5">
                    {banner(passwordNotice)}
                    <div>
                        <label htmlFor="current" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Mật khẩu hiện tại
                        </label>
                        <input
                            id="current"
                            type="password"
                            autoComplete="current-password"
                            className="input"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            required
                        />
                    </div>
                    <div>
                        <label htmlFor="new" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Mật khẩu mới
                        </label>
                        <input
                            id="new"
                            type="password"
                            autoComplete="new-password"
                            className="input"
                            value={newPassword}
                            minLength={8}
                            maxLength={100}
                            onChange={(e) => setNewPassword(e.target.value)}
                            required
                        />
                    </div>
                    <div>
                        <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Nhập lại mật khẩu mới
                        </label>
                        <input
                            id="confirm"
                            type="password"
                            autoComplete="new-password"
                            className="input"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                        />
                    </div>
                    <button type="submit" disabled={savingPassword} className="btn-primary">
                        {savingPassword ? <LoadingSpinner size="sm" label="Đang đổi mật khẩu..." /> : "Đổi mật khẩu"}
                    </button>
                </form>
            </section>
        </div>
    );
}
