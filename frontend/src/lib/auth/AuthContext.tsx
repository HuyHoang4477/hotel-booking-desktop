"use client";
import {createContext, useCallback, useContext, useEffect, useState, type ReactNode} from "react";
import {refreshSession} from "./session-fetch";
export interface SessionUser {userId: number; email: string; role: "ROLE_GUEST" | "ROLE_STAFF" | "ROLE_ADMIN"; assignedHotelId?: number; fullName?: string; phone?: string | null}
interface AuthContextValue {user: SessionUser | null; loading: boolean; reloadSession: () => Promise<void>; logout: () => Promise<void>}
const AuthContext = createContext<AuthContextValue | undefined>(undefined);
export function AuthProvider({children}: {children: ReactNode}) {
 const [user, setUser] = useState<SessionUser | null>(null);
 const [loading, setLoading] = useState(true);
 const reloadSession = useCallback(async () => {
   try {
     let response = await fetch("/api/auth/me", {cache:"no-store"});
     if (response.status === 401 && await refreshSession()) response = await fetch("/api/auth/me", {cache:"no-store"});
     if (response.ok) setUser(await response.json());
     else if (response.status === 401) setUser(null);
   } catch { /* Keep the current session during a temporary connection failure. */ }
   finally {setLoading(false);}
 }, []);
 useEffect(() => {void reloadSession(); const interval = setInterval(() => void reloadSession(), 60000);
   const focus = () => void reloadSession(); window.addEventListener("focus", focus);
   return () => {clearInterval(interval); window.removeEventListener("focus", focus);};
 }, [reloadSession]);
 const logout = async () => {const response = await fetch("/api/auth/logout", {method:"POST"}); if(response.ok) {setUser(null); window.location.assign("/login");}};
 return <AuthContext.Provider value={{user, loading, reloadSession, logout}}>{children}</AuthContext.Provider>;
}
export function useAuth() {const context = useContext(AuthContext); if (!context) throw new Error("Missing AuthProvider"); return context;}
