"use client";

import { useEffect, useRef, useState } from "react";
import { roomApi, roomTypeApi, hotelApi } from "@/lib/api/endpoints";
import type { RoomResponse, RoomTypeResponse, HotelResponse } from "@/lib/api/types";

const STATUS_COLORS: Record<string, string> = {
    AVAILABLE: "badge-success",
    OCCUPIED: "badge-info",
    CLEANING: "badge-warning",
    MAINTENANCE: "badge-danger",
};

const STATUS_LABELS: Record<string, string> = {
    AVAILABLE: "Trống",
    OCCUPIED: "Có khách",
    CLEANING: "Dọn phòng",
    MAINTENANCE: "Bảo trì",
};

export default function AdminRoomsPage() {
    const [rooms, setRooms] = useState<RoomResponse[]>([]);
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [selectedHotelId, setSelectedHotelId] = useState<number | undefined>();
    const [selectedRoomTypeId, setSelectedRoomTypeId] = useState<number | undefined>();
    const [loading, setLoading] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({ roomTypeId: 0, roomNumber: "", floor: 1 });
    const [saving, setSaving] = useState(false);
    const [updatingId, setUpdatingId] = useState<number | null>(null);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [editId, setEditId] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [modalError, setModalError] = useState("");
    const rtSeqRef = useRef(0);
    const roomSeqRef = useRef(0);

    useEffect(() => {
        let active = true;
        hotelApi
            .list()
            .then((list) => {
                if (active) setHotels(list);
            })
            .catch((err) => {
                if (active) setError(err instanceof Error ? err.message : "Không thể tải danh sách khách sạn.");
            });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        const seq = ++rtSeqRef.current;
        roomTypeApi
            .list(selectedHotelId)
            .then((list) => {
                if (seq === rtSeqRef.current) setRoomTypes(list);
            })
            .catch((err) => {
                if (seq === rtSeqRef.current) {
                    setRoomTypes([]);
                    setError(err instanceof Error ? err.message : "Không thể tải danh sách loại phòng.");
                }
            });
        return () => {
            rtSeqRef.current += 1;
        };
    }, [selectedHotelId]);

    useEffect(() => {
        const seq = ++roomSeqRef.current;
        if (!selectedRoomTypeId) {
            setRooms([]);
            setLoading(false);
            return;
        }
        setLoading(true);
        setRooms([]);
        setError("");
        roomApi
            .listByRoomType(selectedRoomTypeId, "")
            .then((data) => {
                if (seq === roomSeqRef.current) setRooms(data);
            })
            .catch((err) => {
                if (seq === roomSeqRef.current) {
                    setRooms([]);
                    setError(err instanceof Error ? err.message : "Không thể tải danh sách phòng.");
                }
            })
            .finally(() => {
                if (seq === roomSeqRef.current) setLoading(false);
            });
        return () => {
            roomSeqRef.current += 1;
        };
    }, [selectedRoomTypeId]);

    useEffect(() => {
        if (!showForm) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !saving) setShowForm(false);
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [showForm, saving]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        const roomNumber = form.roomNumber.trim();
        if (!editId && (!Number.isSafeInteger(form.roomTypeId) || form.roomTypeId <= 0)) {
            setModalError("Vui lòng chọn loại phòng.");
            return;
        }
        if (!roomNumber) {
            setModalError("Số phòng không được để trống.");
            return;
        }
        setSaving(true);
        setModalError("");
        try {
            const fields = { roomNumber, floor: form.floor };
            if (editId) {
                await roomApi.update(editId, fields, "");
            } else {
                await roomApi.create({ roomTypeId: form.roomTypeId, ...fields }, "");
            }
            const targetRoomTypeId = editId ? selectedRoomTypeId : form.roomTypeId;
            setShowForm(false);
            setEditId(null);
            if (targetRoomTypeId && targetRoomTypeId !== selectedRoomTypeId) {
                setSelectedRoomTypeId(targetRoomTypeId);
            } else if (targetRoomTypeId) {
                const seq = ++roomSeqRef.current;
                const data = await roomApi.listByRoomType(targetRoomTypeId, "");
                if (seq === roomSeqRef.current) setRooms(data);
            }
        } catch (err) {
            setModalError(err instanceof Error ? err.message : "Không thể lưu phòng.");
        } finally {
            setSaving(false);
        }
    };

    const handleStatusChange = async (roomId: number, newStatus: RoomResponse["status"]) => {
        if (updatingId !== null) return;
        const seq = roomSeqRef.current;
        setUpdatingId(roomId);
        setError("");
        try {
            const updated = await roomApi.updateStatus(roomId, { status: newStatus }, "");
            if (seq === roomSeqRef.current) {
                setRooms((prev) => prev.map((r) => (r.id === roomId ? updated : r)));
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái phòng.");
        } finally {
            setUpdatingId(null);
        }
    };

    async function removeRoom(room: RoomResponse) {
        if (deletingId !== null || !window.confirm(`Ngừng sử dụng phòng ${room.roomNumber}?`)) return;
        setDeletingId(room.id);
        setError("");
        try {
            await roomApi.delete(room.id);
            setRooms((current) => current.filter((item) => item.id !== room.id));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể xóa phòng.");
        } finally {
            setDeletingId(null);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Phòng</h1>
                    <p className="mt-1 text-sm text-gray-500">Quản lý phòng vật lý và trạng thái</p>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        setModalError("");
                        setEditId(null);
                        setShowForm(true);
                        setForm({
                            roomTypeId: selectedRoomTypeId ?? roomTypes[0]?.id ?? 0,
                            roomNumber: "",
                            floor: 1,
                        });
                    }}
                    className="btn-primary"
                    disabled={roomTypes.length === 0}
                >
                    + Thêm phòng
                </button>
            </div>

            <div className="flex flex-wrap gap-3">
                <select
                    aria-label="Chọn khách sạn"
                    className="input !w-auto"
                    value={selectedHotelId ?? ""}
                    onChange={(e) => {
                        setSelectedHotelId(e.target.value ? Number(e.target.value) : undefined);
                        setSelectedRoomTypeId(undefined);
                    }}
                >
                    <option value="">Chọn khách sạn</option>
                    {hotels.map((h) => (
                        <option key={h.id} value={h.id}>
                            {h.name}
                        </option>
                    ))}
                </select>
                <select
                    aria-label="Chọn loại phòng"
                    className="input !w-auto"
                    value={selectedRoomTypeId ?? ""}
                    onChange={(e) => setSelectedRoomTypeId(e.target.value ? Number(e.target.value) : undefined)}
                >
                    <option value="">Chọn loại phòng</option>
                    {roomTypes.map((rt) => (
                        <option key={rt.id} value={rt.id}>
                            {rt.name}
                        </option>
                    ))}
                </select>
            </div>

            {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error}
                </p>
            )}

            {showForm && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="room-modal-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                    onClick={() => {
                        if (!saving) setShowForm(false);
                    }}
                >
                    <div
                        className="card-static max-h-[90vh] w-full max-w-md overflow-y-auto p-6"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 id="room-modal-title" className="mb-4 text-lg font-semibold">
                            {editId ? "Sửa phòng" : "Thêm phòng"}
                        </h2>
                        {modalError && (
                            <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-600">
                                {modalError}
                            </p>
                        )}
                        <form onSubmit={handleSave} className="space-y-4">
                            <div>
                                <label htmlFor="room-rt" className="label">Loại phòng *</label>
                                <select
                                    id="room-rt"
                                    className="input"
                                    disabled={editId !== null}
                                    value={form.roomTypeId || ""}
                                    onChange={(e) => setForm({ ...form, roomTypeId: Number(e.target.value) })}
                                    required
                                >
                                    <option value="" disabled>Chọn loại phòng</option>
                                    {roomTypes.map((rt) => (
                                        <option key={rt.id} value={rt.id}>
                                            {rt.name} ({rt.hotelName})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="room-number" className="label">Số phòng *</label>
                                <input
                                    id="room-number"
                                    className="input"
                                    maxLength={20}
                                    value={form.roomNumber}
                                    onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="room-floor" className="label">Tầng *</label>
                                <input
                                    id="room-floor"
                                    type="number"
                                    className="input"
                                    min={0}
                                    max={200}
                                    required
                                    value={form.floor}
                                    onChange={(e) => setForm({ ...form, floor: Math.max(0, Number(e.target.value) || 0) })}
                                />
                            </div>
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

            {!selectedRoomTypeId ? (
                <div className="card-static p-12 text-center">
                    <p className="text-lg text-gray-500">Chọn khách sạn và loại phòng để xem danh sách phòng</p>
                </div>
            ) : loading ? (
                <div className="space-y-3" aria-hidden="true">
                    {[...Array(3)].map((_, i) => (
                        <div key={i} className="h-16 skeleton rounded-lg" />
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {rooms.map((room) => (
                        <div key={room.id} className="card-static p-4">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-lg font-bold text-navy-900">#{room.roomNumber}</h3>
                                <span className={`badge ${STATUS_COLORS[room.status] ?? "badge-neutral"}`}>
                                    {STATUS_LABELS[room.status] ?? room.status}
                                </span>
                            </div>
                            <p className="text-xs text-gray-500 mb-3">Tầng {room.floor ?? "—"}</p>
                            <select
                                aria-label={`Trạng thái phòng ${room.roomNumber}`}
                                disabled={updatingId === room.id || deletingId === room.id}
                                className="input !py-1.5 !text-xs"
                                value={room.status}
                                onChange={(e) =>
                                    void handleStatusChange(room.id, e.target.value as RoomResponse["status"])
                                }
                            >
                                <option value="AVAILABLE">Trống</option>
                                <option value="OCCUPIED">Có khách</option>
                                <option value="CLEANING">Dọn phòng</option>
                                <option value="MAINTENANCE">Bảo trì</option>
                            </select>
                            <div className="mt-2 flex gap-2">
                                <button
                                    type="button"
                                    disabled={deletingId !== null}
                                    className="btn-ghost btn-sm"
                                    onClick={() => {
                                        setModalError("");
                                        setEditId(room.id);
                                        setForm({
                                            roomTypeId: room.roomTypeId,
                                            roomNumber: room.roomNumber,
                                            floor: room.floor ?? 1,
                                        });
                                        setShowForm(true);
                                    }}
                                >
                                    Sửa
                                </button>
                                <button
                                    type="button"
                                    disabled={deletingId !== null}
                                    className="btn-ghost btn-sm text-red-600"
                                    onClick={() => void removeRoom(room)}
                                >
                                    {deletingId === room.id ? "Đang xóa…" : "Xóa"}
                                </button>
                            </div>
                        </div>
                    ))}
                    {rooms.length === 0 && (
                        <div className="col-span-full text-center py-8 text-gray-500">
                            Chưa có phòng nào cho loại phòng này
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
