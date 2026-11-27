import {NextResponse} from "next/server";
import {API_BASE_URL} from "@/lib/api/client";
export const dynamic = "force-dynamic";
export async function GET(){
 try {const response=await fetch(API_BASE_URL+"/api/hotels",{cache:"no-store",signal:AbortSignal.timeout(10000),redirect:"error"});
 if(!response.ok)throw new Error("Backend unavailable");return NextResponse.json({connected:true});}
 catch{return NextResponse.json({connected:false},{status:503});}
}
