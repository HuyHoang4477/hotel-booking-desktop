"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse } from "@/lib/api/types";
import { SkeletonCard } from "@/components/LoadingSpinner";
import { buildDestinationCounts, matchesLocationQuery } from "@/lib/search/locations";

export default function HotelsPage() {
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedDest, setSelectedDest] = useState<string>("");
    const [query, setQuery] = useState("");
    const seqRef = useRef(0);

    const load = useCallback(() => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        hotelApi
            .list()
            .then((data) => {
                if (seq === seqRef.current) {
                    setHotels(data.filter((hotel) => hotel.active));
                }
            })
            .catch((err) => {
                if (seq === seqRef.current) {
                    setError(err instanceof Error ? err.message : "Chưa tải được danh sách khách sạn.");
                }
            })
            .finally(() => {
                if (seq === seqRef.current) {
                    setLoading(false);
                }
            });
    }, []);

    useEffect(() => {
        load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    const destinations = useMemo(() => buildDestinationCounts(hotels), [hotels]);

    const visibleHotels = useMemo(() => {
        return hotels.filter((h) => {
            if (selectedDest && !matchesLocationQuery(h, selectedDest)) return false;
            if (query.trim() && !matchesLocationQuery(h, query)) return false;
            return true;
        });
    }, [hotels, selectedDest, query]);

    return (
        <div className="page-container py-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                <div>
                    <h1 className="section-heading">Khách sạn</h1>
                    <p className="section-subheading">Khám phá {hotels.length} khách sạn & resort trên khắp Việt Nam</p>
                </div>
                <div className="w-full md:w-72">
                    <label htmlFor="hotels-search" className="sr-only">
                        Tìm kiếm khách sạn theo tên hoặc địa điểm
                    </label>
                    <input
                        id="hotels-search"
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Tìm theo tên hoặc địa điểm (Hạ Long, Hội An...)"
                        className="input text-sm"
                    />
                </div>
            </div>

            {/* Destination filter chips */}
            {!loading && !error && destinations.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Lọc theo điểm đến">
                    <button
                        type="button"
                        aria-pressed={!selectedDest}
                        onClick={() => setSelectedDest("")}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                            !selectedDest
                                ? "border-[#315b49] bg-[#315b49] text-white"
                                : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49]"
                        }`}
                    >
                        Tất cả ({hotels.length})
                    </button>
                    {destinations.map((d) => {
                        const active = selectedDest === d.option.label;
                        return (
                            <button
                                key={d.option.key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelectedDest(active ? "" : d.option.label)}
                                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                                    active
                                        ? "border-[#315b49] bg-[#315b49] text-white"
                                        : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49]"
                                }`}
                            >
                                {d.option.label} ({d.count})
                            </button>
                        );
                    })}
                </div>
            )}

            {loading ? (
                <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <SkeletonCard key={i} />
                    ))}
                </div>
            ) : error ? (
                <div role="alert" className="mt-8 rounded-2xl border border-danger-500/20 bg-danger-50 p-10 text-center">
                    <p className="text-base font-medium text-danger-600">{error}</p>
                    <button type="button" onClick={load} className="btn-secondary mt-4">
                        Thử lại
                    </button>
                </div>
            ) : visibleHotels.length === 0 ? (
                <div className="mt-8 rounded-2xl border border-gray-200 bg-white py-14 text-center">
                    <p className="text-base font-medium text-navy-900">
                        {hotels.length === 0
                            ? "Chưa có khách sạn đang hoạt động"
                            : "Không tìm thấy khách sạn khớp điều kiện"}
                    </p>
                    {(selectedDest || query.trim()) && hotels.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedDest("");
                                setQuery("");
                            }}
                            className="mt-3 text-sm font-medium text-[#315b49] hover:underline"
                        >
                            Xem toàn bộ {hotels.length} khách sạn
                        </button>
                    )}
                </div>
            ) : (
                <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {visibleHotels.map((hotel) => {
                        const coverImg =
                            hotel.coverImageUrl ||
                            (hotel.images && hotel.images.length > 0 ? hotel.images[0].imageUrl : null);
                        const imageCount = hotel.images?.length || (coverImg ? 1 : 0);

                        return (
                            <Link
                                key={hotel.id}
                                href={`/hotels/${hotel.id}`}
                                className="card overflow-hidden group flex flex-col transition-all duration-300 hover:shadow-xl hover:-translate-y-1"
                            >
                                <div className="relative h-56 w-full overflow-hidden bg-navy-900">
                                    {coverImg ? (
                                        <>
                                            <Image
                                                unoptimized
                                                width={960}
                                                height={640}
                                                src={coverImg}
                                                alt={hotel.name}
                                                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                                                loading="lazy"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                                        </>
                                    ) : (
                                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-navy-800 to-navy-700">
                                            <svg
                                                className="h-12 w-12 text-brand-400 opacity-60"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                                aria-hidden="true"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={1.5}
                                                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                                                />
                                            </svg>
                                        </div>
                                    )}

                                    {(hotel.reviewCount ?? 0) > 0 && hotel.averageRating != null && (
                                        <div className="absolute top-3 left-3 flex items-center gap-1 rounded-full bg-amber-500/95 px-2.5 py-1 text-xs font-semibold text-white shadow-sm backdrop-blur-md">
                                            <span aria-hidden="true">★</span>
                                            <span>{hotel.averageRating.toFixed(1)}</span>
                                            <span className="opacity-90">({hotel.reviewCount})</span>
                                        </div>
                                    )}

                                    {imageCount > 0 && (
                                        <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                                            <span>{imageCount} ảnh</span>
                                        </div>
                                    )}

                                    <div className="absolute bottom-3 left-4 right-4">
                                        <h2 className="font-heading text-xl font-bold text-white group-hover:text-brand-300 transition-colors drop-shadow-md line-clamp-1">
                                            {hotel.name}
                                        </h2>
                                    </div>
                                </div>

                                <div className="flex flex-1 flex-col justify-between p-5">
                                    <div>
                                        <div className="flex items-start gap-2 text-sm text-gray-600">
                                            <svg
                                                className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-500"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                                aria-hidden="true"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={2}
                                                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                                                />
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={2}
                                                    d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                                                />
                                            </svg>
                                            <span className="line-clamp-2">{hotel.address}</span>
                                        </div>
                                        {hotel.phone && (
                                            <div className="mt-2 flex items-center gap-2 text-sm text-gray-500">
                                                <span>{hotel.phone}</span>
                                            </div>
                                        )}
                                    </div>
                                    <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
                                        <span className="text-xs text-gray-500 font-medium">Khám phá phòng & giá</span>
                                        <div className="flex items-center text-sm font-semibold text-brand-600 group-hover:text-brand-700">
                                            Chi tiết →
                                        </div>
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
