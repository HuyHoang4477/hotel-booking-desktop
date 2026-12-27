"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { availabilityApi, roomTypeApi, hotelApi } from "@/lib/api/endpoints";
import type { RoomTypeResponse, HotelResponse, CreateRoomTypeRequest, UpdateRoomTypeRequest } from "@/lib/api/types";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export default function AdminRoomTypesPage() {
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [filterHotelId, setFilterHotelId] = useState<number | undefined>();
    const [showForm, setShowForm] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState({
        hotelId: 0,
        name: "",
        description: "",
        standardOccupancy: 2,
        maxOccupancy: 4,
        basePricePerNight: 0,
        imageUrl: "",
        amenityIds: [] as number[],
    });
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [modalError, setModalError] = useState("");
    const [amenities, setAmenities] = useState<{ id: number; name: string }[]>([]);
    const seqRef = useRef(0);

    useEffect(() => {
        let active = true;
        Promise.allSettled([hotelApi.list(), availabilityApi.amenities()]).then(([hotelRes, amenityRes]) => {
            if (!active) return;
            if (hotelRes.status === "fulfilled") setHotels(hotelRes.value);
            if (amenityRes.status === "fulfilled") setAmenities(amenityRes.value);
            else setError("Không tải được danh sách tiện nghi.");
        });
        return () => {
            active = false;
        };
    }, []);

    const load = useCallback(async () => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        try {
            const rtData = await roomTypeApi.list(filterHotelId);
            if (seq === seqRef.current) setRoomTypes(rtData);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không tải được danh sách loại phòng.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [filterHotelId]);

    useEffect(() => {
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    useEffect(() => {
        if (!showForm) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !saving) setShowForm(false);
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [showForm, saving]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        const name = form.name.trim();
        const description = form.description.trim();
        const imageUrl = form.imageUrl.trim();
        if (!editId && (!Number.isSafeInteger(form.hotelId) || form.hotelId <= 0)) {
            setModalError("Vui lòng chọn khách sạn.");
            return;
        }
        if (!name) {
            setModalError("Tên loại phòng không được để trống.");
            return;
        }
        if (form.standardOccupancy < 1 || form.maxOccupancy < 1 || form.standardOccupancy > form.maxOccupancy) {
            setModalError("Sức chứa chuẩn không được lớn hơn sức chứa tối đa.");
            return;
        }
        if (!Number.isFinite(form.basePricePerNight) || form.basePricePerNight < 0) {
            setModalError("Giá phòng mỗi đêm không hợp lệ.");
            return;
        }

        setModalError("");
        setSaving(true);
        try {
            if (editId) {
                const request: UpdateRoomTypeRequest = {
                    name,
                    description,
                    standardOccupancy: form.standardOccupancy,
                    maxOccupancy: form.maxOccupancy,
                    basePricePerNight: form.basePricePerNight,
                    imageUrl: imageUrl || undefined,
                    amenityIds: form.amenityIds,
                };
                await roomTypeApi.update(editId, request, "");
            } else {
                const request: CreateRoomTypeRequest = {
                    hotelId: form.hotelId,
                    name,
                    description,
                    standardOccupancy: form.standardOccupancy,
                    maxOccupancy: form.maxOccupancy,
                    basePricePerNight: form.basePricePerNight,
                    imageUrl: imageUrl || undefined,
                    amenityIds: form.amenityIds,
                };
                await roomTypeApi.create(request, "");
            }
            setShowForm(false);
            setEditId(null);
            await load();
        } catch (err) {
            setModalError(err instanceof Error ? err.message : "Không thể lưu loại phòng.");
        } finally {
            setSaving(false);
        }
    };

    const handleEdit = (rt: RoomTypeResponse) => {
        setModalError("");
        setEditId(rt.id);
        setForm({
            hotelId: rt.hotelId,
            name: rt.name,
            description: rt.description ?? "",
            standardOccupancy: rt.standardOccupancy,
            maxOccupancy: rt.maxOccupancy,
            basePricePerNight: rt.basePricePerNight,
            imageUrl: rt.imageUrl ?? "",
            amenityIds: rt.amenityIds ?? [],
        });
        setShowForm(true);
    };

    const handleDelete = async (id: number) => {
        if (deletingId !== null || !window.confirm("Xóa loại phòng này?")) return;
        setDeletingId(id);
        setError("");
        try {
            await roomTypeApi.delete(id, "");
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể xóa loại phòng.");
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Loại phòng</h1>
                    <p className="mt-1 text-sm text-gray-500">
                        {loading ? "Đang tải…" : `${roomTypes.length} loại phòng`}
                    </p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <select
                        aria-label="Lọc theo khách sạn"
                        className="input !w-auto"
                        value={filterHotelId ?? ""}
                        onChange={(e) => setFilterHotelId(e.target.value ? Number(e.target.value) : undefined)}
                    >
                        <option value="">Tất cả khách sạn</option>
                        {hotels.map((h) => (
                            <option key={h.id} value={h.id}>
                                {h.name}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        disabled={hotels.length === 0}
                        onClick={() => {
                            setModalError("");
                            setShowForm(true);
                            setEditId(null);
                            setForm({
                                hotelId: filterHotelId ?? hotels[0]?.id ?? 0,
                                name: "",
                                description: "",
                                standardOccupancy: 2,
                                maxOccupancy: 4,
                                basePricePerNight: 0,
                                imageUrl: "",
                                amenityIds: [],
                            });
                        }}
                        className="btn-primary"
                    >
                        + Thêm loại phòng
                    </button>
                </div>
            </div>

            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span>{error}</span>
                    <button type="button" onClick={() => void load()} className="btn-secondary btn-sm">
                        Thử lại
                    </button>
                </div>
            )}

            {showForm && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="rt-modal-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                    onClick={() => {
                        if (!saving) setShowForm(false);
                    }}
                >
                    <div
                        className="card-static max-h-[90vh] w-full max-w-lg overflow-y-auto p-6"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 id="rt-modal-title" className="mb-4 text-lg font-semibold">
                            {editId ? "Sửa" : "Thêm"} Loại phòng
                        </h2>
                        {modalError && (
                            <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-600">
                                {modalError}
                            </p>
                        )}
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {!editId && (
                                <div>
                                    <label htmlFor="rt-hotel" className="label">Khách sạn *</label>
                                    <select
                                        id="rt-hotel"
                                        className="input"
                                        value={form.hotelId || ""}
                                        onChange={(e) => setForm({ ...form, hotelId: Number(e.target.value) })}
                                        required
                                    >
                                        <option value="" disabled>Chọn khách sạn</option>
                                        {hotels.map((h) => (
                                            <option key={h.id} value={h.id}>
                                                {h.name}{h.active ? "" : " (Tạm đóng)"}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <div>
                                <label htmlFor="rt-name" className="label">Tên loại phòng *</label>
                                <input
                                    id="rt-name"
                                    className="input"
                                    maxLength={150}
                                    value={form.name}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="rt-desc" className="label">Mô tả</label>
                                <textarea
                                    id="rt-desc"
                                    className="input"
                                    rows={2}
                                    value={form.description}
                                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label htmlFor="rt-std-occ" className="label">Sức chứa chuẩn *</label>
                                    <input
                                        id="rt-std-occ"
                                        type="number"
                                        className="input"
                                        min={1}
                                        max={form.maxOccupancy}
                                        required
                                        value={form.standardOccupancy}
                                        onChange={(e) => {
                                            const std = Math.max(1, Number(e.target.value) || 1);
                                            setForm({
                                                ...form,
                                                standardOccupancy: std,
                                                maxOccupancy: Math.max(std, form.maxOccupancy),
                                            });
                                        }}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="rt-max-occ" className="label">Sức chứa tối đa *</label>
                                    <input
                                        id="rt-max-occ"
                                        type="number"
                                        className="input"
                                        min={form.standardOccupancy}
                                        max={20}
                                        required
                                        value={form.maxOccupancy}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                maxOccupancy: Math.max(form.standardOccupancy, Number(e.target.value) || 1),
                                            })
                                        }
                                    />
                                </div>
                                <div>
                                    <label htmlFor="rt-price" className="label">Giá/đêm (VND) *</label>
                                    <input
                                        id="rt-price"
                                        type="number"
                                        className="input"
                                        min={0}
                                        step={1000}
                                        required
                                        value={form.basePricePerNight}
                                        onChange={(e) =>
                                            setForm({ ...form, basePricePerNight: Math.max(0, Number(e.target.value) || 0) })
                                        }
                                    />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="rt-img" className="label">URL ảnh</label>
                                <input
                                    id="rt-img"
                                    type="url"
                                    className="input"
                                    placeholder="https://..."
                                    value={form.imageUrl}
                                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                                />
                            </div>
                            <fieldset>
                                <legend className="label">Tiện nghi</legend>
                                <div className="flex flex-wrap gap-2">
                                    {amenities.map((amenity) => (
                                        <label key={amenity.id} className="flex items-center gap-1 text-sm">
                                            <input
                                                type="checkbox"
                                                checked={form.amenityIds.includes(amenity.id)}
                                                onChange={(e) =>
                                                    setForm({
                                                        ...form,
                                                        amenityIds: e.target.checked
                                                            ? [...form.amenityIds, amenity.id]
                                                            : form.amenityIds.filter((id) => id !== amenity.id),
                                                    })
                                                }
                                            />
                                            {amenity.name}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                            <div className="flex gap-3 pt-2">
                                <button type="submit" disabled={saving} className="btn-primary flex-1">
                                    {saving ? "Đang lưu..." : "Lưu"}
                                </button>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => setShowForm(false)}
                                    className="btn-secondary flex-1"
                                >
                                    Hủy
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {loading ? (
                <div className="space-y-3" aria-hidden="true">
                    {[...Array(3)].map((_, i) => (
                        <div key={i} className="h-16 skeleton rounded-lg" />
                    ))}
                </div>
            ) : (
                <div className="card-static overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-100 bg-slate-50">
                            <tr>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Tên</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Khách sạn</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Sức chứa</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Giá/đêm</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {roomTypes.map((rt) => (
                                <tr key={rt.id} className="transition-colors hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-medium text-gray-900">{rt.name}</td>
                                    <td className="px-4 py-3 text-gray-600">{rt.hotelName}</td>
                                    <td className="px-4 py-3 text-center text-gray-600">
                                        {rt.standardOccupancy}–{rt.maxOccupancy}
                                    </td>
                                    <td className="px-4 py-3 text-right font-medium text-gray-900">
                                        {vndFormatter.format(rt.basePricePerNight)}
                                    </td>
                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                        <button
                                            type="button"
                                            onClick={() => handleEdit(rt)}
                                            className="btn-ghost btn-sm mr-1"
                                        >
                                            Sửa
                                        </button>
                                        <button
                                            type="button"
                                            disabled={deletingId !== null}
                                            onClick={() => void handleDelete(rt.id)}
                                            className="btn-ghost btn-sm !text-red-500"
                                        >
                                            {deletingId === rt.id ? "Đang xóa…" : "Xóa"}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {roomTypes.length === 0 && (
                        <div className="py-12 text-center text-gray-500">Chưa có loại phòng nào</div>
                    )}
                </div>
            )}
        </div>
    );
}
