"use client";

import Link from "next/link";
import type { AiResult, SearchFilters } from "@/lib/ai/types";
import { addHotelDays, formatDateTimeVi, getHotelToday, getHotelWeekday } from "@/lib/date";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const money = (value: number) => vndFormatter.format(value);

function buildQuickChips(
    missing: string[] | undefined,
    hotels: { id: number; name: string; active: boolean }[]
) {
    if (!missing?.length) return [];
    const chips: { key: string; label: string; prompt: string }[] = [];
    if (missing.includes("location")) {
        const activeHotels = hotels.filter((h) => h.active).slice(0, 3);
        for (const h of activeHotels) {
            chips.push({ key: `hotel-${h.id}`, label: h.name, prompt: `Tại ${h.name}` });
        }
    }
    if (missing.includes("checkIn") || missing.includes("checkOut")) {
        const tonight = getHotelToday();
        const tomorrow = addHotelDays(tonight, 1);
        const weekday = getHotelWeekday(tonight);
        const nextFriOffset = ((5 - weekday + 7) % 7) || 7;
        const wkStart = addHotelDays(tonight, nextFriOffset);
        const wkEnd = addHotelDays(tonight, nextFriOffset + 2);
        const nextWkStart = addHotelDays(tonight, 7);
        const nextWkEnd = addHotelDays(tonight, 9);
        chips.push({
            key: "date-tonight",
            label: `Tối nay (${tonight} → ${tomorrow})`,
            prompt: `Nhận phòng ${tonight}, trả phòng ${tomorrow}`,
        });
        chips.push({
            key: "date-weekend",
            label: `Cuối tuần này (${wkStart} → ${wkEnd})`,
            prompt: `Nhận phòng ${wkStart}, trả phòng ${wkEnd}`,
        });
        chips.push({
            key: "date-next-week",
            label: `Tuần sau (${nextWkStart} → ${nextWkEnd})`,
            prompt: `Nhận phòng ${nextWkStart}, trả phòng ${nextWkEnd}`,
        });
    }
    if (missing.includes("guests")) {
        chips.push({ key: "guests-1", label: "1 khách", prompt: "1 khách" });
        chips.push({ key: "guests-2", label: "2 khách", prompt: "2 khách" });
        chips.push({ key: "guests-4", label: "4 khách", prompt: "4 khách" });
    }
    return chips;
}

function buildSearchHref(filters: SearchFilters) {
  const params = new URLSearchParams();
  if (filters.location) params.set("location", filters.location);
  if (filters.hotelId) params.set("hotelId", String(filters.hotelId));
  if (filters.checkIn) params.set("checkIn", filters.checkIn);
  if (filters.checkOut) params.set("checkOut", filters.checkOut);
  if (filters.guests) params.set("guests", String(filters.guests));
  if (filters.rooms) params.set("rooms", String(filters.rooms));
  if (filters.maxPricePerNight) params.set("maxPrice", String(filters.maxPricePerNight));
  else if (filters.maxTotalPrice) params.set("maxPrice", String(filters.maxTotalPrice));
  return `/search?${params.toString()}`;
}

export function AssistantResult({
    result,
    selected = [],
    onToggle,
    hotels = [],
    busy = false,
    onQuickReply,
    onApplyFilters,
}: {
    result: AiResult;
    selected?: number[];
    onToggle?: (id: number) => void;
    hotels?: { id: number; name: string; active: boolean }[];
    busy?: boolean;
    onQuickReply?: (prompt: string) => void;
    onApplyFilters?: (filters: SearchFilters, label: string) => void;
}) {
    const quickChips = onQuickReply ? buildQuickChips(result.missing, hotels) : [];
    const retrievedText = result.retrievedAt ? formatDateTimeVi(result.retrievedAt) : "—";

    return (
        <div className="ai-result">
            <p className="ai-answer" style={{ whiteSpace: "pre-line" }}>{result.answer}</p>
            {!!quickChips.length && (
                <div className="ai-chips" role="group" aria-label="Gợi ý bổ sung nhanh">
                    <span>Chọn nhanh:</span>
                    {quickChips.map((chip) => (
                        <button
                            type="button"
                            key={chip.key}
                            disabled={busy}
                            onClick={() => onQuickReply?.(chip.prompt)}
                        >
                            {chip.label}
                        </button>
                    ))}
                </div>
            )}
            {!!result.insights?.length && (
                <div className="ai-insights" role="region" aria-label="Phân tích và cảnh báo">
                    {result.insights.map((insight, index) => (
                        <div key={`${insight.title}-${index}`} className={"ai-insight ai-insight-" + insight.level}>
                            <strong>{insight.title}</strong>
                            <p>{insight.detail}</p>
                        </div>
                    ))}
                </div>
            )}
            {!!result.alternatives?.length && (
                <div className="ai-alternatives" role="region" aria-label="Phương án thay thế">
                    {result.alternatives.map((alt, index) => (
                        <div key={`${alt.label}-${index}`} className="ai-alt-card">
                            <div>
                                <span className="ai-alt-tag">
                                    {alt.type === "budget"
                                        ? "Gần ngân sách"
                                        : alt.type === "recommendation"
                                            ? "Gợi ý phù hợp"
                                            : "Đổi ngày trống"}
                                </span>
                                <strong>{alt.label}</strong>
                                <p>{alt.detail}</p>
                            </div>
                            <div className="ai-alt-actions">
                                {onApplyFilters && (
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => onApplyFilters(alt.suggestedFilters, alt.label)}
                                    >
                                        Kiểm tra phòng trống →
                                    </button>
                                )}
                                <Link className="ai-alt-book" href={buildSearchHref(alt.suggestedFilters)}>
                                    Mở trang Tìm phòng ↗
                                </Link>
                                {alt.bookingPath && /^\/book\?/.test(alt.bookingPath) && (
                                    <Link className="ai-alt-book" href={alt.bookingPath}>
                                        Đặt ngay →
                                    </Link>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {!!result.metrics?.length && (
                <div className="ai-metrics">
                    {result.metrics.map((metric, index) => (
                        <div key={`${metric.label}-${index}`}>
                            <span>{metric.label}</span>
                            <strong>{metric.value}</strong>
                        </div>
                    ))}
                </div>
            )}
            {!!result.table && (
                <div className="ai-table-wrap" role="region" tabIndex={0} aria-label="Bảng kết quả">
                    <table>
                        <thead>
                            <tr>
                                {result.table.columns.map((column, index) => (
                                    <th key={index} scope="col">
                                        {column}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {result.table.rows.map((row, index) => (
                                <tr key={index}>
                                    {row.map((cell, cellIndex) => (
                                        <td key={cellIndex}>{cell}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {result.table.rows.length === 0 && <p className="ai-empty">Không có bản ghi phù hợp.</p>}
                </div>
            )}
            {!!result.rooms?.length && (
                <div className="ai-room-grid">
                    {result.rooms.map((room) => (
                        <article className="ai-room" key={room.roomTypeId}>
                            {result.comparison?.recommendedRoomTypeId === room.roomTypeId && (
                                <span className="ai-recommended">Lựa chọn gợi ý</span>
                            )}
                            <p className="ai-room-hotel">{room.hotelName}</p>
                            <h3>{room.roomTypeName}</h3>
                            <strong className="ai-room-price">
                                {money(room.pricePerNight)}
                                <small> / phòng / đêm</small>
                            </strong>
                            <p>{room.reason}</p>
                            <p className="ai-room-total">
                                {room.requestedRooms} phòng · {room.nights} đêm{" "}
                                <b>{money(room.totalForRequestedRooms)}</b>
                            </p>
                            {onToggle && (
                                <label className="ai-choice">
                                    <input
                                        type="checkbox"
                                        checked={selected.includes(room.roomTypeId)}
                                        disabled={!selected.includes(room.roomTypeId) && selected.length >= 3}
                                        onChange={() => onToggle(room.roomTypeId)}
                                    />{" "}
                                    Chọn so sánh
                                </label>
                            )}
                            {room.bookingPath && /^\/book\?/.test(room.bookingPath) && (
                                <Link className="ai-book-link" href={room.bookingPath}>
                                    Chọn phòng <span aria-hidden="true">→</span>
                                </Link>
                            )}
                        </article>
                    ))}
                </div>
            )}
            {!!result.sources?.length && (
                <div className="ai-sources" role="group" aria-label="Nguồn tham khảo">
                    {result.sources.map((source, index) => (
                        <span key={index} title={source.title}>
                            {source.title}
                        </span>
                    ))}
                </div>
            )}
            {retrievedText !== "—" && <p className="ai-retrieved">Cập nhật lúc {retrievedText}</p>}
        </div>
    );
}
