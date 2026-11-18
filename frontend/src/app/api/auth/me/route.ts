import {NextResponse} from "next/server";
import {getAccessToken} from "@/lib/auth/session";
import {apiFetch} from "@/lib/api/client";
import {errorResponse} from "@/lib/api/route-helpers";
export const dynamic="force-dynamic";
export async function GET(){
 const accessToken=await getAccessToken();
 if(!accessToken)return NextResponse.json(null,{status:401});
 try{return NextResponse.json(await apiFetch("/api/auth/me",{accessToken}));}catch(error){return errorResponse(error);}
}
