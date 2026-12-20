"use client";
export default function ErrorPage({reset}:{error:Error & {digest?:string};reset:()=>void}){
 return <div className="desktop-settings"><p className="eyebrow">LUXHOTEL DESKTOP</p><h1>Chưa thể mở trang này</h1><p className="settings-subtitle">Vui lòng thử tải lại hoặc kiểm tra kết nối với máy chủ.</p><div className="settings-actions mt-6"><button onClick={reset} className="btn-primary">Thử lại</button><a href="/desktop/settings" className="btn-secondary">Cài đặt kết nối</a></div></div>;
}
