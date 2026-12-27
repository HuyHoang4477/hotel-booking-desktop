"use client";

import { adminDashboardApi, hotelApi } from "@/lib/api/endpoints";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { DashboardSummaryResponse, HotelResponse } from "@/lib/api/types";
import { formatFullTodayVi } from "@/lib/date";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

function MinimalIcon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
    const props = {
        className,
        fill: "none",
        viewBox: "0 0 24 24",
        stroke: "currentColor",
        strokeWidth: 1.5,
        strokeLinecap: "round" as const,
        strokeLinejoin: "round" as const,
        "aria-hidden": true,
    };
    const paths: Record<string, ReactNode> = {
        calendar: (
            <>
                <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
                <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
            </>
        ),
        layers: (
            <>
                <path d="M12 3 3.5 7.5 12 12l8.5-4.5L12 3Z" />
                <path d="M3.5 12 12 16.5 20.5 12" />
                <path d="M3.5 16.5 12 21l8.5-4.5" />
            </>
        ),
        check: (
            <>
                <circle cx="12" cy="12" r="9" />
                <path d="m8.5 12.2 2.3 2.3 4.7-4.8" />
            </>
        ),
        clock: (
            <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7.5v4.8l3 1.7" />
            </>
        ),
        wallet: (
            <>
                <rect x="3" y="6" width="18" height="13" rx="2" />
                <path d="M3 10h18M16 14.5h2" />
            </>
        ),
        trend: (
            <>
                <path d="M4 17 9.5 11.5 13 15l7-7" />
                <path d="M15.5 8H20v4.5" />
            </>
        ),
        hotel: (
            <>
                <path d="M4 20h16M6 20V5.5A1.5 1.5 0 0 1 7.5 4h9A1.5 1.5 0 0 1 18 5.5V20" />
                <path d="M9.5 8h1M13.5 8h1M9.5 12h1M13.5 12h1M10.5 20v-4h3v4" />
            </>
        ),
        bed: (
            <>
                <path d="M3 18v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7" />
                <path d="M3 14.5h18M6.5 9V7.5A1.5 1.5 0 0 1 8 6h3a1.5 1.5 0 0 1 1.5 1.5V9" />
            </>
        ),
        info: (
            <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
            </>
        ),
    };
    return <svg {...props}>{paths[name]}</svg>;
}

export default function AdminDashboardPage() {
    const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const seqRef = useRef(0);

    const load = useCallback(async () => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        const [sumRes, hotelRes] = await Promise.allSettled([
            adminDashboardApi.summary(""),
            hotelApi.list(),
        ]);
        if (seq !== seqRef.current) return;

        const errors: string[] = [];
        if (sumRes.status === "fulfilled") {
            setSummary(sumRes.value);
        } else {
            errors.push(sumRes.reason instanceof Error ? sumRes.reason.message : "Không tải được số liệu tổng quan.");
        }
        if (hotelRes.status === "fulfilled") {
            setHotels(hotelRes.value);
        } else {
            errors.push(hotelRes.reason instanceof Error ? hotelRes.reason.message : "Không tải được danh sách khách sạn.");
        }
        if (errors.length > 0) setError(errors[0]);
        setLoading(false);
    }, []);

    useEffect(() => {
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    if (loading) {
        return (
            <div className="space-y-6" aria-hidden="true">
                <div className="h-8 w-48 skeleton rounded" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {[...Array(8)].map((_, i) => (
                        <div key={i} className="card-static p-6">
                            <div className="h-16 skeleton rounded" />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    const stats = [
        { label: "Booking hôm nay", value: String(summary?.totalBookingsToday ?? 0), icon: "calendar", tone: "bg-[#f3f6f0] text-[#315b49] border-[#e2eadc]" },
        { label: "Tổng booking", value: String(summary?.totalBookingsAll ?? 0), icon: "layers", tone: "bg-[#f3f6f0] text-[#315b49] border-[#e2eadc]" },
        { label: "Confirmed hôm nay", value: String(summary?.confirmedBookingsToday ?? 0), icon: "check", tone: "bg-[#eef5ee] text-[#2d6146] border-[#d6e7d8]" },
        { label: "Pending hôm nay", value: String(summary?.pendingBookingsToday ?? 0), icon: "clock", tone: "bg-[#faf5ea] text-[#8d6d3b] border-[#ede1c8]" },
        { label: "Doanh thu hôm nay", value: vndFormatter.format(summary?.revenueToday ?? 0), icon: "wallet", tone: "bg-[#f3f6f0] text-[#315b49] border-[#e2eadc]" },
        { label: "Doanh thu tháng", value: vndFormatter.format(summary?.revenueThisMonth ?? 0), icon: "trend", tone: "bg-[#eef5ee] text-[#2d6146] border-[#d6e7d8]" },
        { label: "Tổng khách sạn", value: String(summary?.totalHotels ?? 0), icon: "hotel", tone: "bg-[#f6f5f0] text-[#6d6247] border-[#e7e2d3]" },
        { label: "Tổng phòng", value: String(summary?.totalRooms ?? 0), icon: "bed", tone: "bg-[#f6f5f0] text-[#6d6247] border-[#e7e2d3]" },
    ];

    return (
        <div className="space-y-8">
            <div>
                <h1 className="text-2xl font-bold text-navy-900">Dashboard</h1>
                <p className="mt-1 text-sm text-gray-500">Tổng quan hệ thống — {formatFullTodayVi()}</p>
            </div>

            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span>{error}</span>
                    <button type="button" onClick={() => void load()} className="btn-secondary btn-sm">
                        Thử lại
                    </button>
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {stats.map((stat) => (
                    <div key={stat.label} className="card-static overflow-hidden p-5 transition-shadow hover:shadow-md">
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{stat.label}</p>
                                <p className="mt-2 truncate text-2xl font-bold text-navy-900" title={stat.value}>
                                    {stat.value}
                                </p>
                            </div>
                            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${stat.tone}`}>
                                <MinimalIcon name={stat.icon} className="h-5 w-5" />
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="card-static p-6">
                    <div className="mb-4 flex items-center justify-between">
                        <h2 className="text-lg font-semibold text-navy-900">Khách sạn</h2>
                        <Link href="/admin/hotels" className="text-sm font-medium text-brand-500 hover:text-brand-600">
                            Xem tất cả →
                        </Link>
                    </div>
                    {hotels.length === 0 ? (
                        <p className="text-sm text-gray-500">Chưa có khách sạn nào</p>
                    ) : (
                        <div className="space-y-3">
                            {hotels.slice(0, 5).map((hotel) => (
                                <div
                                    key={hotel.id}
                                    className="flex items-center gap-3 rounded-lg border border-gray-100 p-3 transition-colors hover:bg-gray-50"
                                >
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#e2eadc] bg-[#f4f7f1] text-[#315b49]">
                                        <MinimalIcon name="hotel" className="h-[18px] w-[18px]" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="truncate text-sm font-medium text-gray-900">{hotel.name}</p>
                                        <p className="truncate text-xs text-gray-500">{hotel.address}</p>
                                    </div>
                                    <span className={`badge ${hotel.active ? "badge-success" : "badge-danger"}`}>
                                        {hotel.active ? "Hoạt động" : "Tạm đóng"}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="card-static p-6">
                    <h2 className="mb-4 text-lg font-semibold text-navy-900">Hệ thống</h2>
                    <div className="space-y-4">
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
                            <span className="text-sm text-gray-600">Tổng người dùng</span>
                            <span className="text-lg font-bold text-navy-900">{summary?.totalUsers ?? 0}</span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
                            <span className="text-sm text-gray-600">Tổng phòng vật lý</span>
                            <span className="text-lg font-bold text-navy-900">{summary?.totalRooms ?? 0}</span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
                            <span className="text-sm text-gray-600">Tổng khách sạn</span>
                            <span className="text-lg font-bold text-navy-900">{summary?.totalHotels ?? 0}</span>
                        </div>
                        <div className="mt-4 rounded-lg border border-[#dfe7d8] bg-[#f5f8f2] p-4">
                            <p className="flex items-center gap-1.5 text-xs font-medium text-[#315b49]">
                                <MinimalIcon name="info" className="h-4 w-4" />
                                Hướng dẫn nhanh
                            </p>
                            <p className="mt-1 text-xs text-[#4a624f]">
                                Sử dụng menu bên trái để quản lý khách sạn, phòng, booking, nhân viên và báo cáo.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
