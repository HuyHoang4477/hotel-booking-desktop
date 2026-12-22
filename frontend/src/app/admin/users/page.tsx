"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminUserApi, hotelApi } from "@/lib/api/endpoints";
import type { UserResponse, HotelResponse, CreateStaffRequest } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthContext";

const ROLE_LABELS: Record<string, string> = { ROLE_GUEST: "Khách", ROLE_STAFF: "Nhân viên", ROLE_ADMIN: "Admin" };
const STATUS_BADGE: Record<string, string> = {
    ACTIVE: "badge-success",
    LOCKED: "badge-danger",
    PENDING_VERIFICATION: "badge-warning",
};
const STATUS_LABELS: Record<string, string> = {
    ACTIVE: "Hoạt động",
    LOCKED: "Khóa",
    PENDING_VERIFICATION: "Chờ xác thực",
};

export default function AdminUsersPage() {
    const { user: currentUser } = useAuth();
    const [users, setUsers] = useState<UserResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [filterRole, setFilterRole] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({ fullName: "", email: "", password: "", phone: "", assignedHotelId: 0 });
    const [saving, setSaving] = useState(false);
    const [busyUserId, setBusyUserId] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [modalError, setModalError] = useState("");
    const seqRef = useRef(0);

    const activeHotels = hotels.filter((h) => h.active);

    useEffect(() => {
        let active = true;
        hotelApi
            .list()
            .then((hData) => {
                if (active) setHotels(hData);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    const load = useCallback(async () => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        try {
            const uData = await adminUserApi.list(filterRole || undefined, "");
            if (seq === seqRef.current) setUsers(uData);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không thể tải danh sách người dùng.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [filterRole]);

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

    const handleCreateStaff = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        const fullName = form.fullName.trim();
        const email = form.email.trim();
        const phone = form.phone.trim();
        if (!fullName || !email) {
            setModalError("Họ tên và email không được để trống.");
            return;
        }
        if (form.password.trim().length < 8) {
            setModalError("Mật khẩu phải từ 8 ký tự trở lên.");
            return;
        }
        if (phone && phone.length > 10) {
            setModalError("Số điện thoại tối đa 10 ký tự.");
            return;
        }
        if (!Number.isSafeInteger(form.assignedHotelId) || form.assignedHotelId <= 0) {
            setModalError("Vui lòng chọn khách sạn phụ trách.");
            return;
        }
        setSaving(true);
        setModalError("");
        try {
            const payload: CreateStaffRequest = {
                fullName,
                email,
                password: form.password,
                phone: phone || undefined,
                assignedHotelId: form.assignedHotelId,
            };
            await adminUserApi.createStaff(payload, "");
            setShowForm(false);
            await load();
        } catch (err) {
            setModalError(err instanceof Error ? err.message : "Không thể tạo tài khoản nhân viên.");
        } finally {
            setSaving(false);
        }
    };

    const handleToggleLock = async (target: UserResponse) => {
        if (busyUserId !== null) return;
        if (target.role === "ROLE_ADMIN" && target.status !== "LOCKED") {
            setError("Không thể khóa tài khoản quản trị viên.");
            return;
        }
        if (currentUser && target.id === currentUser.userId && target.status !== "LOCKED") {
            setError("Không thể tự khóa tài khoản đang đăng nhập.");
            return;
        }
        const actionLabel = target.status === "LOCKED" ? "mở khóa" : "khóa";
        if (!window.confirm(`Bạn chắc chắn muốn ${actionLabel} tài khoản ${target.email}?`)) return;
        setBusyUserId(target.id);
        setError("");
        try {
            const updated = await adminUserApi.toggleLock(target.id, "");
            setUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái tài khoản.");
        } finally {
            setBusyUserId(null);
        }
    };

    const handleAssignHotel = async (userId: number, hotelId: number | null) => {
        if (busyUserId !== null) return;
        setBusyUserId(userId);
        setError("");
        try {
            const updated = await adminUserApi.assignHotel(userId, hotelId, "");
            setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật khách sạn phụ trách.");
        } finally {
            setBusyUserId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Người dùng</h1>
                    <p className="mt-1 text-sm text-gray-500">
                        {loading ? "Đang tải…" : `${users.length} người dùng`}
                    </p>
                </div>
                <div className="flex flex-wrap gap-3">
                    <select
                        aria-label="Lọc theo vai trò"
                        className="input !w-auto"
                        value={filterRole}
                        onChange={(e) => setFilterRole(e.target.value)}
                    >
                        <option value="">Tất cả vai trò</option>
                        <option value="ROLE_GUEST">Khách</option>
                        <option value="ROLE_STAFF">Nhân viên</option>
                        <option value="ROLE_ADMIN">Admin</option>
                    </select>
                    <button
                        type="button"
                        disabled={activeHotels.length === 0}
                        onClick={() => {
                            setModalError("");
                            setShowForm(true);
                            setForm({
                                fullName: "",
                                email: "",
                                password: "",
                                phone: "",
                                assignedHotelId: activeHotels[0]?.id ?? 0,
                            });
                        }}
                        className="btn-primary"
                    >
                        + Tạo nhân viên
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
                    aria-labelledby="staff-modal-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
                    onClick={() => {
                        if (!saving) setShowForm(false);
                    }}
                >
                    <div
                        className="card-static max-h-[90vh] w-full max-w-md overflow-y-auto p-6"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 id="staff-modal-title" className="mb-4 text-lg font-semibold">
                            Tạo tài khoản Nhân viên
                        </h2>
                        {modalError && (
                            <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-600">
                                {modalError}
                            </p>
                        )}
                        <form onSubmit={handleCreateStaff} className="space-y-4">
                            <div>
                                <label htmlFor="staff-fullname" className="label">Họ tên *</label>
                                <input
                                    id="staff-fullname"
                                    className="input"
                                    maxLength={150}
                                    value={form.fullName}
                                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="staff-email" className="label">Email *</label>
                                <input
                                    id="staff-email"
                                    type="email"
                                    maxLength={150}
                                    className="input"
                                    value={form.email}
                                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="staff-password" className="label">Mật khẩu *</label>
                                <input
                                    id="staff-password"
                                    type="password"
                                    maxLength={100}
                                    className="input"
                                    value={form.password}
                                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                                    required
                                    minLength={8}
                                />
                            </div>
                            <div>
                                <label htmlFor="staff-phone" className="label">SĐT (tối đa 10 chữ số)</label>
                                <input
                                    id="staff-phone"
                                    type="tel"
                                    maxLength={10}
                                    className="input"
                                    placeholder="0901234567"
                                    value={form.phone}
                                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                                />
                            </div>
                            <div>
                                <label htmlFor="staff-hotel" className="label">Khách sạn phụ trách *</label>
                                <select
                                    id="staff-hotel"
                                    className="input"
                                    value={form.assignedHotelId || ""}
                                    onChange={(e) => setForm({ ...form, assignedHotelId: Number(e.target.value) })}
                                    required
                                >
                                    <option value="" disabled>Chọn khách sạn</option>
                                    {activeHotels.map((h) => (
                                        <option key={h.id} value={h.id}>
                                            {h.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="flex gap-3 pt-2">
                                <button type="submit" disabled={saving} className="btn-primary flex-1">
                                    {saving ? "Đang tạo..." : "Tạo"}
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
                    {[...Array(5)].map((_, i) => (
                        <div key={i} className="h-16 skeleton rounded-lg" />
                    ))}
                </div>
            ) : (
                <div className="card-static overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-100 bg-slate-50">
                            <tr>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">ID</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Họ tên</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Email</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Vai trò</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Trạng thái</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">KS phụ trách</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {users.map((u) => {
                                const isSelf = currentUser?.userId === u.id;
                                const isProtectedAdmin = u.role === "ROLE_ADMIN" && u.status !== "LOCKED";
                                return (
                                    <tr key={u.id} className="transition-colors hover:bg-slate-50/50">
                                        <td className="px-4 py-3 font-mono text-xs text-gray-400">#{u.id}</td>
                                        <td className="px-4 py-3 font-medium text-gray-900">
                                            {u.fullName}
                                            {isSelf && (
                                                <span className="ml-1.5 text-xs font-normal text-gray-500">(Bạn)</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-gray-600">{u.email}</td>
                                        <td className="px-4 py-3 text-center">
                                            <span className="badge badge-info">{ROLE_LABELS[u.role] ?? u.role}</span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span className={`badge ${STATUS_BADGE[u.status] ?? "badge-neutral"}`}>
                                                {STATUS_LABELS[u.status] ?? u.status}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3">
                                            {u.role === "ROLE_STAFF" ? (
                                                <select
                                                    aria-label={`Khách sạn phụ trách cho ${u.fullName}`}
                                                    disabled={busyUserId === u.id}
                                                    className="input !py-1 !text-xs !w-auto"
                                                    value={u.assignedHotelId ?? ""}
                                                    onChange={(e) =>
                                                        void handleAssignHotel(
                                                            u.id,
                                                            e.target.value ? Number(e.target.value) : null
                                                        )
                                                    }
                                                >
                                                    <option value="">— Chưa gán —</option>
                                                    {hotels.map((h) => (
                                                        <option key={h.id} value={h.id}>
                                                            {h.name}{h.active ? "" : " (Tạm đóng)"}
                                                        </option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <span className="text-xs text-gray-400">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right whitespace-nowrap">
                                            {isProtectedAdmin ? (
                                                <span
                                                    className="text-xs text-gray-400"
                                                    title="Tài khoản quản trị viên không thể bị khóa"
                                                >
                                                    Được bảo vệ
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={isSelf || busyUserId !== null}
                                                    title={isSelf ? "Không thể tự khóa tài khoản của bạn" : undefined}
                                                    onClick={() => void handleToggleLock(u)}
                                                    className={`btn-ghost btn-sm ${
                                                        u.status === "LOCKED" ? "!text-emerald-600" : "!text-red-500"
                                                    }`}
                                                >
                                                    {busyUserId === u.id
                                                        ? "Đang xử lý…"
                                                        : u.status === "LOCKED"
                                                            ? "Mở khóa"
                                                            : "Khóa"}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {users.length === 0 && (
                        <div className="py-12 text-center text-gray-500">Không có người dùng phù hợp</div>
                    )}
                </div>
            )}
        </div>
    );
}
