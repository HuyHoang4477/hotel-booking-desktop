"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { availabilityApi, hotelApi, roomTypeApi } from "@/lib/api/endpoints";
import type { HotelResponse, RoomTypeResponse } from "@/lib/api/types";
import { addHotelDays, getHotelToday } from "@/lib/date";
import { PageLoading } from "@/components/LoadingSpinner";
import { HotelReviewsSection } from "@/components/HotelReviewsSection";

const priceFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

function formatPrice(price: number) {
    return priceFormatter.format(price);
}

function defaultBookingHref(roomTypeId: number, guestCount: number) {
    const today = getHotelToday();
    const tomorrow = addHotelDays(today, 1);
    const dayAfter = addHotelDays(today, 2);
    const params = new URLSearchParams({
        roomTypeId: String(roomTypeId),
        checkIn: tomorrow,
        checkOut: dayAfter,
        guestCount: String(guestCount),
    });
    return `/book?${params.toString()}`;
}

export default function HotelDetailPage() {
    const { id } = useParams<{ id: string }>();
    const numericId = /^\d+$/.test(id || "") ? Number(id) : 0;
    const [hotel, setHotel] = useState<HotelResponse | null>(null);
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [amenities, setAmenities] = useState<{ id: number; name: string }[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
    const [previewRoom, setPreviewRoom] = useState<RoomTypeResponse | null>(null);
    const seqRef = useRef(0);

    const load = useCallback(() => {
        if (!Number.isSafeInteger(numericId) || numericId <= 0) {
            setHotel(null);
            setRoomTypes([]);
            setError("");
            setLoading(false);
            return;
        }
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        Promise.all([
            hotelApi.get(numericId),
            roomTypeApi.list(numericId),
            availabilityApi.amenities().catch(() => [] as { id: number; name: string }[]),
        ])
            .then(([h, rt, am]) => {
                if (seq !== seqRef.current) return;
                setHotel(h);
                setRoomTypes(rt);
                setAmenities(am);
            })
            .catch((err) => {
                if (seq !== seqRef.current) return;
                setError(err instanceof Error ? err.message : "Chưa tải được thông tin khách sạn.");
            })
            .finally(() => {
                if (seq === seqRef.current) setLoading(false);
            });
    }, [numericId]);

    useEffect(() => {
        load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    const images = useMemo(() => {
        if (!hotel) return [];
        if (hotel.images && hotel.images.length > 0) return hotel.images;
        if (hotel.coverImageUrl) {
            return [{ id: 0, imageUrl: hotel.coverImageUrl, caption: hotel.name, primary: true, displayOrder: 0 }];
        }
        return [];
    }, [hotel]);

    const amenityMap = useMemo(() => new Map(amenities.map((a) => [a.id, a.name])), [amenities]);

    // Keyboard navigation & Escape close for modals / lightbox
    useEffect(() => {
        if (previewRoom === null && lightboxIndex === null) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setPreviewRoom(null);
                setLightboxIndex(null);
            } else if (lightboxIndex !== null && images.length > 1) {
                if (e.key === "ArrowLeft") {
                    setLightboxIndex((prev) => (prev !== null ? (prev - 1 + images.length) % images.length : 0));
                } else if (e.key === "ArrowRight") {
                    setLightboxIndex((prev) => (prev !== null ? (prev + 1) % images.length : 0));
                }
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [previewRoom, lightboxIndex, images.length]);

    if (loading) return <PageLoading />;
    if (error) {
        return (
            <div className="page-container py-12 text-center space-y-4">
                <p role="alert" className="text-danger-600">{error}</p>
                <div className="flex justify-center gap-3">
                    <button type="button" onClick={load} className="btn-primary">
                        Thử lại
                    </button>
                    <Link href="/hotels" className="btn-secondary">
                        Quay lại danh sách khách sạn
                    </Link>
                </div>
            </div>
        );
    }
    if (!hotel?.active) {
        return (
            <div className="page-container py-12 text-center space-y-4 text-gray-500">
                <p>Không tìm thấy khách sạn</p>
                <Link href="/hotels" className="btn-secondary inline-flex">
                    Quay lại danh sách khách sạn
                </Link>
            </div>
        );
    }

    const mainImage = images[0];
    const subImages = images.slice(1, 5);
    const activeLightboxImage = lightboxIndex !== null ? images[lightboxIndex] ?? null : null;
    const previewAmenityNames = (previewRoom?.amenityIds ?? [])
        .map((amId) => amenityMap.get(amId))
        .filter((name): name is string => Boolean(name));

    return (
        <div className="page-container py-8">
            {/* Breadcrumb */}
            <nav className="mb-6 text-sm text-gray-500" aria-label="Điều hướng">
                <Link href="/hotels" className="hover:text-brand-500 transition-colors">
                    Khách sạn
                </Link>
                <span className="mx-2">/</span>
                <span className="text-navy-800 font-medium">{hotel.name}</span>
            </nav>

            {/* Hotel Title & Info Header */}
            <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-end">
                <div>
                    <h1 className="font-heading text-3xl font-bold text-navy-900 md:text-4xl">{hotel.name}</h1>
                    <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-gray-600">
                        <span className="flex items-center gap-1.5 font-medium text-navy-800">
                            <svg className="h-4 w-4 text-brand-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            {hotel.address}
                        </span>
                        {hotel.phone && (
                            <span className="flex items-center gap-1.5 text-gray-500">
                                <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                </svg>
                                {hotel.phone}
                            </span>
                        )}
                        {(hotel.reviewCount ?? 0) > 0 && hotel.averageRating != null && (
                            <a
                                href="#reviews"
                                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
                            >
                                <span aria-hidden="true">★</span>
                                <span>{hotel.averageRating.toFixed(1)}</span>
                                <span className="font-normal text-amber-700">({hotel.reviewCount} đánh giá)</span>
                            </a>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                    <Link
                        href={`/desktop/assistant?hotelId=${hotel.id}&hotelName=${encodeURIComponent(hotel.name)}`}
                        className="btn border border-[#315b49] bg-[#315b49] text-white hover:bg-[#244936] flex items-center gap-2"
                    >
                        <span aria-hidden="true">✦</span>
                        Hỏi AI về khách sạn này
                    </Link>
                    {images.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setLightboxIndex(0)}
                            className="btn border border-navy-200 bg-white text-navy-800 hover:bg-gray-50 flex items-center gap-2"
                        >
                            <svg className="h-4 w-4 text-navy-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            Xem tất cả {images.length} ảnh
                        </button>
                    )}
                </div>
            </div>

            {/* ─── Gallery Grid ─────────────────────────── */}
            {images.length > 0 ? (
                <div className="relative mb-12 overflow-hidden rounded-3xl">
                    <div className="grid h-[320px] grid-cols-1 gap-2 sm:h-[420px] md:h-[480px] md:grid-cols-4 md:grid-rows-2">
                        <button
                            type="button"
                            onClick={() => setLightboxIndex(0)}
                            aria-label={`Xem ảnh ${mainImage.caption || hotel.name}`}
                            className={`group relative cursor-pointer overflow-hidden bg-navy-950 text-left ${
                                subImages.length > 0 ? "md:col-span-2 md:row-span-2" : "md:col-span-4 md:row-span-2"
                            }`}
                        >
                            <Image
                                unoptimized
                                width={960}
                                height={640}
                                src={mainImage.imageUrl}
                                alt={mainImage.caption || hotel.name}
                                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-black/10 transition-colors group-hover:bg-black/0" />
                            {mainImage.caption && (
                                <div className="absolute bottom-3 left-4 rounded-lg bg-black/60 px-3 py-1 text-xs text-white backdrop-blur-sm">
                                    {mainImage.caption}
                                </div>
                            )}
                        </button>

                        {subImages.map((img, idx) => (
                            <button
                                type="button"
                                key={img.id || idx}
                                onClick={() => setLightboxIndex(idx + 1)}
                                aria-label={`Xem ảnh ${img.caption || `${hotel.name} ${idx + 2}`}`}
                                className="group relative hidden cursor-pointer overflow-hidden bg-navy-950 text-left md:block"
                            >
                                <Image
                                    unoptimized
                                    width={960}
                                    height={640}
                                    src={img.imageUrl}
                                    alt={img.caption || `${hotel.name} ${idx + 2}`}
                                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                />
                                <div className="absolute inset-0 bg-black/10 transition-colors group-hover:bg-black/0" />
                                {img.caption && (
                                    <div className="absolute bottom-2 left-3 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white backdrop-blur-sm line-clamp-1">
                                        {img.caption}
                                    </div>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="mb-12 flex h-64 w-full items-center justify-center rounded-3xl bg-gradient-to-br from-navy-800 to-navy-700">
                    <p className="text-navy-300">Chưa có hình ảnh</p>
                </div>
            )}

            {/* ─── Room Types ─────────────────────────────────────────── */}
            <div className="mb-6 flex items-center justify-between">
                <div>
                    <h2 className="section-heading text-2xl">Các loại phòng</h2>
                    <p className="mt-1 text-gray-500">Lựa chọn không gian nghỉ dưỡng lý tưởng dành riêng cho bạn</p>
                </div>
            </div>

            {roomTypes.length === 0 ? (
                <div className="rounded-2xl border border-gray-100 bg-white py-12 text-center text-gray-500">
                    Chưa có loại phòng nào khả dụng.
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
                    {roomTypes.map((rt) => (
                        <div key={rt.id} className="card overflow-hidden flex flex-col group transition-all duration-300 hover:shadow-xl">
                            <button
                                type="button"
                                onClick={() => setPreviewRoom(rt)}
                                className="relative h-52 w-full overflow-hidden bg-navy-900 text-left focus:outline-none"
                                aria-label={`Xem chi tiết phòng ${rt.name}`}
                            >
                                {rt.imageUrl ? (
                                    <Image
                                        unoptimized
                                        width={1024}
                                        height={768}
                                        src={rt.imageUrl}
                                        alt={rt.name}
                                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                        loading="lazy"
                                    />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-navy-800 to-navy-700 text-brand-300">
                                        <svg className="h-10 w-10 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                                        </svg>
                                    </div>
                                )}
                                <div className="absolute top-3 right-3 rounded-full bg-black/65 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
                                    {rt.standardOccupancy}–{rt.maxOccupancy} khách
                                </div>
                                <div className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-[#1f4b38] opacity-0 shadow-sm backdrop-blur-sm transition-opacity group-hover:opacity-100">
                                    Xem chi tiết phòng
                                </div>
                            </button>

                            <div className="flex flex-1 flex-col justify-between p-6">
                                <div>
                                    <button
                                        type="button"
                                        onClick={() => setPreviewRoom(rt)}
                                        className="text-left font-heading text-xl font-bold text-navy-900 hover:text-brand-600 transition-colors"
                                    >
                                        {rt.name}
                                    </button>
                                    {rt.description && (
                                        <p className="mt-2 text-sm text-gray-500 line-clamp-2 leading-relaxed">
                                            {rt.description}
                                        </p>
                                    )}
                                </div>

                                <div className="mt-6 border-t border-gray-100 pt-4">
                                    <div className="flex items-baseline justify-between mb-4">
                                        <div>
                                            <span className="text-xs text-gray-500">Giá mỗi đêm từ</span>
                                            <p className="font-heading text-2xl font-bold text-brand-600">
                                                {formatPrice(rt.basePricePerNight)}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setPreviewRoom(rt)}
                                            className="text-xs font-semibold text-[#1f4b38] hover:underline"
                                        >
                                            Chi tiết →
                                        </button>
                                    </div>

                                    <Link
                                        href={defaultBookingHref(rt.id, rt.standardOccupancy)}
                                        className="btn-primary w-full text-center"
                                    >
                                        Chọn phòng này
                                    </Link>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* ─── Reviews Section ────────────────────────────────────── */}
            <HotelReviewsSection hotelId={hotel.id} hotelName={hotel.name} />

            {/* ─── Room Detail Preview Modal ─────────────────────────── */}
            {previewRoom && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
                    onClick={() => setPreviewRoom(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-label={previewRoom.name}
                >
                    <div
                        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick={() => setPreviewRoom(null)}
                            aria-label="Đóng chi tiết phòng"
                            className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                        >
                            ×
                        </button>

                        {previewRoom.imageUrl && (
                            <div className="relative h-72 w-full bg-navy-900 sm:h-80">
                                <Image
                                    unoptimized
                                    width={1024}
                                    height={768}
                                    src={previewRoom.imageUrl}
                                    alt={previewRoom.name}
                                    className="h-full w-full object-cover"
                                />
                            </div>
                        )}

                        <div className="p-6 space-y-5">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-[#8c6f3e]">{hotel.name}</p>
                                <h2 className="mt-1 font-heading text-2xl font-bold text-navy-900">{previewRoom.name}</h2>
                                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                                    {previewRoom.description || "Phòng nghỉ tiêu chuẩn tại khách sạn, sẵn sàng cho kỳ nghỉ của bạn."}
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#e3eadc] bg-[#f7faf5] p-4 text-xs">
                                <div>
                                    <span className="text-gray-500">Sức chứa tiêu chuẩn / tối đa</span>
                                    <p className="mt-1 font-semibold text-[#1f4b38]">
                                        {previewRoom.standardOccupancy} – {previewRoom.maxOccupancy} khách / phòng
                                    </p>
                                </div>
                                <div>
                                    <span className="text-gray-500">Chính sách đặt & hủy</span>
                                    <p className="mt-1 font-semibold text-[#1f4b38]">
                                        Hiển thị chính xác khi xác nhận đặt / hủy
                                    </p>
                                </div>
                            </div>

                            {previewAmenityNames.length > 0 && (
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                                        Tiện nghi của hạng phòng
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {previewAmenityNames.map((tag) => (
                                            <span
                                                key={tag}
                                                className="rounded-full border border-[#d6e2cd] bg-[#f5f9f0] px-3 py-1 text-xs font-medium text-[#2c4d3e]"
                                            >
                                                {tag}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-100 pt-4">
                                <div>
                                    <span className="text-xs text-gray-500">Giá mỗi đêm từ</span>
                                    <p className="font-heading text-2xl font-bold text-brand-600">
                                        {formatPrice(previewRoom.basePricePerNight)}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button type="button" onClick={() => setPreviewRoom(null)} className="btn-secondary">
                                        Đóng
                                    </button>
                                    <Link
                                        href={defaultBookingHref(previewRoom.id, previewRoom.standardOccupancy)}
                                        className="btn-primary"
                                    >
                                        Chọn phòng này →
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── Lightbox Modal ─────────────────────────────────────── */}
            {activeLightboxImage && lightboxIndex !== null && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Thư viện ảnh ${hotel.name}`}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md animate-fade-in"
                    onClick={() => setLightboxIndex(null)}
                >
                    <button
                        type="button"
                        onClick={() => setLightboxIndex(null)}
                        className="absolute top-6 right-6 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
                        aria-label="Đóng"
                    >
                        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>

                    {images.length > 1 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setLightboxIndex((prev) => (prev !== null ? (prev - 1 + images.length) % images.length : 0));
                            }}
                            className="absolute left-4 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
                            aria-label="Ảnh trước"
                        >
                            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                            </svg>
                        </button>
                    )}

                    <div
                        className="relative max-h-[85vh] max-w-5xl overflow-hidden rounded-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <Image
                            unoptimized
                            width={1440}
                            height={960}
                            src={activeLightboxImage.imageUrl}
                            alt={activeLightboxImage.caption || hotel.name}
                            className="max-h-[75vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
                        />
                        <div className="mt-3 flex items-center justify-between text-white">
                            <p className="text-sm font-medium">{activeLightboxImage.caption || hotel.name}</p>
                            <span className="text-xs text-gray-300">
                                {lightboxIndex + 1} / {images.length}
                            </span>
                        </div>
                    </div>

                    {images.length > 1 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setLightboxIndex((prev) => (prev !== null ? (prev + 1) % images.length : 0));
                            }}
                            className="absolute right-4 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
                            aria-label="Ảnh tiếp theo"
                        >
                            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                            </svg>
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
