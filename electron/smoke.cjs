"use strict";
const assert = require("node:assert/strict");
async function runSmoke(window, origin) {
  const evaluate = (code) => window.webContents.executeJavaScript(code, true);
  const report = await evaluate("(async () => ({title:document.title,bridge:!!window.desktop,nodeExposed:typeof require!=='undefined', info:await window.desktop.getInfo(),health:await fetch('/api/desktop/health').then(r=>r.json())}))()");
  assert.equal(report.bridge,true);assert.equal(report.nodeExposed,false);assert.equal(report.health.status,"ok");
  const direct = await fetch(origin+"/api/desktop/health");
  assert.equal(direct.status,403,"Direct local requests must be blocked");
  report.loopbackProtected=true;
  report.roles=[];
  const waitFor = async (code) => {for(let i=0;i<50;i++){if(await evaluate(code))return;await new Promise(resolve=>setTimeout(resolve,100));}throw new Error("Timed out waiting for page: "+code);};
  await waitFor("document.querySelectorAll('.desktop-nav-item').length > 2");
  for (const [role,route] of [["GUEST","/desktop/bookings"],["STAFF","/staff"],["ADMIN","/admin"]]) {
    const login = await evaluate(`(async()=>{const res=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'${role.toLowerCase()}@desktop.test',password:'Test-only-123!'})});return {status:res.status,body:await res.json()}})()`);
    assert.equal(login.status,200,JSON.stringify(login));assert.equal(login.body.role,"ROLE_"+role);
    const current = await evaluate("(async()=>{const res=await fetch('/api/auth/me');return {status:res.status,body:await res.json(),cookies:document.cookie}})()");
    assert.equal(current.body.role,"ROLE_"+role);assert.equal(current.cookies.includes("hbs_access_token"),false);
    await window.loadURL(origin+route);
    await waitFor("document.querySelector('.desktop-account strong')?.textContent.includes('@desktop.test')");
    await waitFor("!!document.querySelector('.desktop-content h1')?.textContent");
    const ui = await evaluate("({url:location.pathname,heading:document.querySelector('.desktop-content h1')?.textContent,links:[...document.querySelectorAll('.desktop-nav-item')].map(a=>a.getAttribute('href'))})");
    assert.equal(ui.url,route);
    assert.ok(ui.heading);
    if(role==="GUEST"){
      assert.equal(ui.links.includes("/admin"),false);
      await window.loadURL(origin+"/admin");assert.equal(new URL(window.webContents.getURL()).pathname,"/login");
    }
    if(role==="STAFF")assert.ok(ui.links.includes("/staff/checkin"));
    if(role==="ADMIN")assert.ok(ui.links.includes("/admin/users"));
    const refresh = await evaluate("fetch('/api/auth/refresh',{method:'POST'}).then(r=>r.status)");
    assert.equal(refresh,200);
    report.roles.push({role,route,heading:ui.heading,session:true,refresh:true,httpOnly:true});
  }
  await window.loadURL(origin+"/desktop/settings");
  await waitFor("document.querySelector('#backend-url')?.value.length > 0");
  report.settings=await evaluate("({backend:document.querySelector('#backend-url').value})");
  const pdf=await window.webContents.printToPDF({pageSize:"A4"});
  report.pdfBytes=pdf.length;assert.ok(pdf.length>1000);
  await evaluate("fetch('/api/auth/logout',{method:'POST'})");
  const loggedOut=await evaluate("fetch('/api/auth/me').then(r=>r.status)");assert.equal(loggedOut,401);report.logout=true;
  return report;
}
module.exports={runSmoke};
