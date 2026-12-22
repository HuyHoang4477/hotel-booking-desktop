"use client";

import { useEffect, useRef, useState } from "react";
import { roomApi, roomTypeApi } from "@/lib/api/endpoints";
import type { RoomResponse, RoomTypeResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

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

export default function StaffRoomsPage() {
    const { isAdmin, hotelId, hotels, hotelError, setSelectedHotelId, ready } = useStaffHotel();
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [selectedRoomTypeId, setSelectedRoomTypeId] = useState<number | undefined>();
    const [rooms, setRooms] = useState<RoomResponse[]>([]);
    const [loadingRoomTypes, setLoadingRoomTypes] = useState(false);
    const [loadingRooms, setLoadingRooms] = useState(false);
    const [updatingRoomId, setUpdatingRoomId] = useState<number | null>(null);
    const [error, setError] = useState("");
    const roomTypeSeqRef = useRef(0);
    const roomSeqRef = useRef(0);

    useEffect(() => {
        if (!ready) return;
        const seq = ++roomTypeSeqRef.current;
        setRoomTypes([]);
        setSelectedRoomTypeId(undefined);
        setRooms([]);
        setError("");
        if (!hotelId) {
            setLoadingRoomTypes(false);
            return;
        }
        setLoadingRoomTypes(true);
        roomTypeApi
            .list(hotelId)
            .then((data) => {
                if (seq !== roomTypeSeqRef.current) return;
                setRoomTypes(data);
                setSelectedRoomTypeId(data[0]?.id);
            })
            .catch((err) => {
                if (seq === roomTypeSeqRef.current) {
                    setError(err instanceof Error ? err.message : "Không thể tải danh sách loại phòng.");
                }
            })
            .finally(() => {
                if (seq === roomTypeSeqRef.current) setLoadingRoomTypes(false);
            });
        return () => {
            roomTypeSeqRef.current += 1;
        };
    }, [ready, hotelId]);

    useEffect(() => {
        const seq = ++roomSeqRef.current;
        setRooms([]);
        if (!selectedRoomTypeId) {
            setLoadingRooms(false);
            return;
        }
        setLoadingRooms(true);
        setError("");
        roomApi
            .listByRoomType(selectedRoomTypeId, "")
            .then((data) => {
                if (seq === roomSeqRef.current) setRooms(data);
            })
            .catch((err) => {
                if (seq === roomSeqRef.current) {
                    setError(err instanceof Error ? err.message : "Không thể tải danh sách phòng.");
                }
            })
            .finally(() => {
                if (seq === roomSeqRef.current) setLoadingRooms(false);
            });
        return () => {
            roomSeqRef.current += 1;
        };
    }, [selectedRoomTypeId]);

    const handleStatusChange = async (roomId: number, status: RoomResponse["status"]) => {
        if (updatingRoomId !== null) return;
        const targetRoomTypeId = selectedRoomTypeId;
        const seq = roomSeqRef.current;
        setUpdatingRoomId(roomId);
        setError("");
        try {
            const updated = await roomApi.updateStatus(roomId, { status }, "");
            if (seq === roomSeqRef.current && targetRoomTypeId === selectedRoomTypeId) {
                setRooms((prev) => prev.map((r) => (r.id === roomId ? updated : r)));
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái phòng.");
        } finally {
            setUpdatingRoomId(null);
        }
    };

    if (!ready) {
        return (
            <div className="space-y-4" aria-hidden="true">
                {[...Array(3)].map((_, i) => (
                    <div key={i} className="h-24 skeleton rounded-lg" />
                ))}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Quản lý trạng thái Phòng</h1>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
            </div>

            {(error || hotelError) && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error || hotelError}
                </p>
            )}

            {!hotelId ? (
                <div className="card-static p-12 text-center text-gray-500">
                    {isAdmin
                        ? "Chưa có khách sạn đang hoạt động."
                        : "Tài khoản lễ tân chưa được gán khách sạn. Vui lòng liên hệ Admin."}
                </div>
            ) : (
                <>
                    <select
                        aria-label="Chọn loại phòng"
                        className="input !w-auto"
                        disabled={loadingRoomTypes}
                        value={selectedRoomTypeId ?? ""}
                        onChange={(e) => setSelectedRoomTypeId(Number(e.target.value) || undefined)}
                    >
                        <option value="">Chọn loại phòng</option>
                        {roomTypes.map((rt) => (
                            <option key={rt.id} value={rt.id}>
                                {rt.name}
                            </option>
                        ))}
                    </select>

                    {loadingRoomTypes || loadingRooms ? (
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3" aria-hidden="true">
                            {[...Array(4)].map((_, i) => (
                                <div key={i} className="h-28 skeleton rounded-lg" />
                            ))}
                        </div>
                    ) : !selectedRoomTypeId ? (
                        <div className="card-static p-12 text-center text-gray-500">Chọn loại phòng để xem</div>
                    ) : (
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                            {rooms.map((room) => (
                                <div key={room.id} className="card-static p-4">
                                    <div className="flex items-center justify-between mb-2">
                                        <h3 className="text-lg font-bold text-navy-900">#{room.roomNumber}</h3>
                                        <span className={`badge ${STATUS_COLORS[room.status] ?? "badge-neutral"}`}>
                                            {STATUS_LABELS[room.status] ?? room.status}
                                        </span>
                                    </div>
                                    <p className="text-xs text-gray-500 mb-3">Tầng {room.floor ?? "—"}</p>
                                    <select
                                        aria-label={`Trạng thái phòng ${room.roomNumber}`}
                                        disabled={updatingRoomId === room.id}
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
                                </div>
                            ))}
                            {rooms.length === 0 && (
                                <div className="col-span-full py-8 text-center text-gray-500">Chưa có phòng</div>
                            )}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
