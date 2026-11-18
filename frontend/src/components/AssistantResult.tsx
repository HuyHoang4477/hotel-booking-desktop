"use client";
import Link from "next/link";
import type { AiResult } from "@/lib/ai/types";

const money = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
export function AssistantResult({ result, selected = [], onToggle }: {
  result: AiResult; selected?: number[]; onToggle?: (id: number) => void;
}) {
  return <div className="ai-result">
    <p className="ai-answer">{result.answer}</p>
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
    {!!result.sources?.length && <div className="ai-sources"><span>Nguồn:</span>{result.sources.map((source, index) =>
      <span key={index} title={source.title}>{source.title}</span>)}</div>}
    {result.retrievedAt && <p className="ai-retrieved">Cập nhật lúc {new Date(result.retrievedAt).toLocaleString("vi-VN", { timeZone: "Asia/Bangkok" })}</p>}
  </div>;
}
