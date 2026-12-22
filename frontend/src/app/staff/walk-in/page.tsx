"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { bookingApi, roomTypeApi } from "@/lib/api/endpoints";
import type { RoomTypeResponse } from "@/lib/api/types";
import { addHotelDays, getHotelToday, isValidIsoDate } from "@/lib/date";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export default function StaffWalkInPage() {
    const { isAdmin, hotelId: assignedHotelId, hotels, hotelError, setSelectedHotelId, ready } = useStaffHotel();
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState("");
    const [error, setError] = useState("");
    const [roomLoadError, setRoomLoadError] = useState("");
    const mountedRef = useRef(true);

    const today = getHotelToday();
    const [form, setForm] = useState(() => {
        const initToday = getHotelToday();
        return {
            roomTypeId: 0,
            checkIn: initToday,
            checkOut: addHotelDays(initToday, 1),
            guestCount: 1,
            guestEmail: "",
        };
    });

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (!ready) return;
        setSuccess("");
        setError("");
        setRoomLoadError("");
        setRoomTypes([]);
        if (!assignedHotelId) {
            setForm((f) => ({ ...f, roomTypeId: 0 }));
            setLoading(false);
            return;
        }
        let active = true;
        setLoading(true);
        roomTypeApi
            .list(assignedHotelId)
            .then((data) => {
                if (!active) return;
                setRoomTypes(data);
                setForm((f) => ({
                    ...f,
                    roomTypeId: data[0]?.id ?? 0,
                    guestCount: Math.max(1, Math.min(data[0]?.maxOccupancy ?? 20, f.guestCount)),
                }));
            })
            .catch((err) => {
                if (active) setRoomLoadError(err instanceof Error ? err.message : "Không tải được loại phòng.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [ready, assignedHotelId]);

    const selectedRoomType = useMemo(
        () => roomTypes.find((rt) => rt.id === form.roomTypeId) ?? roomTypes[0],
        [roomTypes, form.roomTypeId]
    );
    const maxGuests = selectedRoomType?.maxOccupancy ?? 20;
    const minCheckOut = isValidIsoDate(form.checkIn) ? addHotelDays(form.checkIn, 1) : addHotelDays(today, 1);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setSuccess("");
        setError("");

        if (!isValidIsoDate(form.checkIn) || !isValidIsoDate(form.checkOut) || form.checkOut <= form.checkIn) {
            setError("Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.");
            return;
        }
        if (form.guestCount < 1 || form.guestCount > maxGuests) {
            setError(`Số khách phải từ 1 đến ${maxGuests} người.`);
            return;
        }

        setSubmitting(true);
        try {
            const result = await bookingApi.walkIn({ ...form, guestEmail: form.guestEmail.trim() }, "");
            if (!mountedRef.current) return;
            setSuccess(`Đã đặt phòng tại quầy. Mã đặt phòng ${result.code}.`);
            setForm((f) => ({ ...f, guestEmail: "" }));
        } catch (err) {
            if (mountedRef.current) {
                setError(err instanceof Error ? err.message : "Không tạo được đơn đặt phòng.");
            }
        } finally {
            if (mountedRef.current) setSubmitting(false);
        }
    };

    if (!ready || (assignedHotelId && loading)) {
        return <div className="h-64 skeleton rounded-lg" aria-hidden="true" />;
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Đặt phòng tại quầy</h1>
                <StaffHotelPicker
                    isAdmin={isAdmin}
                    hotels={hotels}
                    hotelId={assignedHotelId}
                    onChange={setSelectedHotelId}
                />
            </div>

            {hotelError ? (
                <p role="alert" className="text-sm text-red-600">{hotelError}</p>
            ) : !assignedHotelId ? (
                <p role="status">
                    {isAdmin ? "Chưa có khách sạn đang hoạt động." : "Tài khoản lễ tân chưa được gán khách sạn."}
                </p>
            ) : roomLoadError ? (
                <p role="alert" className="text-sm text-red-600">{roomLoadError}</p>
            ) : roomTypes.length === 0 ? (
                <p role="status">Khách sạn chưa có loại phòng đang hoạt động.</p>
            ) : (
                <div className="card-static max-w-lg p-6">
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label htmlFor="walkin-room-type" className="label">Loại phòng *</label>
                            <select
                                id="walkin-room-type"
                                className="input"
                                value={form.roomTypeId}
                                onChange={(e) => {
                                    const nextId = Number(e.target.value);
                                    const rt = roomTypes.find((item) => item.id === nextId);
                                    setForm((f) => ({
                                        ...f,
                                        roomTypeId: nextId,
                                        guestCount: Math.max(1, Math.min(rt?.maxOccupancy ?? 20, f.guestCount)),
                                    }));
                                }}
                                required
                            >
                                {roomTypes.map((rt) => (
                                    <option key={rt.id} value={rt.id}>
                                        {rt.name} — {vndFormatter.format(rt.basePricePerNight)}/đêm
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="walkin-checkin" className="label">Check-in *</label>
                                <input
                                    id="walkin-checkin"
                                    type="date"
                                    min={today}
                                    className="input"
                                    value={form.checkIn}
                                    onChange={(e) => {
                                        const nextIn = e.target.value;
                                        const nextOut =
                                            isValidIsoDate(nextIn) && nextIn >= form.checkOut
                                                ? addHotelDays(nextIn, 1)
                                                : form.checkOut;
                                        setForm({ ...form, checkIn: nextIn, checkOut: nextOut });
                                    }}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="walkin-checkout" className="label">Check-out *</label>
                                <input
                                    id="walkin-checkout"
                                    type="date"
                                    min={minCheckOut}
                                    className="input"
                                    value={form.checkOut}
                                    onChange={(e) => setForm({ ...form, checkOut: e.target.value })}
                                    required
                                />
                            </div>
                        </div>

                        <label className="block">
                            <span className="label">Số khách * (tối đa {maxGuests})</span>
                            <input
                                type="number"
                                className="input"
                                min={1}
                                max={maxGuests}
                                value={form.guestCount}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        guestCount: Math.max(1, Math.min(maxGuests, Number(e.target.value) || 1)),
                                    })
                                }
                                required
                            />
                        </label>
                        <label className="block">
                            <span className="label">Email tài khoản khách *</span>
                            <input
                                type="email"
                                className="input"
                                maxLength={254}
                                value={form.guestEmail}
                                onChange={(e) => setForm({ ...form, guestEmail: e.target.value })}
                                required
                            />
                        </label>

                        {success && (
                            <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                                {success}
                            </div>
                        )}
                        {error && (
                            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                                {error}
                            </p>
                        )}

                        <button type="submit" disabled={submitting} className="btn-primary w-full">
                            {submitting ? "Đang tạo đơn…" : "Tạo đơn đặt phòng"}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}
