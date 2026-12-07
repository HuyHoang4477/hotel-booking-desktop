"use client";

import { useEffect, useState } from "react";
import { roomApi, roomTypeApi } from "@/lib/api/endpoints";
import type { RoomResponse, RoomTypeResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

const STATUS_COLORS: Record<string, string> = { AVAILABLE: "badge-success", OCCUPIED: "badge-info", CLEANING: "badge-warning", MAINTENANCE: "badge-danger" };
const STATUS_LABELS: Record<string, string> = { AVAILABLE: "Trống", OCCUPIED: "Có khách", CLEANING: "Dọn phòng", MAINTENANCE: "Bảo trì" };

export default function StaffRoomsPage() {
    const { isAdmin, hotelId, hotels, setSelectedHotelId, ready } = useStaffHotel();
    const [roomTypes, setRoomTypes] = useState<RoomTypeResponse[]>([]);
    const [selectedRoomTypeId, setSelectedRoomTypeId] = useState<number | undefined>();
    const [rooms, setRooms] = useState<RoomResponse[]>([]);
    const [loading, setLoading] = useState(false);

    const token = ""; // HttpOnly session is attached by the Next.js API proxy.

    useEffect(() => {
        if (!ready) return;
        if (!hotelId) { setRoomTypes([]); setSelectedRoomTypeId(undefined); setRooms([]); return; }
        let active = true;
        roomTypeApi.list(hotelId).then(data => {
            if (!active) return;
            setRoomTypes(data);
            setSelectedRoomTypeId(data[0]?.id);
        }).catch(() => {});
        return () => { active = false; };
    }, [ready, hotelId]);

    useEffect(() => {
        if (!selectedRoomTypeId) { setRooms([]); return; }
        let active = true;
        setLoading(true);
        roomApi.listByRoomType(selectedRoomTypeId, token)
            .then(data => { if (active) setRooms(data); })
            .catch(() => {})
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [selectedRoomTypeId]);

    const handleStatusChange = async (roomId: number, status: RoomResponse["status"]) => {
        await roomApi.updateStatus(roomId, { status: status }, token);
        if (selectedRoomTypeId) roomApi.listByRoomType(selectedRoomTypeId, token).then(setRooms);
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Quản lý trạng thái Phòng</h1>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
            </div>

            <select className="input !w-auto" value={selectedRoomTypeId ?? ""} onChange={(e) => setSelectedRoomTypeId(Number(e.target.value) || undefined)}>
                <option value="">Chọn loại phòng</option>
                {roomTypes.map(rt => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
            </select>

            {!selectedRoomTypeId ? (
                <div className="card-static p-12 text-center text-gray-400">Chọn loại phòng để xem</div>
            ) : loading ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[...Array(4)].map((_, i) => <div key={i} className="h-28 skeleton rounded-lg" />)}</div>
            ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                    {rooms.map(room => (
                        <div key={room.id} className="card-static p-4">
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-lg font-bold text-navy-900">#{room.roomNumber}</h3>
                                <span className={`badge ${STATUS_COLORS[room.status]}`}>{STATUS_LABELS[room.status]}</span>
                            </div>
                            <p className="text-xs text-gray-500 mb-3">Tầng {room.floor ?? "—"}</p>
                            <select className="input !py-1.5 !text-xs" value={room.status} onChange={(e) => handleStatusChange(room.id, e.target.value as RoomResponse["status"])}>
                                <option value="AVAILABLE">Trống</option>
                                <option value="OCCUPIED">Có khách</option>
                                <option value="CLEANING">Dọn phòng</option>
                                <option value="MAINTENANCE">Bảo trì</option>
                            </select>
                        </div>
                    ))}
                    {rooms.length === 0 && <div className="col-span-full py-8 text-center text-gray-400">Chưa có phòng</div>}
                </div>
            )}
        </div>
    );
}
