"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useRef, useState, Suspense } from "react";
import { LoadingSpinner, PageLoading } from "@/components/LoadingSpinner";
import Link from "next/link";

function VerifyOtpContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const email = (searchParams.get("email") || "").trim();

    const [otp, setOtp] = useState(["", "", "", "", "", ""]);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [verified, setVerified] = useState(false);
    const [loading, setLoading] = useState(false);
    const [resending, setResending] = useState(false);
    const [cooldown, setCooldown] = useState(0);
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
    const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const resendBannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (redirectTimer.current) clearTimeout(redirectTimer.current);
            if (resendBannerTimer.current) clearTimeout(resendBannerTimer.current);
        };
    }, []);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
        return () => clearTimeout(timer);
    }, [cooldown]);

    const applyDigits = (startIndex: number, raw: string) => {
        const digits = raw.replace(/\D/g, "");
        if (!digits) {
            const next = [...otp];
            next[startIndex] = "";
            setOtp(next);
            return;
        }
        if (digits.length > 1) {
            const next = ["", "", "", "", "", ""];
            const slice = digits.slice(0, 6);
            for (let i = 0; i < slice.length; i++) {
                next[i] = slice[i];
            }
            setOtp(next);
            inputRefs.current[Math.min(slice.length, 5)]?.focus();
            return;
        }
        const next = [...otp];
        next[startIndex] = digits;
        setOtp(next);
        if (startIndex < 5) {
            inputRefs.current[startIndex + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
        if (e.key === "Backspace" && !otp[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
    };

    const handlePaste = (e: React.ClipboardEvent) => {
        e.preventDefault();
        const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
        const next = ["", "", "", "", "", ""];
        for (let i = 0; i < pasted.length; i++) {
            next[i] = pasted[i];
        }
        setOtp(next);
        inputRefs.current[Math.min(pasted.length, 5)]?.focus();
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (loading || verified) return;
        const otpCode = otp.join("");
        if (otpCode.length !== 6) {
            setError("Vui lòng nhập đủ 6 chữ số OTP");
            return;
        }

        setError("");
        setLoading(true);

        try {
            const res = await fetch("/api/auth/otp/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, otpCode }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data.message || "Xác thực thất bại");
                return;
            }

            if (resendBannerTimer.current) {
                clearTimeout(resendBannerTimer.current);
                resendBannerTimer.current = null;
            }
            setVerified(true);
            setSuccess("Xác thực thành công! Đang chuyển đến trang đăng nhập...");
            redirectTimer.current = setTimeout(() => router.push("/login"), 2000);
        } catch {
            setError("Không thể kết nối đến server");
        } finally {
            setLoading(false);
        }
    };

    const handleResend = async () => {
        if (cooldown > 0 || resending || verified) return;
        setResending(true);
        setError("");

        try {
            const res = await fetch("/api/auth/otp/send", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            });

            if (res.ok) {
                setCooldown(60);
                setSuccess("Đã gửi lại mã OTP. Vui lòng kiểm tra email.");
                if (resendBannerTimer.current) clearTimeout(resendBannerTimer.current);
                resendBannerTimer.current = setTimeout(() => setSuccess(""), 3000);
            } else {
                const data = await res.json().catch(() => ({}));
                setError(data.message || "Không thể gửi lại mã OTP");
            }
        } catch {
            setError("Không thể gửi lại mã OTP");
        } finally {
            setResending(false);
        }
    };

    if (!email) {
        return (
            <div className="flex min-h-[80vh] items-center justify-center px-4">
                <div className="text-center">
                    <p className="text-gray-500">Thiếu thông tin email.</p>
                    <Link href="/register" className="btn-primary mt-4 inline-block">
                        Quay lại đăng ký
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="flex min-h-[80vh] items-center justify-center px-4">
            <div className="w-full max-w-md animate-fade-in-up">
                {/* Header */}
                <div className="text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-glow">
                        <svg className="h-7 w-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                    </div>
                    <h1 className="mt-4 font-heading text-3xl font-bold text-navy-900">Xác thực OTP</h1>
                    <p className="mt-2 text-gray-500">
                        Mã xác thực đã được gửi đến <strong className="text-navy-800">{email}</strong>
                    </p>
                </div>

                {/* OTP Form */}
                <form onSubmit={handleSubmit} className="mt-8">
                    {error && (
                        <div role="alert" className="animate-scale-in mb-5 rounded-xl border border-danger-500/20 bg-danger-50 px-4 py-3 text-sm text-danger-600">
                            {error}
                        </div>
                    )}
                    {success && (
                        <div role="status" className="animate-scale-in mb-5 rounded-xl border border-success-500/20 bg-success-50 px-4 py-3 text-sm text-success-600">
                            {success}
                        </div>
                    )}

                    {/* OTP inputs */}
                    <div className="flex justify-center gap-3" onPaste={handlePaste}>
                        {otp.map((digit, i) => (
                            <input
                                key={i}
                                ref={(el) => {
                                    inputRefs.current[i] = el;
                                }}
                                type="text"
                                inputMode="numeric"
                                autoComplete={i === 0 ? "one-time-code" : "off"}
                                aria-label={`Chữ số OTP thứ ${i + 1}`}
                                value={digit}
                                onChange={(e) => applyDigits(i, e.target.value)}
                                onKeyDown={(e) => handleKeyDown(i, e)}
                                className="h-14 w-12 rounded-xl border border-gray-200 bg-white text-center text-2xl font-bold text-navy-900 outline-none transition-all focus:border-brand-400 focus:ring-2 focus:ring-brand-400/20"
                                autoFocus={i === 0}
                            />
                        ))}
                    </div>

                    <button type="submit" disabled={loading || verified} className="btn-primary btn-lg mt-6 w-full">
                        {loading ? <LoadingSpinner size="sm" label="Đang xác thực..." /> : "Xác nhận"}
                    </button>
                </form>

                <div className="mt-6 text-center">
                    <button
                        type="button"
                        onClick={handleResend}
                        disabled={resending || cooldown > 0 || verified}
                        className="text-sm font-medium text-brand-500 hover:text-brand-600 disabled:text-gray-400 transition-colors"
                    >
                        {resending
                            ? "Đang gửi..."
                            : cooldown > 0
                                ? `Gửi lại sau ${cooldown}s`
                                : "Gửi lại mã OTP"}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function VerifyOtpPage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <VerifyOtpContent />
        </Suspense>
    );
}
