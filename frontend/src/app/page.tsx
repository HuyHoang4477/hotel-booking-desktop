"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SearchForm } from "@/components/SearchForm";
import { DesktopIcon as Icon } from "@/components/DesktopIcon";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthContext";

export default function HomePage() {
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const { user } = useAuth();
    const requestSeq = useRef(0);

    const load = useCallback(() => {
        const seq = ++requestSeq.current;
        setLoading(true);
        setError("");
        hotelApi
            .list()
            .then((data) => {
                if (seq === requestSeq.current) {
                    setHotels(data.filter((h) => h.active));
                }
            })
            .catch(() => {
                if (seq === requestSeq.current) {
                    setError("Chưa tải được danh sách khách sạn từ máy chủ.");
                }
            })
            .finally(() => {
                if (seq === requestSeq.current) {
                    setLoading(false);
                }
            });
    }, []);

    useEffect(() => {
        load();
        return () => {
            requestSeq.current += 1;
        };
    }, [load]);

    return (
        <div className="desktop-home">
            <div className="home-intro">
                <div>
                    <p className="eyebrow">ĐIỂM ĐẾN TIẾP THEO CỦA BẠN</p>
                    <h1>
                        Chào mừng đến với LuxHotel<span>.</span>
                    </h1>
                    <p>Chọn một nơi yêu thích, tận hưởng những ngày thật khác.</p>
                </div>
                <span className="home-edition">
                    STAY A LITTLE LONGER <span aria-hidden="true">↗</span>
                </span>
            </div>

            <section className="stay-hero">
                <div className="hero-art" aria-hidden="true">
                    <div className="art-sun" />
                    <div className="art-building">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                    </div>
                    <div className="art-water" />
                    <div className="art-arch" />
                </div>
                <div className="hero-copy">
                    <span className="hero-tag">
                        <i aria-hidden="true" /> KHÔNG GIAN CHO NHỮNG KỲ NGHỈ
                    </span>
                    <h2>
                        Mỗi chuyến đi,
                        <br />
                        một nơi <em>đáng nhớ.</em>
                    </h2>
                    <p>
                        Từ nhịp sống thành phố đến những ngày bình yên.
                        <br />
                        Tìm chốn dừng chân phù hợp với bạn.
                    </p>
                    <Link href="/hotels" className="hero-link">
                        Khám phá khách sạn <Icon name="arrow" size={18} />
                    </Link>
                </div>
                <div className="hero-caption">
                    CURATED STAYS <span>01 — ∞</span>
                </div>
            </section>

            <section className="home-search relative z-30">
                <div className="section-kicker">
                    <Icon name="search" size={18} />
                    <h2>Lên lịch cho kỳ nghỉ</h2>
                    <span>Phòng trống theo thời gian thực</span>
                </div>
                <SearchForm hotels={hotels} />
            </section>

            <div className="home-section-title relative z-10">
                <div>
                    <p className="eyebrow">CHỌN NƠI BẠN THUỘC VỀ</p>
                    <h2>Khách sạn nổi bật ({hotels.length})</h2>
                </div>
                <Link href="/hotels">
                    Xem tất cả <Icon name="arrow" size={17} />
                </Link>
            </div>

            {error ? (
                <div className="home-empty" role="alert">
                    <p>{error}</p>
                    <button type="button" onClick={load}>
                        Tải lại danh sách
                    </button>
                </div>
            ) : loading ? (
                <div className="home-hotels relative z-10" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="skeleton h-64 rounded-xl" />
                    ))}
                </div>
            ) : hotels.length === 0 ? (
                <div className="home-empty">Máy chủ chưa có khách sạn đang hoạt động.</div>
            ) : (
                <div className="home-hotels relative z-10">
                    {hotels.slice(0, 6).map((hotel, index) => (
                        <Link href={"/hotels/" + hotel.id} className="home-hotel" key={hotel.id}>
                            <div className={"hotel-visual hotel-tone-" + (index % 3)}>
                                {hotel.coverImageUrl ? (
                                    <Image
                                        unoptimized
                                        width={960}
                                        height={640}
                                        src={hotel.coverImageUrl}
                                        alt={hotel.name}
                                    />
                                ) : (
                                    <Icon name="hotel" size={52} />
                                )}
                                <span>KHÁM PHÁ KHÁCH SẠN</span>
                            </div>
                            <div className="hotel-card-copy">
                                <div>
                                    <h3>{hotel.name}</h3>
                                    <p>{hotel.address}</p>
                                </div>
                                <span className="hotel-card-arrow" aria-hidden="true">
                                    <Icon name="arrow" size={18} />
                                </span>
                            </div>
                        </Link>
                    ))}
                </div>
            )}

            <div className="home-bottom-note">
                <span className="home-note-symbol" aria-hidden="true">
                    ✦
                </span>
                <div>
                    <strong>Mọi hành trình, trong một không gian.</strong>
                    <p>
                        {user?.role === "ROLE_ADMIN"
                            ? "Mở không gian quản trị từ thanh bên để theo dõi và vận hành hệ thống."
                            : user?.role === "ROLE_STAFF"
                                ? "Truy cập không gian lễ tân để quản lý lịch đặt và đón tiếp khách."
                                : "Đăng nhập để quản lý đặt phòng và tiếp tục hành trình của bạn."}
                    </p>
                </div>
                <Link
                    href={
                        user?.role === "ROLE_ADMIN"
                            ? "/admin"
                            : user?.role === "ROLE_STAFF"
                                ? "/staff"
                                : user
                                    ? "/desktop/bookings"
                                    : "/login"
                    }
                >
                    Tiếp tục <Icon name="arrow" size={18} />
                </Link>
            </div>
        </div>
    );
}
