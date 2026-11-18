"use client";
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import {bookingApi} from "@/lib/api/endpoints";
import type {BookingResponse} from "@/lib/api/types";
import {useAuth} from "@/lib/auth/AuthContext";
import {BookingStatusBadge} from "@/components/BookingStatusBadge";
export default function MyBookingsPage(){
 const {user,loading:sessionLoading}=useAuth();const [bookings,setBookings]=useState<BookingResponse[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [busy,setBusy]=useState<number|null>(null);
 const load=useCallback(async()=>{if(!user){setLoading(false);return;}setLoading(true);setError("");try{setBookings(await bookingApi.myBookings(""));}catch(error){setError(error instanceof Error?error.message:"Không tải được đặt phòng.");}finally{setLoading(false);}},[user]);
 useEffect(()=>{if(!sessionLoading)void load();},[load,sessionLoading]);
 const cancel=async(booking:BookingResponse)=>{if(!window.confirm("Hủy đơn "+booking.code+"? Việc hủy tuân theo quy định của khách sạn."))return;setBusy(booking.id);setError("");try{await bookingApi.cancel(booking.id,"");await load();}catch(error){setError(error instanceof Error?error.message:"Không thể hủy đơn.");}finally{setBusy(null);}};
 return <div className="desktop-bookings"><div className="home-section-title"><div><p className="eyebrow">HÀNH TRÌNH CỦA BẠN</p><h1>Đặt phòng của tôi</h1></div><button onClick={()=>void load()} className="btn-secondary" disabled={loading}>Làm mới</button></div>
 {!sessionLoading&&!user?<div className="home-empty"><p>Đăng nhập để xem các đặt phòng của bạn.</p><Link href="/login?redirectTo=/desktop/bookings">Đăng nhập</Link></div>:user?.role!=="ROLE_GUEST"&&user?<div className="home-empty">Vui lòng mở danh sách đặt phòng trong không gian lễ tân hoặc quản trị.</div>:loading||sessionLoading?<div className="skeleton h-64 rounded-xl"/>:<>
 {error&&<div className="home-empty" role="alert">{error}</div>}
 {!error&&bookings.length===0?<div className="home-empty"><p>Bạn chưa có đặt phòng nào.</p><Link href="/search">Tìm phòng cho hành trình đầu tiên</Link></div>:<div className="my-booking-list">{bookings.map(booking=><article className="my-booking" key={booking.id}><div className="my-booking-header"><span>{booking.code}</span><BookingStatusBadge status={booking.status}/></div><h2>{booking.hotelName}</h2><p>{booking.roomTypeName}</p><div className="my-booking-meta"><span>Nhận phòng <strong>{booking.checkIn}</strong></span><span>Trả phòng <strong>{booking.checkOut}</strong></span><span>Số khách <strong>{booking.guestCount}</strong></span><span>Tổng tiền <strong>{new Intl.NumberFormat("vi-VN",{style:"currency",currency:"VND"}).format(booking.totalPrice)}</strong></span></div><div className="my-booking-actions"><Link href={"/book/"+booking.id+"/payment"} className="btn-secondary">Chi tiết / thanh toán</Link>{["PENDING_PAYMENT","CONFIRMED"].includes(booking.status)&&<button className="btn-ghost text-red-600" disabled={busy===booking.id} onClick={()=>void cancel(booking)}>{busy===booking.id?"Đang xử lý…":"Hủy đặt phòng"}</button>}</div></article>)}</div>}</>}
 </div>;
}
