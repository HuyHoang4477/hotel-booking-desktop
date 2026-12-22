"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { refreshSession } from "./session-fetch";

export interface SessionUser {
    userId: number;
    email: string;
    role: "ROLE_GUEST" | "ROLE_STAFF" | "ROLE_ADMIN";
    assignedHotelId?: number;
    fullName?: string;
    phone?: string | null;
}

interface AuthContextValue {
    user: SessionUser | null;
    loading: boolean;
    reloadSession: () => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isSameSessionUser(a: SessionUser | null, b: SessionUser | null): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.userId === b.userId &&
        a.email === b.email &&
        a.role === b.role &&
        a.assignedHotelId === b.assignedHotelId &&
        a.fullName === b.fullName &&
        (a.phone ?? null) === (b.phone ?? null)
    );
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<SessionUser | null>(null);
    const [loading, setLoading] = useState(true);

    const reloadSession = useCallback(async () => {
        try {
            let response = await fetch("/api/auth/me", { cache: "no-store" });
            if (response.status === 401 && await refreshSession()) {
                response = await fetch("/api/auth/me", { cache: "no-store" });
            }
            if (response.ok) {
                const next = (await response.json().catch(() => null)) as SessionUser | null;
                if (next && typeof next.userId === "number") {
                    setUser((prev) => (isSameSessionUser(prev, next) ? prev : next));
                }
            } else if (response.status === 401) {
                setUser((prev) => (prev === null ? prev : null));
            }
        } catch {
            /* Keep the current session during a temporary connection failure. */
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void reloadSession();
        const interval = setInterval(() => void reloadSession(), 60_000);
        const onFocus = () => void reloadSession();
        window.addEventListener("focus", onFocus);
        return () => {
            clearInterval(interval);
            window.removeEventListener("focus", onFocus);
        };
    }, [reloadSession]);

    const logout = useCallback(async () => {
        const response = await fetch("/api/auth/logout", { method: "POST" });
        if (!response.ok) {
            throw new Error("Không thể đăng xuất. Vui lòng thử lại.");
        }
        setUser(null);
        window.location.assign("/login");
    }, []);

    return (
        <AuthContext.Provider value={{ user, loading, reloadSession, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("Missing AuthProvider");
    return context;
}
