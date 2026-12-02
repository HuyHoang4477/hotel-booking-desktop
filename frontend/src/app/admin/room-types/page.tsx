"use client";

import { useCallback, useEffect, useState } from "react";
import { availabilityApi, roomTypeApi, hotelApi } from "@/lib/api/endpoints";
import type { RoomTypeResponse, HotelResponse, CreateRoomTypeRequest, UpdateRoomTypeRequest } from "@/lib/api/types";

export default function AdminRoomTypesPage() {
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [filterHotelId, setFilterHotelId] = useState<number | undefined>();
    const [showForm, setShowForm] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState({ hotelId: 0, name: "", description: "", standardOccupancy: 2, maxOccupancy: 4, basePricePerNight: 0, imageUrl: "", amenityIds: [] as number[] });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [amenities, setAmenities] = useState<{ id: number; name: string }[]>([]);

    useEffect(() => {
        availabilityApi.amenities().then(setAmenities).catch(() => setError("Không tải được tiện nghi."));
    }, []);

    const token = ""; // HttpOnly session is attached by the Next.js API proxy.

    const load = useCallback(async () => {
        try {
            const [rtData, hData] = await Promise.all([
                roomTypeApi.list(filterHotelId),
                hotelApi.list(),
            ]);
            setRoomTypes(rtData); setHotels(hData);
        } finally { setLoading(false); }
    }, [filterHotelId]);
    useEffect(() => { void load(); }, [load]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setSaving(true);
        try {
            if (editId) {
                const { name, description, standardOccupancy, maxOccupancy, basePricePerNight, imageUrl, amenityIds } = form;
                const request: UpdateRoomTypeRequest = {
                    name, description, standardOccupancy, maxOccupancy, basePricePerNight, imageUrl, amenityIds,
                };
                await roomTypeApi.update(editId, request, token);
            } else {
                await roomTypeApi.create(form as CreateRoomTypeRequest, token);
            }
            setShowForm(false); setEditId(null);
            await load();
        } catch (err) { console.error(err); }
        finally { setSaving(false); }
    };

    const handleEdit = (rt: RoomTypeResponse) => {
        setEditId(rt.id);
        setForm({ hotelId: rt.hotelId, name: rt.name, description: rt.description ?? "", standardOccupancy: rt.standardOccupancy, maxOccupancy: rt.maxOccupancy, basePricePerNight: rt.basePricePerNight, imageUrl: rt.imageUrl ?? "", amenityIds: rt.amenityIds ?? [] });
        setShowForm(true);
    };

    const handleDelete = async (id: number) => {
        if (!confirm("Xóa loại phòng này?")) return;
        setError("");
        try {
            await roomTypeApi.delete(id, token);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể xóa loại phòng.");
        }
    };

    const formatVND = (v: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(v);

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Loại phòng</h1>
                    <p className="mt-1 text-sm text-gray-500">{roomTypes.length} loại phòng</p>
                </div>
                <div className="flex gap-3">
                    <select className="input !w-auto" value={filterHotelId ?? ""} onChange={(e) => setFilterHotelId(e.target.value ? Number(e.target.value) : undefined)}>
                        <option value="">Tất cả khách sạn</option>
                        {hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                    </select>
                    <button onClick={() => { setShowForm(true); setEditId(null); setForm({ hotelId: hotels[0]?.id ?? 0, name: "", description: "", standardOccupancy: 2, maxOccupancy: 4, basePricePerNight: 0, imageUrl: "", amenityIds: [] as number[] }); }} className="btn-primary">
                        + Thêm loại phòng
                    </button>
                </div>
            </div>

            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {showForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setShowForm(false)}>
                    <div className="card-static w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
                        <h2 className="mb-4 text-lg font-semibold">{editId ? "Sửa" : "Thêm"} Loại phòng</h2>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {!editId && (
                                <div>
                                    <label className="label">Khách sạn *</label>
                                    <select className="input" value={form.hotelId} onChange={(e) => setForm({...form, hotelId: Number(e.target.value)})} required>
                                        {hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                                    </select>
                                </div>
                            )}
                            <div><label className="label">Tên loại phòng *</label><input className="input" value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} required /></div>
                            <div><label className="label">Mô tả</label><textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({...form, description: e.target.value})} /></div>
                            <div className="grid grid-cols-3 gap-3">
                                <div><label className="label">Sức chứa chuẩn</label><input type="number" className="input" min={1} value={form.standardOccupancy} onChange={(e) => setForm({...form, standardOccupancy: Number(e.target.value)})} /></div>
                                <div><label className="label">Sức chứa tối đa</label><input type="number" className="input" min={1} max={20} value={form.maxOccupancy} onChange={(e) => setForm({...form, maxOccupancy: Number(e.target.value)})} /></div>
                                <div><label className="label">Giá/đêm (VND)</label><input type="number" className="input" min={0} value={form.basePricePerNight} onChange={(e) => setForm({...form, basePricePerNight: Number(e.target.value)})} /></div>
                            </div>
                            <div><label className="label">URL ảnh</label><input className="input" value={form.imageUrl} onChange={(e) => setForm({...form, imageUrl: e.target.value})} /></div>
                            <fieldset>
                                <legend className="label">Tiện nghi</legend>
                                <div className="flex flex-wrap gap-2">
                                    {amenities.map(amenity => (
                                        <label key={amenity.id} className="flex items-center gap-1 text-sm">
                                            <input type="checkbox" checked={form.amenityIds.includes(amenity.id)}
                                                onChange={e => setForm({
                                                    ...form,
                                                    amenityIds: e.target.checked ? [...form.amenityIds, amenity.id]
                                                        : form.amenityIds.filter(id => id !== amenity.id),
                                                })} />
                                            {amenity.name}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                            <div className="flex gap-3 pt-2">
                                <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? "Đang lưu..." : "Lưu"}</button>
                                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary flex-1">Hủy</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {loading ? (
                <div className="space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="h-16 skeleton rounded-lg" />)}</div>
            ) : (
                <div className="card-static overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-100 bg-slate-50">
                            <tr>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">Tên</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">Khách sạn</th>
                                <th className="px-4 py-3 text-center font-medium text-gray-500">Sức chứa</th>
                                <th className="px-4 py-3 text-right font-medium text-gray-500">Giá/đêm</th>
                                <th className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {roomTypes.map((rt) => (
                                <tr key={rt.id} className="transition-colors hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-medium text-gray-900">{rt.name}</td>
                                    <td className="px-4 py-3 text-gray-600">{rt.hotelName}</td>
                                    <td className="px-4 py-3 text-center text-gray-600">{rt.standardOccupancy}–{rt.maxOccupancy}</td>
                                    <td className="px-4 py-3 text-right font-medium text-gray-900">{formatVND(rt.basePricePerNight)}</td>
                                    <td className="px-4 py-3 text-right">
                                        <button onClick={() => handleEdit(rt)} className="btn-ghost btn-sm mr-1">Sửa</button>
                                        <button onClick={() => handleDelete(rt.id)} className="btn-ghost btn-sm !text-red-500">Xóa</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
