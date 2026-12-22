"use client";

import { useCallback, useEffect, useState } from "react";
import { hotelApi, reportApi } from "@/lib/api/endpoints";
import type { HotelResponse, OccupancyReportResponse, ReportGroupBy, RevenueReportResponse } from "@/lib/api/types";
import { getHotelToday, subtractHotelYears } from "@/lib/date";

type ReportKind = "occupancy" | "revenue";
type Report =
    | { kind: "occupancy"; data: OccupancyReportResponse }
    | { kind: "revenue"; data: RevenueReportResponse };

const groupLabels: Record<ReportGroupBy, string> = {
    MONTH: "Theo tháng",
    QUARTER: "Theo quý",
    YEAR: "Theo năm",
};
const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

function reportRows(report: Report) {
    if (report.kind === "revenue") {
        const { periods, totals } = report.data;
        return {
            headers: ["Kỳ", "Đã thu (VND)", "Đã hoàn (VND)", "Thu ròng (VND)"],
            rows: periods.map(({ periodLabel, amounts }) => [
                periodLabel,
                amounts.collected,
                amounts.refunded,
                amounts.net,
            ]),
            total: ["Tổng", totals.collected, totals.refunded, totals.net],
        };
    }
    return {
        headers: ["Kỳ", "Đêm phòng đã đặt", "Tổng đêm phòng", "Công suất (%)"],
        rows: report.data.periods.map((p) => [
            p.periodLabel,
            p.bookedRoomNights,
            p.totalRoomNights,
            p.occupancyRatePercent,
        ]),
    };
}

function downloadCsv(report: Report) {
    const { data } = report;
    const { headers, rows, total } = reportRows(report);
    const groupLabel = groupLabels[data.groupBy as ReportGroupBy] ?? String(data.groupBy ?? "");
    const records = [
        ["Khách sạn", data.hotelName ?? ""],
        ["Từ ngày", data.from ?? "", "Đến ngày", data.to ?? ""],
        ["Gộp kỳ", groupLabel],
        [],
        headers,
        ...rows,
        ...(total ? [total] : []),
    ];
    const csv = records
        .map((row) =>
            row
                .map((cell) => {
                    if (typeof cell === "number") return String(cell);
                    const text = String(cell ?? "");
                    const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
                    return '"' + safe.replaceAll('"', '""') + '"';
                })
                .join(",")
        )
        .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    const name = report.kind === "revenue" ? "doanh-thu" : "cong-suat";
    link.download = ["luxstay", name, data.hotelId, data.from, data.to].join("-") + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export default function AdminReportsPage() {
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loadingHotels, setLoadingHotels] = useState(true);
    const [hotelId, setHotelId] = useState(0);
    const [kind, setKind] = useState<ReportKind>("occupancy");
    const [groupBy, setGroupBy] = useState<ReportGroupBy>("MONTH");
    const [from, setFrom] = useState(() => subtractHotelYears(getHotelToday(), 1));
    const [to, setTo] = useState(() => getHotelToday());
    const [result, setResult] = useState<Report | null>(null);
    const [hotelError, setHotelError] = useState("");
    const [reportError, setReportError] = useState("");
    const [exportError, setExportError] = useState("");
    const [exportNotice, setExportNotice] = useState("");
    const [savingPdf, setSavingPdf] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    const loadHotels = useCallback(() => {
        let active = true;
        setLoadingHotels(true);
        setHotelError("");
        hotelApi
            .list()
            .then((data) => {
                if (!active) return;
                setHotels(data);
                setHotelId((prev) => prev || data.find((hotel) => hotel.active)?.id || data[0]?.id || 0);
            })
            .catch((err) => {
                if (active) {
                    setHotelError(err instanceof Error ? err.message : "Không tải được danh sách khách sạn.");
                }
            })
            .finally(() => {
                if (active) setLoadingHotels(false);
            });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => loadHotels(), [loadHotels]);

    const invalidRange = !from || !to || to < from;
    useEffect(() => {
        if (!hotelId || invalidRange) return;
        const controller = new AbortController();
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const params = { hotelId, groupBy, from, to };
        setResult(null);
        setReportError("");
        setExportError("");
        setExportNotice("");
        const request: Promise<Report> =
            kind === "revenue"
                ? reportApi.revenue(params, signal).then((data) => ({ kind, data }))
                : reportApi.occupancy(params, "", signal).then((data) => ({ kind, data }));
        request
            .then((data) => {
                if (!controller.signal.aborted) setResult(data);
            })
            .catch((err) => {
                if (!controller.signal.aborted) {
                    setReportError(
                        err?.name === "TimeoutError"
                            ? "Máy chủ phản hồi quá chậm."
                            : err instanceof Error
                                ? err.message
                                : "Không tải được báo cáo."
                    );
                }
            });
        return () => controller.abort();
    }, [hotelId, groupBy, from, to, kind, invalidRange, reloadTick]);

    const report =
        result?.kind === kind &&
        result.data.hotelId === hotelId &&
        result.data.groupBy === groupBy &&
        result.data.from === from &&
        result.data.to === to
            ? result
            : null;

    async function savePdf() {
        if (!report) return;
        setExportError("");
        setExportNotice("");
        if (!window.desktop) {
            window.print();
            return;
        }
        setSavingPdf(true);
        try {
            const res = await window.desktop.savePdf();
            if (!res.cancelled) {
                setExportNotice("Đã lưu báo cáo PDF.");
            }
        } catch {
            setExportError("Không lưu được PDF. Hãy thử lại hoặc chọn thư mục khác.");
        } finally {
            setSavingPdf(false);
        }
    }

    return (
        <div className="space-y-6">
            <h1 className="text-2xl font-bold text-navy-900">Báo cáo</h1>
            <div className="card-static p-4 print:hidden">
                <fieldset disabled={savingPdf} className="flex flex-wrap items-end gap-3">
                    <label className="space-y-1 text-sm">
                        Báo cáo
                        <select className="input block" value={kind} onChange={(e) => setKind(e.target.value as ReportKind)}>
                            <option value="occupancy">Công suất phòng</option>
                            <option value="revenue">Doanh thu</option>
                        </select>
                    </label>
                    <label className="space-y-1 text-sm">
                        Khách sạn
                        <select
                            className="input block"
                            value={hotelId}
                            onChange={(e) => setHotelId(Number(e.target.value))}
                        >
                            {hotels.length === 0 && <option value={0}>Chọn khách sạn</option>}
                            {hotels.map((h) => (
                                <option key={h.id} value={h.id}>
                                    {h.name}
                                    {h.active ? "" : " (Đã ngừng hoạt động)"}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1 text-sm">
                        Gộp kỳ
                        <select
                            className="input block"
                            value={groupBy}
                            onChange={(e) => setGroupBy(e.target.value as ReportGroupBy)}
                        >
                            {Object.entries(groupLabels).map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1 text-sm">
                        Từ ngày
                        <input
                            type="date"
                            className="input block"
                            value={from}
                            onChange={(e) => setFrom(e.target.value)}
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        Đến ngày
                        <input
                            type="date"
                            className="input block"
                            value={to}
                            min={from}
                            onChange={(e) => setTo(e.target.value)}
                        />
                    </label>
                    <button
                        type="button"
                        className="btn-secondary"
                        disabled={!report}
                        onClick={() => report && downloadCsv(report)}
                    >
                        Xuất CSV
                    </button>
                    <button
                        type="button"
                        className="btn-secondary"
                        disabled={!report}
                        onClick={() => void savePdf()}
                    >
                        {savingPdf ? "Đang lưu PDF…" : "Xuất PDF"}
                    </button>
                </fieldset>
            </div>

            {exportError && (
                <p className="text-sm text-red-700 print:hidden" role="alert">
                    {exportError}
                </p>
            )}
            {exportNotice && (
                <p className="text-sm text-emerald-700 print:hidden" role="status">
                    {exportNotice}
                </p>
            )}
            {hotelError ? (
                <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
                    <span>{hotelError}</span>
                    <button type="button" onClick={loadHotels} className="btn-secondary btn-sm">
                        Thử lại
                    </button>
                </div>
            ) : loadingHotels ? (
                <p role="status">Đang tải danh sách khách sạn…</p>
            ) : !hotelId ? (
                <p>{hotels.length === 0 ? "Chưa có khách sạn nào trong hệ thống." : "Chọn khách sạn để xem báo cáo."}</p>
            ) : invalidRange ? (
                <p role="alert">Chọn ngày kết thúc từ ngày bắt đầu trở đi.</p>
            ) : reportError ? (
                <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
                    <span>{reportError}</span>
                    <button type="button" onClick={() => setReloadTick((t) => t + 1)} className="btn-secondary btn-sm">
                        Thử lại
                    </button>
                </div>
            ) : !report ? (
                <p role="status">Đang tải báo cáo…</p>
            ) : (
                <ReportTable report={report} />
            )}
        </div>
    );
}

function ReportTable({ report }: { report: Report }) {
    const { data } = report;
    const { headers, rows, total } = reportRows(report);
    const groupLabel = groupLabels[data.groupBy as ReportGroupBy] ?? String(data.groupBy ?? "");

    return (
        <section className="card-static p-6 print:border-0 print:p-0 print:shadow-none">
            <h2 className="text-lg font-semibold text-navy-900">
                {report.kind === "revenue" ? "Doanh thu" : "Công suất phòng"} — {data.hotelName}
            </h2>
            <p className="mt-1 text-sm text-gray-600">
                {data.from} đến {data.to} · {groupLabel}
            </p>
            {report.kind === "revenue" && (
                <p className="mt-1 text-sm text-gray-600">
                    Ghi nhận theo ngày thu và ngày hoàn tiền, giờ Việt Nam.
                </p>
            )}
            <div className="mt-4 overflow-x-auto print:overflow-visible">
                <table className="w-full text-sm tabular-nums [&_td]:p-2 [&_th]:p-2 print:[&_tr]:break-inside-avoid">
                    <thead className="border-b border-slate-200">
                        <tr>
                            {headers.map((header, index) => (
                                <th key={header} scope="col" className={index ? "text-right" : "text-left"}>
                                    {header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={headers.length}>Không có dữ liệu trong khoảng ngày này.</td>
                            </tr>
                        )}
                        {rows.map(([label, ...values], index) => (
                            <ReportRow
                                key={`${label}-${index}`}
                                label={label}
                                values={values}
                                occupancyRate={
                                    report.kind === "occupancy"
                                        ? report.data.periods[index].occupancyRatePercent
                                        : undefined
                                }
                            />
                        ))}
                    </tbody>
                    {total && (
                        <tfoot className="border-t border-slate-300 font-semibold">
                            <ReportRow label={total[0]} values={total.slice(1)} />
                        </tfoot>
                    )}
                </table>
            </div>
        </section>
    );
}

function ReportRow({
    label,
    values,
    occupancyRate,
}: {
    label: string | number;
    values: (number | string)[];
    occupancyRate?: number;
}) {
    return (
        <tr>
            <th scope="row" className="text-left font-medium">
                {label}
            </th>
            {values.map((value, index) => (
                <td key={index} className="text-right">
                    {typeof value === "number" ? numberFormat.format(value) : value}
                    {occupancyRate !== undefined && index === values.length - 1 && (
                        <meter
                            className="ml-2 w-20 align-middle print:hidden"
                            aria-label="Công suất phòng"
                            min={0}
                            max={100}
                            value={occupancyRate}
                        />
                    )}
                </td>
            ))}
        </tr>
    );
}
