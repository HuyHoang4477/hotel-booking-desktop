"use client";
import Link from "next/link";
import type { AiResult, SearchFilters } from "@/lib/ai/types";

const money = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);

function addDaysIso(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  return ["year", "month", "day"].map(type => parts.find(item => item.type === type)?.value).join("-");
}

function buildQuickChips(missing: string[] | undefined, hotels: { id: number; name: string; active: boolean }[]) {
  if (!missing?.length) return [];
  const chips: { label: string; prompt: string }[] = [];
  if (missing.includes("location")) {
    const activeHotels = hotels.filter(h => h.active).slice(0, 3);
    for (const h of activeHotels) {
      chips.push({ label: h.name, prompt: `Tại ${h.name}` });
    }
  }
  if (missing.includes("checkIn") || missing.includes("checkOut")) {
    const tonight = addDaysIso(0);
    const tomorrow = addDaysIso(1);
    const nextFriOffset = ((5 - new Date().getDay() + 7) % 7) || 7;
    const wkStart = addDaysIso(nextFriOffset);
    const wkEnd = addDaysIso(nextFriOffset + 2);
    const nextWkStart = addDaysIso(7);
    const nextWkEnd = addDaysIso(9);
    chips.push({ label: `Tối nay (${tonight} → ${tomorrow})`, prompt: `Nhận phòng ${tonight}, trả phòng ${tomorrow}` });
    chips.push({ label: `Cuối tuần này (${wkStart} → ${wkEnd})`, prompt: `Nhận phòng ${wkStart}, trả phòng ${wkEnd}` });
    chips.push({ label: `Tuần sau (${nextWkStart} → ${nextWkEnd})`, prompt: `Nhận phòng ${nextWkStart}, trả phòng ${nextWkEnd}` });
  }
  if (missing.includes("guests")) {
    chips.push({ label: "1 khách", prompt: "1 khách" });
    chips.push({ label: "2 khách", prompt: "2 khách" });
    chips.push({ label: "4 khách", prompt: "4 khách" });
  }
  return chips;
}

export function AssistantResult({
  result, selected = [], onToggle, hotels = [], busy = false, onQuickReply, onApplyFilters,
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
  return <div className="ai-result">
    <p className="ai-answer">{result.answer}</p>
    {!!quickChips.length && <div className="ai-chips" aria-label="Gợi ý bổ sung nhanh">
      <span>Chọn nhanh:</span>
      {quickChips.map(chip => (
        <button type="button" key={chip.label} disabled={busy} onClick={() => onQuickReply?.(chip.prompt)}>
          {chip.label}
        </button>
      ))}
    </div>}
    {!!result.insights?.length && <div className="ai-insights" aria-label="Phân tích và cảnh báo">
      {result.insights.map((insight, index) => (
        <div key={index} className={"ai-insight ai-insight-" + insight.level}>
          <strong>{insight.title}</strong>
          <p>{insight.detail}</p>
        </div>
      ))}
    </div>}
    {!!result.alternatives?.length && <div className="ai-alternatives" aria-label="Phương án thay thế">
      {result.alternatives.map((alt, index) => (
        <div key={index} className="ai-alt-card">
          <div>
            <span className="ai-alt-tag">{alt.type === "budget" ? "Gần ngân sách" : "Đổi ngày trống"}</span>
            <strong>{alt.label}</strong>
            <p>{alt.detail}</p>
          </div>
          <div className="ai-alt-actions">
            {onApplyFilters && (
              <button type="button" disabled={busy} onClick={() => onApplyFilters(alt.suggestedFilters, alt.label)}>
                Thử phương án này →
              </button>
            )}
            {alt.bookingPath && /^\/book\?/.test(alt.bookingPath) && (
              <Link className="ai-alt-book" href={alt.bookingPath}>Đặt ngay →</Link>
            )}
          </div>
        </div>
      ))}
    </div>}
    {!!result.metrics?.length && <div className="ai-metrics">{result.metrics.map(metric =>
      <div key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong></div>)}</div>}
    {!!result.table && <div className="ai-table-wrap" tabIndex={0} aria-label="Bảng kết quả">
      <table><thead><tr>{result.table.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
        <tbody>{result.table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) =>
          <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table>
      {result.table.rows.length === 0 && <p className="ai-empty">Không có bản ghi phù hợp.</p>}
    </div>}
    {!!result.rooms?.length && <div className="ai-room-grid">{result.rooms.map(room => <article className="ai-room" key={room.roomTypeId}>
      {result.comparison?.recommendedRoomTypeId === room.roomTypeId && <span className="ai-recommended">Lựa chọn gợi ý</span>}
      <p className="ai-room-hotel">{room.hotelName}</p><h3>{room.roomTypeName}</h3>
      <strong className="ai-room-price">{money(room.pricePerNight)}<small> / phòng / đêm</small></strong>
      <p>{room.reason}</p><p className="ai-room-total">{room.requestedRooms} phòng · {room.nights} đêm <b>{money(room.totalForRequestedRooms)}</b></p>
      {onToggle && <label className="ai-choice"><input type="checkbox" checked={selected.includes(room.roomTypeId)}
        disabled={!selected.includes(room.roomTypeId) && selected.length >= 3}
        onChange={() => onToggle(room.roomTypeId)} /> Chọn so sánh</label>}
      {room.bookingPath && /^\/book\?/.test(room.bookingPath) && <Link className="ai-book-link" href={room.bookingPath}>Chọn phòng <span aria-hidden="true">→</span></Link>}
    </article>)}</div>}
    {!!result.sources?.length && <div className="ai-sources" aria-label="Nguồn tham khảo">{result.sources.map((source, index) =>
      <span key={index} title={source.title}>{source.title}</span>)}</div>}
    {result.retrievedAt && <p className="ai-retrieved">Cập nhật lúc {new Date(result.retrievedAt).toLocaleString("vi-VN", { timeZone: "Asia/Bangkok" })}</p>}
  </div>;
}
