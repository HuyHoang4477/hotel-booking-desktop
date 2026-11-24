"use client";
import Link from "next/link";
import {usePathname, useRouter} from "next/navigation";
import {useCallback, useEffect, useState} from "react";
import {useAuth} from "@/lib/auth/AuthContext";
import {DesktopIcon as Icon} from "./DesktopIcon";
type Item = {href:string; label:string; icon:string};
const guest: Item[] = [
 {href:"/", label:"Khám phá", icon:"home"}, {href:"/hotels", label:"Khách sạn", icon:"hotel"},
 {href:"/search", label:"Tìm phòng", icon:"search"}, {href:"/desktop/assistant", label:"Trợ lý LuxStay", icon:"assistant"}, {href:"/desktop/bookings", label:"Đặt phòng của tôi", icon:"bookings"}];
const staff: Item[] = [
 {href:"/staff",label:"Tổng quan lễ tân",icon:"chart"},{href:"/staff/bookings",label:"Danh sách đặt phòng",icon:"bookings"},
 {href:"/staff/checkin",label:"Nhận / trả phòng",icon:"check"},{href:"/staff/walk-in",label:"Đặt phòng tại quầy",icon:"users"},
 {href:"/staff/rooms",label:"Trạng thái phòng",icon:"room"}];
const admin: Item[] = [
 {href:"/admin",label:"Tổng quan",icon:"chart"},{href:"/admin/bookings",label:"Đặt phòng",icon:"bookings"},
 {href:"/admin/hotels",label:"Khách sạn",icon:"hotel"},{href:"/admin/room-types",label:"Hạng phòng",icon:"room"},
 {href:"/admin/rooms",label:"Danh mục phòng",icon:"room"},{href:"/admin/users",label:"Tài khoản",icon:"users"},
 {href:"/admin/payments",label:"Giao dịch",icon:"payment"},{href:"/admin/reports",label:"Báo cáo",icon:"chart"}];
const titles: Record<string,string> = {"/":"Khám phá kỳ nghỉ","/login":"Đăng nhập","/register":"Tạo tài khoản","/verify-otp":"Xác minh email","/desktop/assistant":"Trợ lý LuxStay","/desktop/settings":"Cài đặt kết nối","/desktop/bookings":"Đặt phòng của tôi","/desktop/profile":"Tài khoản của tôi","/forgot-password":"Quên mật khẩu","/reset-password":"Đặt lại mật khẩu"};
export function DesktopShell({children}:{children:React.ReactNode}) {
 const {user, logout, loading} = useAuth(); const pathname=usePathname(); const router=useRouter();
 const [connected,setConnected]=useState<boolean|null>(null); const [version,setVersion]=useState("0.1.0"); const [notice,setNotice]=useState("");
 const checkConnection=useCallback(async()=>{try {const result=await fetch("/api/desktop/status",{cache:"no-store"}); setConnected(result.ok);} catch {setConnected(false);}},[]);
 useEffect(()=>{void checkConnection(); const interval=setInterval(checkConnection,30000); return ()=>clearInterval(interval);},[checkConnection]);
 useEffect(()=>{void window.desktop?.getInfo().then(info=>setVersion(info.version)).catch(()=>{});},[]);
 useEffect(()=>{const report=(event:Event)=>setNotice(String((event as CustomEvent).detail));window.addEventListener("desktop:api-error",report);return()=>window.removeEventListener("desktop:api-error",report);},[]);
 const isAdmin=user?.role==="ROLE_ADMIN"; const isStaff=user?.role==="ROLE_STAFF";
 const items=[...guest.filter(item=>item.href!=="/desktop/bookings"||(!isAdmin&&!isStaff)),...(isStaff?staff:[]),...(isAdmin?admin:[])];
 const active=items.find(item=>item.href===pathname) || [...items].sort((a,b)=>b.href.length-a.href.length).find(item=>item.href!=="/"&&pathname.startsWith(item.href));
 const title=titles[pathname] || active?.label || (pathname.startsWith("/book")?"Đặt phòng":pathname.startsWith("/hotels/")?"Chi tiết khách sạn":"LuxStay");
 const documentAction=async(kind:"print"|"pdf")=>{
   try {setNotice(""); if(!window.desktop) {window.print();return;} if(kind==="print") {const result=await window.desktop.print(); if(!result.success&&result.message!=="cancelled") setNotice("Chưa in được tài liệu.");}
     else {const result=await window.desktop.savePdf();if(!result.cancelled)setNotice("Đã lưu tài liệu PDF.");}
   }catch {setNotice("Không thể thực hiện. Vui lòng thử lại.");}
 };
 return <div className="desktop-shell">
   <aside className="desktop-sidebar">
     <Link href="/" className="desktop-brand"><span className="desktop-monogram">L</span><span>LuxStay<small>DESKTOP EXPERIENCE</small></span></Link>
     <div className="desktop-workspace"><span className="workspace-dot"/><span>{isAdmin?"Không gian quản trị":isStaff?"Không gian lễ tân":"Không gian của bạn"}</span><span className="workspace-badge">VN</span></div>
     <div className="desktop-nav-label">KHÁM PHÁ & ĐẶT PHÒNG</div>
     <nav aria-label="Điều hướng chính">{items.map((item,index)=><div key={item.href}>{index===guest.filter(item=>item.href!=="/desktop/bookings"||(!isAdmin&&!isStaff)).length&&<div className="desktop-nav-label">VẬN HÀNH KHÁCH SẠN</div>}<Link href={item.href} className={"desktop-nav-item "+(active?.href===item.href?"active":"")} aria-current={active?.href===item.href?"page":undefined}><Icon name={item.icon}/><span>{item.label}</span>{active?.href===item.href&&<span className="nav-active-dot"/>}</Link></div>)}</nav>
     <div className="desktop-sidebar-bottom">
       <div className="desktop-tip"><span className="tip-line"/><p>Một nơi dừng chân.<br/><strong>Nhiều điều đáng nhớ.</strong></p></div>
       {user&&<Link href="/desktop/profile" className={"desktop-nav-item "+(pathname==="/desktop/profile"?"active":"")}><Icon name="users"/><span>Tài khoản của tôi</span></Link>}
       <Link href="/desktop/settings" className={"desktop-nav-item "+(pathname==="/desktop/settings"?"active":"")}><Icon name="settings"/><span>Cài đặt kết nối</span></Link>
       <div className="desktop-account"><div className="desktop-avatar">{user?.email.charAt(0).toUpperCase()||"K"}</div><div><strong>{loading?"Đang tải…":user?.email||"Khách ghé thăm"}</strong><small>{isAdmin?"Quản trị viên":isStaff?"Nhân viên khách sạn":user?"Thành viên LuxStay":"Chào mừng đến LuxStay"}</small></div>
         {user?<button onClick={()=>void logout().catch(()=>setNotice("Không thể đăng xuất. Vui lòng thử lại."))} title="Đăng xuất" aria-label="Đăng xuất"><Icon name="logout" size={17}/></button>:<Link href="/login" title="Đăng nhập" aria-label="Đăng nhập"><Icon name="arrow" size={17}/></Link>}
       </div>
     </div>
   </aside>
   <div className="desktop-body">
     <header className="desktop-header"><div className="desktop-breadcrumb">LuxStay <span>/</span> <strong>{title}</strong></div><div className="desktop-toolbar">
       <button onClick={()=>router.back()} title="Quay lại" aria-label="Quay lại"><Icon name="back" size={18}/></button>
       <button onClick={()=>{router.refresh();void checkConnection();}} title="Làm mới dữ liệu" aria-label="Làm mới dữ liệu"><Icon name="refresh" size={18}/></button>
       <span className="desktop-toolbar-divider"/><button onClick={()=>void documentAction("print")} title="In trang hiện tại" aria-label="In trang hiện tại"><Icon name="print" size={18}/></button>
       <button onClick={()=>void documentAction("pdf")} className="desktop-pdf">Lưu PDF</button>
     </div></header>
     {connected===false&&<div className="desktop-offline" role="status"><span>Chưa kết nối được máy chủ. Hãy kiểm tra backend và đường truyền.</span><button onClick={()=>void checkConnection()}>Thử lại</button><Link href="/desktop/settings">Cài đặt</Link></div>}
     {notice&&<div className="desktop-notice" role="status">{notice}<button onClick={()=>setNotice("")} aria-label="Đóng thông báo">×</button></div>}
     <main className="desktop-content">{children}</main>
     <footer className="desktop-status"><span><i className={connected?"online":connected===false?"offline":""}/>{connected===null?"Đang kiểm tra kết nối":connected?"Đã kết nối máy chủ":"Máy chủ chưa sẵn sàng"}</span><span>LuxStay Desktop <b>v{version}</b></span></footer>
   </div>
 </div>;
}
