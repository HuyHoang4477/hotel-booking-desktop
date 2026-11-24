"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { LoadingSpinner } from "@/components/LoadingSpinner";

export default function ForgotPasswordPage() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);
        try {
            const res = await fetch("/api/auth/password/forgot", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data.message || "Không thể gửi mã OTP");
                return;
            }
            router.push("/reset-password?email=" + encodeURIComponent(email));
        } catch {
            setError("Không thể kết nối đến server");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex min-h-[80vh] items-center justify-center px-4">
            <div className="w-full max-w-md animate-fade-in-up">
                <h1 className="font-heading text-3xl font-bold text-navy-900 text-center">Quên mật khẩu</h1>
                <p className="mt-2 text-center text-gray-500">Nhập email tài khoản, chúng tôi sẽ gửi mã OTP để đặt lại mật khẩu.</p>
                <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                    {error && (
                        <div className="rounded-xl border border-danger-500/20 bg-danger-50 px-4 py-3 text-sm text-danger-600">{error}</div>
                    )}
                    <div>
                        <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-navy-800">Email</label>
                        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                            className="input" placeholder="email@example.com" />
                    </div>
                    <button type="submit" disabled={loading} className="btn-primary btn-lg w-full">
                        {loading ? <LoadingSpinner size="sm" /> : "Gửi mã OTP"}
                    </button>
                </form>
                <p className="mt-6 text-center text-sm text-gray-500">
                    <Link href="/login" className="font-semibold text-brand-500 hover:text-brand-600">Quay lại đăng nhập</Link>
                </p>
            </div>
        </div>
    );
}
