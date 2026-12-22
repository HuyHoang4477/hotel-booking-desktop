"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { useAuth, type SessionUser } from "@/lib/auth/AuthContext";
import { sessionFetch } from "@/lib/auth/session-fetch";
import type { AiAction, AiResult, SearchFilters } from "@/lib/ai/types";
import { addHotelDays, getHotelToday, isValidIsoDate } from "@/lib/date";
import { AssistantResult } from "./AssistantResult";

type Mode = "chat" | "search" | "faq" | "staff" | "reports";
type Message = { role: "user" | "assistant"; text?: string; result?: AiResult };
type Hotel = { id: number; name: string; active: boolean };

const FILTER_KEYS = ["location", "hotelId", "checkIn", "checkOut", "guests", "rooms", "maxPricePerNight", "maxTotalPrice"];
const compactNumber = new Intl.NumberFormat("vi-VN");

function filterState(state?: Record<string, unknown>): SearchFilters {
    return Object.fromEntries(
        Object.entries(state || {}).filter(([key]) => FILTER_KEYS.includes(key))
    ) as SearchFilters;
}

function compactMoney(value: number) {
    return compactNumber.format(value) + "₫";
}

export function AssistantWorkspace() {
    return (
        <Suspense fallback={<div className="ai-workspace" role="status">Đang tải phiên làm việc…</div>}>
            <AssistantWorkspaceInner />
        </Suspense>
    );
}

function AssistantWorkspaceInner() {
    const { user, loading } = useAuth();
    const searchParams = useSearchParams();
    const rawHotelId = searchParams.get("hotelId");
    const initialHotelId = rawHotelId && /^\d+$/.test(rawHotelId) ? Number(rawHotelId) : null;
    const initialHotelName = searchParams.get("hotelName")?.trim() || "";
    if (loading) return <div className="ai-workspace" role="status">Đang tải phiên làm việc…</div>;
    // A new identity gets a fresh, in-memory conversation. Private reports never persist across accounts.
    return (
        <Workspace
            key={
                (user?.userId ?? "public") +
                ":" +
                (user?.role ?? "") +
                ":" +
                (user?.assignedHotelId ?? "") +
                ":" +
                (initialHotelId ?? "")
            }
            user={user}
            initialHotelId={initialHotelId}
            initialHotelName={initialHotelName}
        />
    );
}

function Workspace({
    user,
    initialHotelId,
    initialHotelName,
}: {
    user: SessionUser | null;
    initialHotelId: number | null;
    initialHotelName: string;
}) {
    const initialContext: Record<string, unknown> = initialHotelId
        ? { hotelId: initialHotelId, ...(initialHotelName ? { location: initialHotelName } : {}) }
        : {};
    const [mode, setMode] = useState<Mode>("chat");
    const [promptsOpen, setPromptsOpen] = useState(true);
    const [messages, setMessages] = useState<Message[]>([]);
    const [message, setMessage] = useState("");
    const [context, setContext] = useState<Record<string, unknown>>(initialContext);
    const [focusedHotel, setFocusedHotel] = useState<{ id: number; name: string } | null>(
        initialHotelId ? { id: initialHotelId, name: initialHotelName || `Khách sạn #${initialHotelId}` } : null
    );
    const [result, setResult] = useState<AiResult | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [status, setStatus] = useState<"checking" | "ready" | "structured" | "offline">("checking");
    const [hotels, setHotels] = useState<Hotel[]>([]);
    const [selected, setSelected] = useState<number[]>([]);
    const [preference, setPreference] = useState("price");
    const [searchState, setSearchState] = useState<SearchFilters>({});
    const [form, setForm] = useState({
        location: initialHotelName,
        checkIn: "",
        checkOut: "",
        guests: "2",
        rooms: "1",
        maxPricePerNight: "",
        maxTotalPrice: "",
    });
    const [staffHotel, setStaffHotel] = useState(user?.assignedHotelId ? String(user.assignedHotelId) : "");
    const [staffDate, setStaffDate] = useState(() => getHotelToday());
    const [reportForm, setReportForm] = useState({
        metric: "occupancy",
        hotelId: "",
        from: "",
        to: "",
        compareFrom: "",
        compareTo: "",
        groupBy: "MONTH",
        period: "this_month",
    });
    const [comparePeriods, setComparePeriods] = useState(false);
    const [toolbarHost, setToolbarHost] = useState<HTMLElement | null>(null);
    const activeRequest = useRef<AbortController | null>(null);
    const operationPending = useRef(false);
    const messagesEndRef = useRef<HTMLDivElement | null>(null);
    const initialHotelNameRef = useRef(initialHotelName);
    initialHotelNameRef.current = initialHotelName;

    const staffAccess = user?.role === "ROLE_STAFF" || user?.role === "ROLE_ADMIN";
    const adminAccess = user?.role === "ROLE_ADMIN";

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }, [messages, busy]);

    useEffect(() => {
        setToolbarHost(document.getElementById("assistant-toolbar-tabs"));
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        void fetch("/api/ai/status", { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) {
                    setStatus("offline");
                    return;
                }
                const data = await response.json().catch(() => null);
                setStatus(data?.aiConfigured ? "ready" : "structured");
            })
            .catch(() => {
                if (!controller.signal.aborted) setStatus("offline");
            });

        void sessionFetch("/api/backend/hotels", { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) return;
                const data: unknown = await response.json().catch(() => null);
                if (!Array.isArray(data)) return;
                const valid = data.filter(
                    (item): item is Hotel =>
                        Boolean(item) &&
                        typeof item === "object" &&
                        Number.isSafeInteger((item as Record<string, unknown>).id) &&
                        typeof (item as Record<string, unknown>).name === "string"
                );
                setHotels(valid);
                if (initialHotelId && !initialHotelNameRef.current) {
                    const found = valid.find((item) => item.id === initialHotelId);
                    if (found) {
                        setFocusedHotel({ id: found.id, name: found.name });
                        setContext((prev) => ({ ...prev, hotelId: found.id, location: found.name }));
                        setForm((prev) => (prev.location ? prev : { ...prev, location: found.name }));
                    }
                }
            })
            .catch(() => {});

        return () => {
            controller.abort();
            activeRequest.current?.abort();
        };
    }, [initialHotelId]);

    async function run(action: AiAction, body: unknown, chatLabel?: string, restoreDraftOnError?: string) {
        if (operationPending.current) return;
        operationPending.current = true;
        setBusy(true);
        setError("");
        if (chatLabel) {
            setMessages((previous) => [...previous, { role: "user", text: chatLabel }]);
        }
        const controller = new AbortController();
        activeRequest.current = controller;
        try {
            const response = await sessionFetch("/api/ai/" + action, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
                signal: controller.signal,
                cache: "no-store",
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok || !payload || typeof payload !== "object") {
                throw new Error(
                    typeof payload?.message === "string" && payload.message.trim()
                        ? payload.message
                        : "Chưa xử lý được yêu cầu. Vui lòng thử lại."
                );
            }
            const data = payload as AiResult;
            setResult(data);
            if (data.state) setContext(data.state);
            if (data.kind === "results" || data.kind === "comparison") {
                setSearchState(filterState(data.state));
                if (data.kind === "results") setSelected([]);
            }
            if (chatLabel) {
                setMessages((previous) => [...previous, { role: "assistant", result: data }]);
            }
        } catch (cause) {
            if (!controller.signal.aborted) {
                if (chatLabel) {
                    setMessages((previous) =>
                        previous.length > 0 && previous[previous.length - 1].role === "user"
                            ? previous.slice(0, -1)
                            : previous
                    );
                }
                if (restoreDraftOnError) {
                    setMessage(restoreDraftOnError);
                }
                setError(cause instanceof Error ? cause.message : "Chưa kết nối được trợ lý.");
            }
        } finally {
            if (!controller.signal.aborted) setBusy(false);
            operationPending.current = false;
        }
    }

    function sendChat(event: FormEvent) {
        event.preventDefault();
        const value = message.trim();
        if (!value || busy) return;
        setMessage("");
        void run("chat", { message: value, context }, value, value);
    }

    function sendQuickReply(prompt: string) {
        if (!prompt.trim() || busy) return;
        void run("chat", { message: prompt, context }, prompt);
    }

    function applySuggestedFilters(nextFilters: SearchFilters, label: string) {
        if (busy) return;
        const cleaned = Object.fromEntries(
            Object.entries(nextFilters).filter(([, value]) => value !== null && value !== undefined && value !== "")
        ) as SearchFilters;
        void run("search", { filters: cleaned }, mode === "chat" ? label : undefined);
    }

    function clearContextKey(keys: string[]) {
        setContext((prev) => {
            const next = { ...prev };
            for (const k of keys) delete next[k];
            return next;
        });
        if (keys.includes("hotelId") || keys.includes("location")) setFocusedHotel(null);
    }

    const activeFilterChips: { label: string; keys: string[] }[] = [];
    const ctxLocation =
        typeof context.location === "string" && context.location
            ? context.location
            : focusedHotel?.name || "";
    if (ctxLocation) activeFilterChips.push({ label: `Địa điểm: ${ctxLocation}`, keys: ["location", "hotelId"] });
    if (typeof context.checkIn === "string" || typeof context.checkOut === "string") {
        activeFilterChips.push({
            label: `Ngày: ${String(context.checkIn || "?")} → ${String(context.checkOut || "?")}`,
            keys: ["checkIn", "checkOut"],
        });
    }
    if (typeof context.guests === "number") {
        const roomsCount = typeof context.rooms === "number" ? context.rooms : 1;
        activeFilterChips.push({ label: `${context.guests} khách · ${roomsCount} phòng`, keys: ["guests", "rooms"] });
    }
    if (typeof context.maxPricePerNight === "number") {
        activeFilterChips.push({ label: `≤ ${compactMoney(context.maxPricePerNight)}/đêm`, keys: ["maxPricePerNight"] });
    }
    if (typeof context.maxTotalPrice === "number") {
        activeFilterChips.push({ label: `Tổng ≤ ${compactMoney(context.maxTotalPrice)}`, keys: ["maxTotalPrice"] });
    }

    const todayStr = getHotelToday();
    const minSearchCheckOut = isValidIsoDate(form.checkIn)
        ? addHotelDays(form.checkIn, 1)
        : addHotelDays(todayStr, 1);

    function submitSearch(event: FormEvent) {
        event.preventDefault();
        if (!isValidIsoDate(form.checkIn) || !isValidIsoDate(form.checkOut) || form.checkOut <= form.checkIn) {
            setError("Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.");
            return;
        }
        const filters: SearchFilters = {
            location: form.location.trim(),
            ...(focusedHotel && form.location.trim() === focusedHotel.name ? { hotelId: focusedHotel.id } : {}),
            checkIn: form.checkIn,
            checkOut: form.checkOut,
            guests: Number(form.guests),
            rooms: Number(form.rooms),
        };
        if (form.maxPricePerNight !== "") filters.maxPricePerNight = Number(form.maxPricePerNight);
        if (form.maxTotalPrice !== "") filters.maxTotalPrice = Number(form.maxTotalPrice);
        void run("search", { filters });
    }

    function toggle(id: number) {
        setSelected((previous) =>
            previous.includes(id)
                ? previous.filter((value) => value !== id)
                : previous.length < 3
                    ? [...previous, id]
                    : previous
        );
    }

    function compare() {
        if (selected.length < 2) return;
        void run(
            "compare",
            { filters: searchState, roomTypeIds: selected, preference },
            mode === "chat" ? "So sánh các phòng đã chọn" : undefined
        );
    }

    function submitReport(event: FormEvent) {
        event.preventDefault();
        if (reportForm.metric === "occupancy") {
            const parsedHotelId = Number(reportForm.hotelId);
            if (!Number.isSafeInteger(parsedHotelId) || parsedHotelId <= 0) {
                setError("Vui lòng chọn khách sạn để xem báo cáo công suất.");
                return;
            }
            const body = {
                metric: "occupancy",
                hotelId: parsedHotelId,
                from: reportForm.from,
                to: reportForm.to,
                groupBy: reportForm.groupBy,
                ...(comparePeriods ? { compareFrom: reportForm.compareFrom, compareTo: reportForm.compareTo } : {}),
            };
            void run("reports", body);
            return;
        }
        void run("reports", { metric: reportForm.metric, period: reportForm.period });
    }

    const modes: { id: Mode; label: string }[] = [
        { id: "chat", label: "Hội thoại" },
        { id: "search", label: "Tìm & so sánh phòng" },
        { id: "faq", label: "Hướng dẫn" },
        ...(staffAccess ? [{ id: "staff" as const, label: "Lễ tân" }] : []),
        ...(adminAccess ? [{ id: "reports" as const, label: "Báo cáo" }] : []),
    ];

    const chooseMode = (value: Mode) => {
        setMode(value);
        setResult(null);
        setError("");
    };

    const tabsNav = (
        <nav className="ai-tabs" aria-label="Chức năng trợ lý">
            {modes.map((item) => (
                <button
                    type="button"
                    key={item.id}
                    aria-pressed={mode === item.id}
                    disabled={busy}
                    onClick={() => chooseMode(item.id)}
                >
                    {item.label}
                </button>
            ))}
        </nav>
    );

    const comparisonTools = selected.length > 0 && (
        <div className="ai-compare-toolbar">
            <span>Đã chọn {selected.length}/3 loại phòng</span>
            <label>
                Ưu tiên{" "}
                <select value={preference} onChange={(event) => setPreference(event.target.value)}>
                    <option value="price">Tổng giá thấp</option>
                    <option value="capacity">Sức chứa lớn</option>
                </select>
            </label>
            <button type="button" className="ai-primary" disabled={selected.length < 2 || busy} onClick={compare}>
                So sánh phòng
            </button>
        </div>
    );

    const sidebarPrompts = focusedHotel
        ? [
              `Tìm phòng trống tại ${focusedHotel.name} cho 2 người cuối tuần này`,
              `Tìm phòng dưới 2 triệu/đêm tại ${focusedHotel.name}`,
              "So sánh các phòng vừa tìm theo giá",
              "Chính sách hủy đặt phòng thế nào?",
          ]
        : [
              "Tìm phòng cho 2 người cuối tuần này",
              "So sánh các phòng vừa tìm theo giá",
              "Thanh toán VNPay hoạt động thế nào?",
              ...(staffAccess ? ["Tóm tắt công việc lễ tân hôm nay"] : []),
              ...(adminAccess ? ["Doanh thu toàn hệ thống tháng này là bao nhiêu?"] : []),
          ];

    return (
        <section className={"ai-workspace" + (mode === "chat" ? " ai-workspace-chat" : "")}>
            {mode !== "chat" && (
                <header className="ai-heading">
                    <div>
                        <p className="ai-eyebrow">LUXHOTEL · TRỢ LÝ CỦA BẠN</p>
                        <h1>Trợ lý đặt phòng & vận hành</h1>
                    </div>
                    <span className={"ai-status ai-status-" + status}>
                        <i aria-hidden="true" />
                        {status === "ready"
                            ? "Sẵn sàng hỗ trợ"
                            : status === "structured"
                                ? "Công cụ tra cứu sẵn sàng"
                                : status === "checking"
                                    ? "Đang kiểm tra kết nối"
                                    : "Chưa kết nối trợ lý"}
                    </span>
                </header>
            )}
            {focusedHotel && (
                <div className="ai-hotel-focus">
                    <span>
                        <span aria-hidden="true">✦</span> Đang tư vấn riêng cho: <strong>{focusedHotel.name}</strong>
                    </span>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => clearContextKey(["hotelId", "location"])}
                    >
                        Tìm toàn hệ thống
                    </button>
                </div>
            )}
            {status === "structured" && (
                <p className="ai-banner">
                    Hội thoại AI chưa được bật. Bạn vẫn có thể tìm, so sánh phòng, đọc hướng dẫn và dùng các công cụ theo quyền tài khoản.
                </p>
            )}
            {status === "offline" && (
                <p className="ai-banner">Dịch vụ trợ lý chưa sẵn sàng. Hãy kiểm tra kết nối và thử lại.</p>
            )}
            {toolbarHost ? createPortal(tabsNav, toolbarHost) : tabsNav}
            {error && (
                <div className="ai-error" role="alert">
                    {error}
                    <button type="button" onClick={() => setError("")} aria-label="Đóng lỗi">
                        ×
                    </button>
                </div>
            )}
            {mode === "chat" && (
                <div className="ai-chat-layout">
                    <div className="ai-chat">
                        <div className="ai-chat-top">
                            <span>Cuộc trò chuyện</span>
                            <div className="ai-chat-top-actions">
                                <button
                                    type="button"
                                    className="ai-slide-toggle"
                                    aria-expanded={promptsOpen}
                                    onClick={() => setPromptsOpen((prev) => !prev)}
                                >
                                    {promptsOpen ? "Ẩn gợi ý" : "Một vài gợi ý"}
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        setMessages([]);
                                        setContext({});
                                        setFocusedHotel(null);
                                        setSelected([]);
                                        setSearchState({});
                                        setResult(null);
                                        setError("");
                                    }}
                                >
                                    Bắt đầu lại
                                </button>
                            </div>
                        </div>
                        {!!activeFilterChips.length && (
                            <div className="ai-context-bar" role="group" aria-label="Ngữ cảnh đang ghi nhớ">
                                <span className="ai-context-title">AI đang nhớ:</span>
                                {activeFilterChips.map((chip) => (
                                    <span key={chip.label} className="ai-context-pill">
                                        {chip.label}
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => clearContextKey(chip.keys)}
                                            aria-label={"Bỏ " + chip.label}
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                        {promptsOpen && (
                            <div className="ai-prompts-inline" role="group" aria-label="Một vài gợi ý">
                                <span className="ai-prompts-inline-title">GỢI Ý</span>
                                {sidebarPrompts.map((prompt) => (
                                    <button
                                        type="button"
                                        key={prompt}
                                        disabled={busy}
                                        onClick={() => void run("chat", { message: prompt, context }, prompt)}
                                    >
                                        {prompt}
                                        <span aria-hidden="true">↗</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="ai-messages" role="log" aria-label="Nội dung hội thoại">
                            {!messages.length && (
                                <div className="ai-welcome">
                                    <span className="ai-symbol" aria-hidden="true">
                                        ✦
                                    </span>
                                    <h2>
                                        {focusedHotel
                                            ? `Hỏi bất cứ điều gì về ${focusedHotel.name}`
                                            : "Bạn đang tìm điều gì?"}
                                    </h2>
                                    <p>
                                        {focusedHotel
                                            ? "Chọn nhanh ngày nhận/trả phòng hoặc đặt câu hỏi về hạng phòng, ngân sách và chính sách hủy."
                                            : "Cho tôi biết nơi bạn muốn đến, ngày ở và số khách. Hoặc bắt đầu từ một gợi ý phía trên."}
                                    </p>
                                </div>
                            )}
                            {messages.map((item, index) => (
                                <div className={"ai-message ai-message-" + item.role} key={index}>
                                    {item.result ? (
                                        <AssistantResult
                                            result={item.result}
                                            selected={selected}
                                            onToggle={toggle}
                                            hotels={hotels}
                                            busy={busy}
                                            onQuickReply={index === messages.length - 1 ? sendQuickReply : undefined}
                                            onApplyFilters={applySuggestedFilters}
                                        />
                                    ) : (
                                        <p>{item.text}</p>
                                    )}
                                </div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>
                        <div className="ai-composer-dock">
                            {comparisonTools}
                            <form className="ai-composer" onSubmit={sendChat}>
                                <label className="sr-only" htmlFor="ai-message">
                                    Tin nhắn cho trợ lý
                                </label>
                                <textarea
                                    id="ai-message"
                                    rows={2}
                                    value={message}
                                    maxLength={2000}
                                    disabled={busy}
                                    onChange={(event) => setMessage(event.target.value)}
                                    placeholder="Ví dụ: Tìm phòng Đà Nẵng cho 2 người, ngày 20–22/12/2026, dưới 1 triệu/đêm"
                                    onKeyDown={(event) => {
                                        if (
                                            event.key === "Enter" &&
                                            !event.shiftKey &&
                                            !event.nativeEvent.isComposing
                                        ) {
                                            event.preventDefault();
                                            event.currentTarget.form?.requestSubmit();
                                        }
                                    }}
                                />
                                <button type="submit" className="ai-primary" disabled={busy || !message.trim()}>
                                    {busy ? "Đang xử lý…" : "Gửi câu hỏi"}
                                    <span aria-hidden="true">↗</span>
                                </button>
                            </form>
                            <p className="ai-footnote">
                                Dữ liệu được kiểm tra từ hệ thống. Việc đặt, hủy và thanh toán cần xác nhận trong ứng dụng.
                            </p>
                        </div>
                    </div>
                </div>
            )}
            {mode === "search" && (
                <div className="ai-panel">
                    <h2>Một vài thông tin cho chuyến đi</h2>
                    <form onSubmit={submitSearch} className="ai-form-grid">
                        <label className="ai-wide">
                            Địa điểm hoặc tên khách sạn
                            <input
                                required
                                value={form.location}
                                maxLength={120}
                                placeholder="Đà Nẵng, Hà Nội…"
                                onChange={(event) => setForm({ ...form, location: event.target.value })}
                            />
                        </label>
                        <label>
                            Ngày nhận phòng
                            <input
                                required
                                type="date"
                                min={todayStr}
                                value={form.checkIn}
                                onChange={(event) => {
                                    const nextIn = event.target.value;
                                    const nextOut =
                                        isValidIsoDate(nextIn) && (!isValidIsoDate(form.checkOut) || nextIn >= form.checkOut)
                                            ? addHotelDays(nextIn, 1)
                                            : form.checkOut;
                                    setForm({ ...form, checkIn: nextIn, checkOut: nextOut });
                                }}
                            />
                        </label>
                        <label>
                            Ngày trả phòng
                            <input
                                required
                                type="date"
                                min={minSearchCheckOut}
                                value={form.checkOut}
                                onChange={(event) => setForm({ ...form, checkOut: event.target.value })}
                            />
                        </label>
                        <label>
                            Số khách mỗi phòng
                            <input
                                required
                                type="number"
                                min={1}
                                max={30}
                                value={form.guests}
                                onChange={(event) => setForm({ ...form, guests: event.target.value })}
                            />
                        </label>
                        <label>
                            Số phòng
                            <input
                                required
                                type="number"
                                min={1}
                                max={10}
                                value={form.rooms}
                                onChange={(event) => setForm({ ...form, rooms: event.target.value })}
                            />
                        </label>
                        <label>
                            Ngân sách/phòng/đêm (VND)
                            <input
                                type="number"
                                min={0}
                                step={1}
                                value={form.maxPricePerNight}
                                placeholder="Không giới hạn"
                                onChange={(event) => setForm({ ...form, maxPricePerNight: event.target.value })}
                            />
                        </label>
                        <label>
                            Ngân sách cả chuyến (VND)
                            <input
                                type="number"
                                min={0}
                                step={1}
                                value={form.maxTotalPrice}
                                placeholder="Không giới hạn"
                                onChange={(event) => setForm({ ...form, maxTotalPrice: event.target.value })}
                            />
                        </label>
                        <div className="ai-form-footer">
                            <p>Chọn 2–3 phòng trong kết quả để xem bảng so sánh.</p>
                            <button type="submit" className="ai-primary" disabled={busy}>
                                {busy ? "Đang tìm…" : "Tìm phòng phù hợp"}
                            </button>
                        </div>
                    </form>
                    {comparisonTools}
                </div>
            )}
            {mode === "faq" && (
                <div className="ai-panel">
                    <h2>Hướng dẫn khi bạn cần</h2>
                    <p className="ai-panel-copy">Câu trả lời dựa trên quy trình hiện có của LuxHotel.</p>
                    <div className="ai-faq-grid">
                        {[
                            { id: "booking", title: "Tìm và đặt phòng", text: "Chuẩn bị thông tin và chọn phòng" },
                            { id: "payment", title: "Thanh toán VNPay", text: "Theo dõi kết quả thanh toán" },
                            { id: "cancellation", title: "Hủy đặt phòng", text: "Trạng thái đơn và điều kiện xử lý" },
                            { id: "offline", title: "Kết nối ứng dụng", text: "Sử dụng khi máy chủ chưa sẵn sàng" },
                        ].map((topic) => (
                            <button
                                type="button"
                                disabled={busy}
                                key={topic.id}
                                onClick={() => void run("faq", { topic: topic.id })}
                            >
                                <strong>{topic.title}</strong>
                                <span>{topic.text}</span>
                                <b aria-hidden="true">↗</b>
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {mode === "staff" && staffAccess && (
                <div className="ai-panel">
                    <h2>Công việc tại khách sạn</h2>
                    <p className="ai-panel-copy">
                        Số liệu phản ánh trạng thái hiện tại của đơn; AI tự phân tích cảnh báo đơn chờ thanh toán và nhịp nhận/trả phòng.
                    </p>
                    <div className="ai-form-grid">
                        <label>
                            Khách sạn
                            <select
                                value={staffHotel}
                                disabled={user?.role === "ROLE_STAFF"}
                                onChange={(event) => setStaffHotel(event.target.value)}
                            >
                                <option value="">Chọn khách sạn</option>
                                {hotels.map((hotel) => (
                                    <option key={hotel.id} value={hotel.id}>
                                        {hotel.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Ngày công việc
                            <input
                                type="date"
                                value={staffDate}
                                onChange={(event) => setStaffDate(event.target.value)}
                            />
                        </label>
                    </div>
                    <div className="ai-actions">
                        {[
                            { id: "summary", label: "✦ Tóm tắt & cảnh báo" },
                            { id: "arrivals", label: "Chờ nhận phòng" },
                            { id: "departures", label: "Cần trả phòng" },
                            { id: "inhouse", label: "Đang lưu trú" },
                            { id: "pending", label: "Chờ thanh toán" },
                        ].map((task) => (
                            <button
                                type="button"
                                key={task.id}
                                disabled={busy || !staffDate || !staffHotel}
                                onClick={() =>
                                    void run("staff", {
                                        task: task.id,
                                        date: staffDate,
                                        hotelId: Number(staffHotel),
                                    })
                                }
                            >
                                {task.label}
                            </button>
                        ))}
                    </div>
                    {user?.role === "ROLE_STAFF" && !user.assignedHotelId && (
                        <p className="ai-banner">
                            Tài khoản chưa được phân công khách sạn. Vui lòng liên hệ quản trị viên.
                        </p>
                    )}
                </div>
            )}
            {mode === "reports" && adminAccess && (
                <div className="ai-panel">
                    <h2>Đọc số liệu, nhìn rõ thay đổi</h2>
                    <form className="ai-form-grid" onSubmit={submitReport}>
                        <label>
                            Loại báo cáo
                            <select
                                value={reportForm.metric}
                                onChange={(event) => setReportForm({ ...reportForm, metric: event.target.value })}
                            >
                                <option value="occupancy">Công suất phòng</option>
                                <option value="revenue">Doanh thu toàn hệ thống</option>
                                <option value="overview">Tổng quan toàn hệ thống</option>
                            </select>
                        </label>
                        {reportForm.metric === "occupancy" ? (
                            <>
                                <label>
                                    Khách sạn
                                    <select
                                        required
                                        value={reportForm.hotelId}
                                        onChange={(event) =>
                                            setReportForm({ ...reportForm, hotelId: event.target.value })
                                        }
                                    >
                                        <option value="">Chọn khách sạn</option>
                                        {hotels.map((hotel) => (
                                            <option value={hotel.id} key={hotel.id}>
                                                {hotel.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    Từ ngày
                                    <input
                                        required
                                        type="date"
                                        value={reportForm.from}
                                        onChange={(event) => setReportForm({ ...reportForm, from: event.target.value })}
                                    />
                                </label>
                                <label>
                                    Đến ngày (bao gồm)
                                    <input
                                        required
                                        type="date"
                                        value={reportForm.to}
                                        min={reportForm.from || undefined}
                                        onChange={(event) => setReportForm({ ...reportForm, to: event.target.value })}
                                    />
                                </label>
                                <label>
                                    Gộp theo
                                    <select
                                        value={reportForm.groupBy}
                                        onChange={(event) =>
                                            setReportForm({ ...reportForm, groupBy: event.target.value })
                                        }
                                    >
                                        <option value="MONTH">Tháng</option>
                                        <option value="QUARTER">Quý</option>
                                        <option value="YEAR">Năm</option>
                                    </select>
                                </label>
                                <label className="ai-choice">
                                    <input
                                        type="checkbox"
                                        checked={comparePeriods}
                                        onChange={(event) => setComparePeriods(event.target.checked)}
                                    />{" "}
                                    So sánh với kỳ khác
                                </label>
                                {comparePeriods && (
                                    <>
                                        <label>
                                            Kỳ so sánh từ
                                            <input
                                                required
                                                type="date"
                                                value={reportForm.compareFrom}
                                                onChange={(event) =>
                                                    setReportForm({ ...reportForm, compareFrom: event.target.value })
                                                }
                                            />
                                        </label>
                                        <label>
                                            Kỳ so sánh đến
                                            <input
                                                required
                                                type="date"
                                                value={reportForm.compareTo}
                                                min={reportForm.compareFrom || undefined}
                                                onChange={(event) =>
                                                    setReportForm({ ...reportForm, compareTo: event.target.value })
                                                }
                                            />
                                        </label>
                                    </>
                                )}
                            </>
                        ) : (
                            <label>
                                Kỳ hiện tại
                                <select
                                    value={reportForm.period}
                                    onChange={(event) => setReportForm({ ...reportForm, period: event.target.value })}
                                >
                                    <option value="this_month">Tháng hiện tại</option>
                                    <option value="today">Hôm nay</option>
                                </select>
                            </label>
                        )}
                        <div className="ai-form-footer">
                            <p>AI tự động gắn nhận xét & cảnh báo công suất dựa trên tổng đêm phòng thực tế.</p>
                            <button type="submit" className="ai-primary" disabled={busy}>
                                {busy ? "Đang đọc số liệu…" : "✦ Xem & phân tích báo cáo"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
            {busy && (
                <p className="ai-progress" role="status">
                    <span aria-hidden="true" />
                    Đang kiểm tra dữ liệu cho bạn…
                </p>
            )}
            {mode !== "chat" && result && (
                <div className="ai-panel ai-output" aria-live="polite">
                    <AssistantResult
                        result={result}
                        selected={selected}
                        onToggle={mode === "search" ? toggle : undefined}
                        hotels={hotels}
                        busy={busy}
                        onApplyFilters={applySuggestedFilters}
                    />
                </div>
            )}
        </section>
    );
}
