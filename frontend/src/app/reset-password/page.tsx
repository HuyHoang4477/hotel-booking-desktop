"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { LoadingSpinner, PageLoading } from "@/components/LoadingSpinner";

function ResetPasswordContent() {
    const router = useRouter();
    const email = (useSearchParams().get("email") || "").trim();
    const [otpCode, setOtpCode] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [loading, setLoading] = useState(false);
    const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (redirectTimer.current) clearTimeout(redirectTimer.current);
        };
    }, []);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError("");
        if (!/^\d{6}$/.test(otpCode)) {
            setError("OTP phải gồm 6 chữ số");
            return;
        }
        if (newPassword.length < 8) {
            setError("Mật khẩu phải từ 8 ký tự trở lên");
            return;
        }
        setLoading(true);
        try {
            const res = await fetch("/api/auth/password/reset", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, otpCode, newPassword }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data.message || "Đặt lại mật khẩu thất bại");
                return;
            }
            setSuccess("Đặt lại mật khẩu thành công! Đang chuyển đến trang đăng nhập...");
            redirectTimer.current = setTimeout(() => router.push("/login"), 2000);
        } catch {
            setError("Không thể kết nối đến server");
        } finally {
            setLoading(false);
        }
    };

    if (!email) {
        return (
            <div className="flex min-h-[80vh] items-center justify-center px-4 text-center">
                <div>
                    <p className="text-gray-500">Thiếu thông tin email.</p>
                    <Link href="/forgot-password" className="btn-primary mt-4 inline-block">
                        Quên mật khẩu
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="flex min-h-[80vh] items-center justify-center px-4">
            <div className="w-full max-w-md animate-fade-in-up">
                <h1 className="font-heading text-3xl font-bold text-navy-900 text-center">Đặt lại mật khẩu</h1>
                <p className="mt-2 text-center text-gray-500">
                    Mã OTP đã được gửi đến <strong className="text-navy-800">{email}</strong>
                </p>
                <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                    {error && (
                        <div role="alert" className="rounded-xl border border-danger-500/20 bg-danger-50 px-4 py-3 text-sm text-danger-600">
                            {error}
                        </div>
                    )}
                    {success && (
                        <div role="status" className="rounded-xl border border-success-500/20 bg-success-50 px-4 py-3 text-sm text-success-600">
                            {success}
                        </div>
                    )}
                    <div>
                        <label htmlFor="otp" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Mã OTP
                        </label>
                        <input
                            id="otp"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                            className="input tracking-[0.5em]"
                            placeholder="000000"
                        />
                    </div>
                    <div>
                        <label htmlFor="pw" className="mb-1.5 block text-sm font-medium text-navy-800">
                            Mật khẩu mới
                        </label>
                        <input
                            id="pw"
                            type="password"
                            required
                            minLength={8}
                            maxLength={100}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="input"
                            autoComplete="new-password"
                        />
                    </div>
                    <button type="submit" disabled={loading || !!success} className="btn-primary btn-lg w-full">
                        {loading ? <LoadingSpinner size="sm" label="Đang đặt lại mật khẩu..." /> : "Đặt lại mật khẩu"}
                    </button>
                </form>
                <p className="mt-6 text-center text-sm text-gray-500">
                    Chưa nhận được mã?{" "}
                    <Link href="/forgot-password" className="font-semibold text-brand-500 hover:text-brand-600">
                        Gửi lại
                    </Link>
                </p>
            </div>
        </div>
    );
}

export default function ResetPasswordPage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <ResetPasswordContent />
        </Suspense>
    );
}
