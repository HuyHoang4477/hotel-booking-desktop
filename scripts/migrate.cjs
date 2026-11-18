"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../frontend/src");
function walk(dir) {return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):[path.join(dir,entry.name)]);}
for (const file of walk(root).filter(file=>/\.tsx?$/.test(file))) {
 let s=fs.readFileSync(file,"utf8");
 if(s.includes("const cookieStore = cookies()")) s=s.replaceAll("const cookieStore = cookies()","const cookieStore = await cookies()");
 s=s.replaceAll("cookies().get(", "(await cookies()).get(");
 s=s.replace("export function setAuthCookies(", "export async function setAuthCookies(")
    .replace("export function clearAuthCookies(", "export async function clearAuthCookies(")
    .replace("export function readRefreshToken(): string | null", "export async function readRefreshToken(): Promise<string | null>")
    .replace("export function getSession(): SessionUser | null", "export async function getSession(): Promise<SessionUser | null>")
    .replace("export function getAccessToken(): string | null", "export async function getAccessToken(): Promise<string | null>");
 s=s.replace(/= getAccessToken\(\)/g,"= await getAccessToken()").replace(/= readRefreshToken\(\)/g,"= await readRefreshToken()");
 s=s.replace(/^(\s*)(setAuthCookies\([^;]+;|clearAuthCookies\(\);)/gm,"$1await $2");
 s=s.replace('secure: process.env.NODE_ENV === "production"', 'secure: process.env.NODE_ENV === "production" && process.env.DESKTOP_RUNTIME !== "1"');
 if(file.endsWith(path.join("api","backend","[...path]","route.ts"))) {
   s=s.replace('params: { path: string[] }','params: Promise<{ path: string[] }>').replace('params.path.map','(await params).path.map');
 }
 if(file.endsWith(path.join("api","bookings","[id]","route.ts"))) {
   s=s.replaceAll('params: { id: string }','params: Promise<{ id: string }>').replaceAll('params.id','(await params).id');
 }
 if(file.endsWith(path.join("book","[id]","payment","page.tsx"))) {
   s=s.replace('import { useEffect, useState } from "react";','import { use, useEffect, useState } from "react";');
   s=s.replace('params: { id: string }','params: Promise<{ id: string }>').replace('Number(params.id)','Number(use(params).id)');
   s=s.replace('window.location.assign(url.href);','if (window.desktop) await window.desktop.openPayment(url.href);\n            else window.location.assign(url.href);');
 }
 if(file.endsWith(path.join("lib","api","client.ts"))) {
   s='import { sessionFetch } from "@/lib/auth/session-fetch";\n'+s;
   s=s.replace('process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080"', 'process.env.HOTEL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080"');
   s=s.replace('const response = await fetch(url, {','const request = typeof window === "undefined" ? fetch : sessionFetch;\n    const response = await request(url, {');
   s=s.replace('cache: "no-store",','cache: "no-store",\n        signal: rest.signal ?? AbortSignal.timeout(15000),');
 }
 if(file.endsWith(path.join("app","book","page.tsx"))) {
   s='import { sessionFetch } from "@/lib/auth/session-fetch";\n'+s; s=s.replace('fetch("/api/bookings/hold"', 'sessionFetch("/api/bookings/hold"');
   s=s.replace('import { sessionFetch } from "@/lib/auth/session-fetch";\n"use client";','"use client";\nimport { sessionFetch } from "@/lib/auth/session-fetch";');
 }
 if(file.endsWith(path.join("app","login","page.tsx"))) {
   s=s.replace('const redirectTo = searchParams.get("redirectTo") || "/";','const requestedRedirect = searchParams.get("redirectTo") || "";\n    const redirectTo = /^\\/(?!\\/)/.test(requestedRedirect) && !/[\\\\\\x00-\\x20]/.test(requestedRedirect) && !requestedRedirect.includes("%") ? requestedRedirect : "";');
   s=s.replace('await reloadSession();\n            router.push(redirectTo);','const session = await res.json();\n            await reloadSession();\n            const home = session.role === "ROLE_ADMIN" ? "/admin" : session.role === "ROLE_STAFF" ? "/staff" : "/";\n            router.push(redirectTo || home);');
 }
 if(file.endsWith(path.join("app","layout.tsx"))) {
   s=s.replace('title: "LuxStay - Đặt phòng khách sạn cao cấp"','title: "LuxStay Desktop"');
 }
 fs.writeFileSync(file,s);
}
const css=path.join(root,"app/globals.css");
let s=fs.readFileSync(css,"utf8").replace(/@import url\('https:\/\/fonts.googleapis.com[^\n]+\n/,"");
if(!s.includes("/* LuxStay Desktop */")) s+=fs.readFileSync(path.join(__dirname,"desktop.css"),"utf8");
fs.writeFileSync(css,s);
console.log("Desktop UI migrated to Next.js 15.");
