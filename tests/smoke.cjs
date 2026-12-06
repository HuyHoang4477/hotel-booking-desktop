"use strict";
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..");
const output=path.join(root,"verification");fs.mkdirSync(output,{recursive:true});
const encode=(value)=>Buffer.from(JSON.stringify(value)).toString("base64url");
const token=(role,type)=>encode({alg:"HS256",typ:"JWT"})+"."+encode({sub:role.toLowerCase()+"@desktop.test",uid:1,role:"ROLE_"+role,hid:1,type,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})+".fixture";
let readiness = "online";
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1");res.setHeader("Content-Type","application/json");
 let data={};for await(const chunk of req)data.raw=(data.raw||"")+chunk;
 try{data=JSON.parse(data.raw||"{}");}catch{data={};}
 const auth=(req.headers.authorization||"").split(" ")[1];let role="GUEST";
 try{role=JSON.parse(Buffer.from(auth.split(".")[1],"base64url")).role.replace("ROLE_","");}catch{}
 const respond=(value)=>res.end(JSON.stringify(value));
 if (url.pathname === "/api/desktop-test/mode" && req.method === "POST") {
   readiness = data.state;
   return respond({ readiness });
 }
 if (url.pathname === "/actuator/health/readiness") {
   if (readiness === "offline") return res.destroy();
   res.statusCode = readiness === "online" ? 200 : 503;
   return respond({ status: readiness === "online" ? "UP" : "DOWN" });
 }
 if(url.pathname==="/api/auth/login"||url.pathname==="/api/auth/refresh"){
   if(data.email)role=data.email.split("@")[0].toUpperCase();
   if(data.refreshToken)try{role=JSON.parse(Buffer.from(data.refreshToken.split(".")[1],"base64url")).role.replace("ROLE_","");}catch{}
   return respond({accessToken:token(role,"ACCESS"),refreshToken:token(role,"REFRESH"),userId:1,email:role.toLowerCase()+"@desktop.test",role:"ROLE_"+role,assignedHotelId:1});
 }
 if(url.pathname==="/api/auth/me")return respond({userId:1,email:role.toLowerCase()+"@desktop.test",role:"ROLE_"+role,assignedHotelId:1});
 if(url.pathname==="/api/hotels")return respond([{id:1,name:"Khách sạn kiểm thử",address:"Dữ liệu chỉ dùng cho kiểm thử desktop",active:true}]);
 if(url.pathname==="/api/admin/dashboard/summary")return respond({totalHotels:1,totalRooms:10,totalUsers:3});
 if(url.pathname==="/api/admin/dashboard/timeline")return respond({hotelId:1,hotelName:"Khách sạn kiểm thử",roomTypes:[]});
 if (url.pathname === "/api/room-types") {
   return respond([{ id: 1, name: "Deluxe", basePricePerNight: 500000 }]);
 }
 if (url.pathname === "/api/bookings/walk-in" && req.method === "POST") {
   if (role !== "STAFF" || data.roomTypeId !== 1 || data.guestEmail !== "guest@desktop.test") {
     res.statusCode = 400;
     return respond({ message: "Invalid walk-in fixture" });
   }
   res.statusCode = 201;
   return respond({ code: "BK-TEST-WALK-IN", status: "CONFIRMED" });
 }
 if (url.pathname === "/api/reports/occupancy" || url.pathname === "/api/reports/revenue") {
   assert.equal(role, "ADMIN");
   const params = Object.fromEntries(url.searchParams);
   const report = { ...params, hotelId: Number(params.hotelId), hotelName: "Khách sạn kiểm thử" };
   if (url.pathname.endsWith("/occupancy")) {
     return respond({ ...report, periods: [{ periodLabel: "2026-11", bookedRoomNights: 10, totalRoomNights: 30, occupancyRatePercent: 33.33 }] });
   }
   const totals = { collected: 1000000, refunded: 800000, net: 200000 };
   return respond({ ...report, totals, periods: [{ periodLabel: "2026-11", amounts: totals }] });
 }
 if(url.pathname==="/api/bookings/me"||url.pathname==="/api/admin/bookings")return respond([]);
 res.statusCode=404;respond({message:"Mock endpoint not found"});
});
server.listen(0,"127.0.0.1",()=>{
 const backendUrl="http://127.0.0.1:"+server.address().port;
 const report=path.join(output,"smoke.json");if(fs.existsSync(report))fs.unlinkSync(report);
 const env={...process.env,HOTEL_API_URL:backendUrl,DESKTOP_SMOKE_REPORT:report,DESKTOP_TEST_USER_DATA:path.join(output,"test-profile")};delete env.ELECTRON_RUN_AS_NODE;
 const packagedIndex = process.argv.indexOf("--packaged");
 const packaged = packagedIndex !== -1;
 const packagedPath = packaged && process.argv[packagedIndex + 1];
 const executable = packaged
   ? path.resolve(packagedPath || path.join(root, "release/win-unpacked/LuxStay Desktop.exe"))
   : require("electron");
 const args = packaged ? [] : [root];
 const child=spawn(executable,args,{env,stdio:"inherit"});
 const timer=setTimeout(()=>{child.kill();console.error("Smoke test timeout");process.exitCode=1;server.close();},90000);
 child.on("error",error=>{clearTimeout(timer);console.error(error);process.exitCode=1;server.close();});
 child.on("exit",code=>{clearTimeout(timer);server.close();try{assert.equal(code,0);const result=JSON.parse(fs.readFileSync(report,"utf8"));assert.equal(result.roles.length,3);assert.equal(result.connectionRecovery,true);console.log(JSON.stringify(result,null,2));}catch(error){console.error(error);process.exitCode=1;}});
});
