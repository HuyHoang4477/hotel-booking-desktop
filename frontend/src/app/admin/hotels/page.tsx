"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse, CreateHotelRequest, UpdateHotelRequest } from "@/lib/api/types";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);

export default function AdminHotelsPage() {
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState({ name: "", address: "", phone: "", active: true });
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [imageBusy, setImageBusy] = useState(false);
    const seqRef = useRef(0);

    const editHotel = hotels.find((hotel) => hotel.id === editId);
    const modalBusy = saving || imageBusy;

    const load = useCallback(async () => {
        const seq = ++seqRef.current;
        try {
            const data = await hotelApi.list();
            if (seq === seqRef.current) setHotels(data);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không thể tải danh sách khách sạn.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    useEffect(() => {
        if (!showForm) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !modalBusy) setShowForm(false);
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [showForm, modalBusy]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        const name = form.name.trim();
        const address = form.address.trim();
        const phone = form.phone.trim();
        if (!name || !address) {
            setError("Tên khách sạn và địa chỉ không được để trống.");
            return;
        }
        setError("");
        setSaving(true);
        try {
            if (editId) {
                const payload: UpdateHotelRequest = {
                    name,
                    address,
                    phone: phone || undefined,
                    active: form.active,
                };
                await hotelApi.update(editId, payload, "");
            } else {
                const payload: CreateHotelRequest = {
                    name,
                    address,
                    phone: phone || undefined,
                };
                await hotelApi.create(payload, "");
            }
            setShowForm(false);
            setEditId(null);
            setForm({ name: "", address: "", phone: "", active: true });
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể lưu khách sạn.");
        } finally {
            setSaving(false);
        }
    };

    const handleEdit = (hotel: HotelResponse) => {
        setError("");
        setEditId(hotel.id);
        setForm({ name: hotel.name, address: hotel.address, phone: hotel.phone ?? "", active: hotel.active });
        setShowForm(true);
    };

    const handleDelete = async (id: number) => {
        if (deletingId !== null) return;
        if (!window.confirm("Bạn có chắc muốn vô hiệu hóa khách sạn này?")) return;
        setDeletingId(id);
        setError("");
        try {
            await hotelApi.delete(id, "");
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể vô hiệu hóa khách sạn.");
        } finally {
            setDeletingId(null);
        }
    };

    async function changeImages(action: () => Promise<unknown>) {
        if (imageBusy) return;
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
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Khách sạn</h1>
                    <p className="mt-1 text-sm text-gray-500">{loading ? "Đang tải…" : `${hotels.length} khách sạn`}</p>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        setError("");
                        setShowForm(true);
                        setEditId(null);
                        setForm({ name: "", address: "", phone: "", active: true });
                    }}
                    className="btn-primary"
                >
                    + Thêm khách sạn
                </button>
            </div>

            {!showForm && error && (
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
                    aria-labelledby="hotel-modal-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                    onClick={() => {
                        if (!modalBusy) setShowForm(false);
                    }}
                >
                    <div
                        className="card-static max-h-[90vh] w-full max-w-md overflow-y-auto p-6"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 id="hotel-modal-title" className="mb-4 text-lg font-semibold">
                            {editId ? "Sửa" : "Thêm"} Khách sạn
                        </h2>
                        {error && (
                            <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-600">
                                {error}
                            </p>
                        )}
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label htmlFor="hotel-name" className="label">Tên khách sạn *</label>
                                <input
                                    id="hotel-name"
                                    className="input"
                                    maxLength={200}
                                    value={form.name}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="hotel-address" className="label">Địa chỉ *</label>
                                <input
                                    id="hotel-address"
                                    className="input"
                                    maxLength={300}
                                    value={form.address}
                                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="hotel-phone" className="label">Số điện thoại</label>
                                <input
                                    id="hotel-phone"
                                    type="tel"
                                    maxLength={20}
                                    className="input"
                                    value={form.phone}
                                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                                />
                            </div>
                            {editHotel && (
                                <label className="flex items-center gap-2 text-sm">
                                    <input
                                        type="checkbox"
                                        checked={form.active}
                                        onChange={(e) => setForm({ ...form, active: e.target.checked })}
                                    />
                                    Mở nhận đặt phòng
                                </label>
                            )}
                            <div className="flex gap-3 pt-2">
                                <button type="submit" disabled={modalBusy} className="btn-primary flex-1">
                                    {saving ? "Đang lưu..." : "Lưu"}
                                </button>
                                <button
                                    type="button"
                                    disabled={modalBusy}
                                    onClick={() => setShowForm(false)}
                                    className="btn-secondary flex-1"
                                >
                                    Hủy
                                </button>
                            </div>
                        </form>
                        {editHotel && (
                            <section className="mt-5 space-y-3 border-t pt-4">
                                <label className="label" htmlFor="hotel-image">
                                    Thêm ảnh JPG hoặc PNG (tối đa 2 MB)
                                </label>
                                <input
                                    id="hotel-image"
                                    className="input"
                                    type="file"
                                    accept="image/jpeg,image/png"
                                    disabled={modalBusy}
                                    onChange={(e) => {
                                        const file = e.currentTarget.files?.[0];
                                        e.currentTarget.value = "";
                                        if (!file) return;
                                        if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
                                            setError("Chỉ hỗ trợ ảnh định dạng JPG hoặc PNG.");
                                            return;
                                        }
                                        if (file.size > MAX_IMAGE_BYTES) {
                                            setError("Ảnh tải lên vượt quá 2 MB.");
                                            return;
                                        }
                                        void changeImages(() => hotelApi.uploadImage(editHotel.id, file));
                                    }}
                                />
                                {imageBusy && <p role="status" className="text-xs text-gray-600">Đang cập nhật ảnh…</p>}
                                <ul className="grid grid-cols-3 gap-2">
                                    {editHotel.images?.map((image) => (
                                        <li key={image.id}>
                                            <Image
                                                unoptimized
                                                width={960}
                                                height={640}
                                                src={image.imageUrl}
                                                alt={image.caption || editHotel.name}
                                                className="h-16 w-full rounded object-cover"
                                            />
                                            <button
                                                type="button"
                                                disabled={modalBusy}
                                                className="btn-ghost btn-sm text-red-600"
                                                onClick={() => {
                                                    if (window.confirm("Xóa ảnh này?")) {
                                                        void changeImages(() => hotelApi.deleteImage(editHotel.id, image.id));
                                                    }
                                                }}
                                            >
                                                Xóa ảnh
                                            </button>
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
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">ID</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Tên</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Địa chỉ</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">SĐT</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Trạng thái</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {hotels.map((hotel) => (
                                <tr key={hotel.id} className="transition-colors hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-mono text-xs text-gray-400">#{hotel.id}</td>
                                    <td className="px-4 py-3 font-medium text-gray-900">{hotel.name}</td>
                                    <td className="px-4 py-3 text-gray-600 max-w-xs truncate" title={hotel.address}>
                                        {hotel.address}
                                    </td>
                                    <td className="px-4 py-3 text-gray-600">{hotel.phone || "—"}</td>
                                    <td className="px-4 py-3">
                                        <span className={`badge ${hotel.active ? "badge-success" : "badge-danger"}`}>
                                            {hotel.active ? "Hoạt động" : "Tạm đóng"}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                        <button
                                            type="button"
                                            onClick={() => handleEdit(hotel)}
                                            className="btn-ghost btn-sm mr-1"
                                        >
                                            Sửa
                                        </button>
                                        {hotel.active && (
                                            <button
                                                type="button"
                                                disabled={deletingId !== null}
                                                onClick={() => void handleDelete(hotel.id)}
                                                className="btn-ghost btn-sm !text-red-500"
                                            >
                                                {deletingId === hotel.id ? "Đang xử lý…" : "Xóa"}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {hotels.length === 0 && (
                        <div className="py-12 text-center text-gray-500">Chưa có khách sạn nào</div>
                    )}
                </div>
            )}
        </div>
    );
}
