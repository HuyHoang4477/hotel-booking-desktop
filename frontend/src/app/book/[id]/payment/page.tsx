"use client";
import Link from "next/link";
import {use, useCallback, useEffect, useState} from "react";
import {bookingApi,paymentApi} from "@/lib/api/endpoints";
import type {BookingResponse, PaymentResponse} from "@/lib/api/types";
import { RefundSummary } from "@/components/RefundSummary";
import {BookingStatusBadge} from "@/components/BookingStatusBadge";
export default function PaymentPage({params}:{params:Promise<{id:string}>}){
 const id=Number(use(params).id);
 const [booking,setBooking]=useState<BookingResponse|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [now,setNow]=useState(Date.now());const [opened,setOpened]=useState(false);
 const [refunds, setRefunds] = useState<PaymentResponse[]>([]);
 const fetchDetails = useCallback(async () => {
   const data = await bookingApi.get(id, "");
   const payments = ["CANCELLED", "EXPIRED", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(data.status)
     ? await paymentApi.listForBooking(id) : [];
   return { data, refunds: payments.filter(payment => payment.refundStatus) };
 }, [id]);
 const refresh = useCallback(async () => {
   try {
     const details = await fetchDetails();
     setBooking(details.data);
     setRefunds(details.refunds);
     setError("");
   } catch (error) {
     setError(error instanceof Error ? error.message : "Không thể tải đặt phòng.");
   }
 }, [fetchDetails]);
 useEffect(()=>{
   if(!Number.isSafeInteger(id)||id<=0){setError("Mã đặt phòng không hợp lệ");return;}
   let active=true;let timer:ReturnType<typeof setTimeout>|undefined;let running=false;
   const deadline=Date.now()+11*60*1000;
   const load=async()=>{
     if(!active||running)return;running=true;if(timer)clearTimeout(timer);
     try {
       const details = await fetchDetails();
       if (active) {
         setBooking(details.data);
         setRefunds(details.refunds);
         setError("");
         if (details.data.status !== "PENDING_PAYMENT") return;
       }
     }
     catch(error){if(active)setError(error instanceof Error?error.message:"Không thể tải đặt phòng.");}
     finally{running=false;}
     if(active&&Date.now()<deadline)timer=setTimeout(()=>{if(document.visibilityState==="visible")void load();else timer=setTimeout(()=>void load(),15000);},10000);
   };
   const focus=()=>{if(document.visibilityState==="visible"&&Date.now()<deadline)void load();};
   void load();window.addEventListener("focus",focus);document.addEventListener("visibilitychange",focus);
   const clock=setInterval(()=>setNow(Date.now()),1000);
   return()=>{active=false;if(timer)clearTimeout(timer);clearInterval(clock);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus);};
 },[id, fetchDetails]);
 const expired=!!booking?.holdExpiresAt&&Date.parse(booking.holdExpiresAt)<=now;
 const pay=async()=>{setBusy(true);setError("");try{
   const payment=await paymentApi.create(id,"");const url=new URL(payment.paymentUrl);
   if(url.protocol!=="https:"||!["sandbox.vnpayment.vn","pay.vnpay.vn"].includes(url.hostname)||url.username||url.password)throw new Error("Địa chỉ thanh toán không hợp lệ.");
   if(window.desktop){await window.desktop.openPayment(url.href);setOpened(true);}else window.location.assign(url.href);
 }catch(error){setError(error instanceof Error?error.message:"Không thể tạo thanh toán.");}finally{setBusy(false);}};
 return <div className="page-container py-10"><div className="card-static mx-auto max-w-2xl p-8">
   <p className="eyebrow">HÀNH TRÌNH CỦA BẠN</p><h1 className="font-heading text-3xl text-navy-900">Chi tiết đặt phòng</h1>
   {error&&<p role="alert" className="my-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
   {!booking&&!error&&<p className="mt-6 text-gray-500">Đang tải đặt phòng…</p>}
   {booking&&<div className="mt-7 space-y-5">
     <div className="flex items-center justify-between border-b pb-5"><span className="font-mono text-sm">{booking.code}</span><BookingStatusBadge status={booking.status}/></div>
     <div><h2 className="text-xl font-semibold">{booking.hotelName}</h2><p className="mt-2 text-gray-500">{booking.roomTypeName}</p></div>
     <div className="grid grid-cols-3 gap-4 rounded-lg bg-slate-50 p-5 text-sm"><div><p className="text-gray-500">Nhận phòng</p><strong>{booking.checkIn}</strong></div><div><p className="text-gray-500">Trả phòng</p><strong>{booking.checkOut}</strong></div><div><p className="text-gray-500">Số khách</p><strong>{booking.guestCount}</strong></div></div>
     <div className="flex items-center justify-between"><span>Tổng tiền</span><strong className="text-2xl">{new Intl.NumberFormat("vi-VN",{style:"currency",currency:"VND"}).format(booking.totalPrice)}</strong></div>
     {refunds.length > 0 && <div className="space-y-2 rounded-lg bg-slate-50 p-4">
       {refunds.map(payment => <RefundSummary key={payment.id} payment={payment} />)}
     </div>}
     {expired&&booking.status==="PENDING_PAYMENT"&&<p className="text-sm text-amber-700">Thời gian giữ phòng đã hết. Vui lòng tìm phòng và đặt lại.</p>}
     {opened&&booking.status==="PENDING_PAYMENT"&&<p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">VNPay đã mở trong trình duyệt. Sau khi thanh toán, quay lại ứng dụng để xem trạng thái.</p>}
     <div className="flex flex-wrap gap-3">{booking.status==="PENDING_PAYMENT"&&<button className="btn-primary" disabled={busy||expired} onClick={()=>void pay()}>{busy?"Đang xử lý…":"Thanh toán qua VNPay"}</button>}<button className="btn-secondary" onClick={()=>void refresh()}>Cập nhật trạng thái</button><Link href="/desktop/bookings" className="btn-ghost">Đặt phòng của tôi</Link></div>
     <p className="text-xs leading-relaxed text-gray-500">Kết quả chính thức được xác nhận bởi máy chủ sau thông báo IPN từ VNPay. Bạn có thể cập nhật thủ công nếu thông báo về chậm.</p>
   </div>}
 </div></div>;
}
