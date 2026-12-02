"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse, CreateHotelRequest, UpdateHotelRequest } from "@/lib/api/types";

export default function AdminHotelsPage() {
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState({ name: "", address: "", phone: "", active: true });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [imageBusy, setImageBusy] = useState(false);
    const editHotel = hotels.find(hotel => hotel.id === editId);

    const token = ""; // HttpOnly session is attached by the Next.js API proxy.

    const load = async () => {
        try {
            const data = await hotelApi.list();
            setHotels(data);
        } finally { setLoading(false); }
    };
    useEffect(() => { load(); }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setSaving(true);
        try {
            if (editId) {
                await hotelApi.update(editId, form as UpdateHotelRequest, token);
            } else {
                await hotelApi.create(form as CreateHotelRequest, token);
            }
            setShowForm(false); setEditId(null); setForm({ name: "", address: "", phone: "", active: true });
            await load();
        } catch (err) { setError(err instanceof Error ? err.message : "Không thể lưu khách sạn."); }
        finally { setSaving(false); }
    };

    const handleEdit = (hotel: HotelResponse) => {
        setError("");
        setEditId(hotel.id);
        setForm({ name: hotel.name, address: hotel.address, phone: hotel.phone ?? "", active: hotel.active });
        setShowForm(true);
    };

    const handleDelete = async (id: number) => {
        if (!confirm("Bạn có chắc muốn vô hiệu hóa khách sạn này?")) return;
        setError("");
        try {
            await hotelApi.delete(id, token);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể vô hiệu hóa khách sạn.");
        }
    };

    async function changeImages(action: () => Promise<unknown>) {
        setImageBusy(true);
        setError("");
        try {
            await action();
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật ảnh.");
        } finally {
            setImageBusy(false);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Khách sạn</h1>
                    <p className="mt-1 text-sm text-gray-500">{hotels.length} khách sạn</p>
                </div>
                <button onClick={() => { setError(""); setShowForm(true); setEditId(null); setForm({ name: "", address: "", phone: "", active: true }); }} className="btn-primary">
                    + Thêm khách sạn
                </button>
            </div>

            {!showForm && error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {showForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setShowForm(false)}>
                    <div className="card-static max-h-[90vh] w-full max-w-md overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
                        <h2 className="mb-4 text-lg font-semibold">{editId ? "Sửa" : "Thêm"} Khách sạn</h2>
                        {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label className="label">Tên khách sạn *</label>
                                <input className="input" value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} required />
                            </div>
                            <div>
                                <label className="label">Địa chỉ *</label>
                                <input className="input" value={form.address} onChange={(e) => setForm({...form, address: e.target.value})} required />
                            </div>
                            <div>
                                <label className="label">Số điện thoại</label>
                                <input className="input" value={form.phone} onChange={(e) => setForm({...form, phone: e.target.value})} />
                            </div>
                            {editHotel && (
                                <label className="flex items-center gap-2 text-sm">
                                    <input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />
                                    Mở nhận đặt phòng
                                </label>
                            )}
                            <div className="flex gap-3 pt-2">
                                <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? "Đang lưu..." : "Lưu"}</button>
                                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary flex-1">Hủy</button>
                            </div>
                        </form>
                        {editHotel && (
                            <section className="mt-5 space-y-3 border-t pt-4">
                                <label className="label" htmlFor="hotel-image">Thêm ảnh JPG hoặc PNG (tối đa 2 MB)</label>
                                <input id="hotel-image" className="input" type="file" accept="image/jpeg,image/png" disabled={imageBusy}
                                    onChange={e => {
                                        const file = e.currentTarget.files?.[0];
                                        e.currentTarget.value = "";
                                        if (file) void changeImages(() => hotelApi.uploadImage(editHotel.id, file));
                                    }} />
                                {imageBusy && <p role="status">Đang cập nhật ảnh…</p>}
                                <ul className="grid grid-cols-3 gap-2">
                                    {editHotel.images?.map(image => (
                                        <li key={image.id}>
                                            <Image unoptimized width={960} height={640} src={image.imageUrl} alt={image.caption || editHotel.name} className="h-16 w-full rounded object-cover" />
                                            <button type="button" disabled={imageBusy} className="btn-ghost btn-sm text-red-600"
                                                onClick={() => {
                                                    if (confirm("Xóa ảnh này?")) void changeImages(() => hotelApi.deleteImage(editHotel.id, image.id));
                                                }}>Xóa ảnh</button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </div>
                </div>
            )}

            {/* Table */}
            {loading ? (
                <div className="space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="h-16 skeleton rounded-lg" />)}</div>
            ) : (
                <div className="card-static overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-100 bg-slate-50">
                            <tr>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">ID</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">Tên</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">Địa chỉ</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">SĐT</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-500">Trạng thái</th>
                                <th className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {hotels.map((hotel) => (
                                <tr key={hotel.id} className="transition-colors hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-mono text-xs text-gray-400">#{hotel.id}</td>
                                    <td className="px-4 py-3 font-medium text-gray-900">{hotel.name}</td>
                                    <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{hotel.address}</td>
                                    <td className="px-4 py-3 text-gray-600">{hotel.phone ?? "—"}</td>
                                    <td className="px-4 py-3">
                                        <span className={`badge ${hotel.active ? "badge-success" : "badge-danger"}`}>
                                            {hotel.active ? "Hoạt động" : "Tạm đóng"}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <button onClick={() => handleEdit(hotel)} className="btn-ghost btn-sm mr-1">Sửa</button>
                                        <button onClick={() => handleDelete(hotel.id)} className="btn-ghost btn-sm !text-red-500">Xóa</button>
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
