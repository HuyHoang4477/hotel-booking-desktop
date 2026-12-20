"use client";

import { useEffect, useState } from "react";
import { bookingApi, roomTypeApi } from "@/lib/api/endpoints";
import type { RoomTypeResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

const hotelDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

export default function StaffWalkInPage() {
    const { isAdmin, hotelId: assignedHotelId, hotels, setSelectedHotelId, ready } = useStaffHotel();
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState("");
    const [error, setError] = useState("");
    const [roomLoadError, setRoomLoadError] = useState("");

    const [form, setForm] = useState(() => ({
        roomTypeId: 0,
        checkIn: hotelDate.format(),
        checkOut: hotelDate.format(Date.now() + 86400000),
        guestCount: 1,
        guestEmail: "",
    }));

    useEffect(() => {
        if (!ready) return;
        if (!assignedHotelId) { setLoading(false); return; }
        let active = true;
        setLoading(true);
        setRoomLoadError("");
        roomTypeApi.list(assignedHotelId).then(data => {
            if (!active) return;
            setRoomTypes(data);
            setForm(f => ({ ...f, roomTypeId: data[0]?.id ?? 0 }));
        }).catch(err => {
            if (active) setRoomLoadError(err instanceof Error ? err.message : "Không tải được loại phòng.");
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [ready, assignedHotelId]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        setSuccess("");
        setError("");
        try {
            const result = await bookingApi.walkIn({ ...form, guestEmail: form.guestEmail.trim() }, "");
            setSuccess(`Đã đặt phòng tại quầy. Mã đặt phòng ${result.code}.`);
            setForm(f => ({ ...f, guestEmail: "" }));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không tạo được đơn đặt phòng.");
        } finally { setSubmitting(false); }
    };

    const formatVND = (v: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(v);

    if (!ready || (assignedHotelId && loading)) return <div className="h-64 skeleton rounded-lg" />;

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Đặt phòng tại quầy</h1>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={assignedHotelId} onChange={setSelectedHotelId} />
            </div>

            {!assignedHotelId ? <p role="status">Tài khoản lễ tân chưa được gán khách sạn.</p>
                : roomLoadError ? <p role="alert">{roomLoadError}</p>
                : roomTypes.length === 0 ? <p role="status">Khách sạn chưa có loại phòng đang hoạt động.</p>
                :
            <div className="card-static max-w-lg p-6">
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="label">Loại phòng *</label>
                        <select className="input" value={form.roomTypeId} onChange={(e) => setForm({...form, roomTypeId: Number(e.target.value)})} required>
                            {roomTypes.map(rt => (
                                <option key={rt.id} value={rt.id}>{rt.name} — {formatVND(rt.basePricePerNight)}/đêm</option>
                            ))}
                        </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="label">Check-in *</label>
                            <input type="date" className="input" value={form.checkIn} onChange={(e) => setForm({...form, checkIn: e.target.value})} required />
                        </div>
                        <div>
                            <label className="label">Check-out *</label>
                            <input type="date" className="input" value={form.checkOut} onChange={(e) => setForm({...form, checkOut: e.target.value})} required />
                        </div>
                    </div>

                    <label className="block">
                        <span className="label">Số khách *</span>
                        <input type="number" className="input" min={1} max={20} value={form.guestCount} onChange={(e) => setForm({...form, guestCount: Number(e.target.value)})} required />
                    </label>
                    <label className="block">
                        <span className="label">Email tài khoản khách *</span>
                        <input type="email" className="input" maxLength={254} value={form.guestEmail}
                            onChange={e => setForm({ ...form, guestEmail: e.target.value })} required />
                    </label>

                    {success && (
                        <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                            {success}
                        </div>
                    )}
                    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

                    <button type="submit" disabled={submitting} className="btn-primary w-full">
                        {submitting ? "Đang tạo đơn…" : "Tạo đơn đặt phòng"}
                    </button>
                </form>
            </div>}
        </div>
    );
}
