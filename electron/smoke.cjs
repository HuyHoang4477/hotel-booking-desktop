"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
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
  await waitFor("document.querySelector('.desktop-status').textContent.includes('Đã kết nối máy chủ')");
  for (const [state, label] of [
    ["unavailable", "Máy chủ chưa sẵn sàng"],
    ["offline", "Ngoại tuyến"],
    ["online", "Đã kết nối máy chủ"],
  ]) {
    const result = await evaluate(`fetch('/api/backend/desktop-test/mode', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: ${JSON.stringify(state)} }),
    }).then(response => response.json())`);
    assert.equal(result.readiness, state);
    await evaluate("window.dispatchEvent(new Event('online'))");
    await waitFor(`document.querySelector('.desktop-status').textContent.includes(${JSON.stringify(label)})`);
  }
  report.connectionRecovery = true;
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
    if (role === "STAFF") {
      assert.ok(ui.links.includes("/staff/checkin"));
      await window.loadURL(origin + "/staff/walk-in");
      await waitFor("!!document.querySelector('input[type=email]')");
      await evaluate(`(() => {
        const email = document.querySelector('input[type=email]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(email, 'guest@desktop.test');
        email.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await evaluate("document.querySelector('.desktop-content form').requestSubmit()");
      await waitFor("document.querySelector('.desktop-content [role=status]')?.textContent.includes('BK-TEST-WALK-IN')");
      report.walkInByEmail = true;
    }
    if(role==="ADMIN")assert.ok(ui.links.includes("/admin/users"));
    const refresh = await evaluate("fetch('/api/auth/refresh',{method:'POST'}).then(r=>r.status)");
    assert.equal(refresh,200);
    report.roles.push({role,route,heading:ui.heading,session:true,refresh:true,httpOnly:true});
  }
  await window.loadURL(origin + "/admin/reports");
  await waitFor("document.querySelector('tbody')?.textContent.includes('33,33')");
  await evaluate(`(() => {
    const select = document.querySelector('fieldset select');
    select.value = 'revenue';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor("document.querySelector('tfoot')?.textContent.includes('200.000')");
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "luxstay-report-test-"));
  const csvFile = path.join(directory, "report.csv");
  try {
    const download = new Promise((resolve, reject) => {
      window.webContents.session.once("will-download", (_event, item) => {
        item.setSavePath(csvFile);
        item.once("done", (_done, state) => {
          if (state === "completed") resolve();
          else reject(new Error("CSV download " + state));
        });
      });
    });
    await evaluate("[...document.querySelectorAll('fieldset button')].find(button => button.textContent === 'Xuất CSV').click()");
    await download;
    const csv = await fs.readFile(csvFile, "utf8");
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes('"2026-11",1000000,800000,200000'));
    assert.ok(csv.includes("Khách sạn kiểm thử"));
    report.reportCsv = true;
  } finally {
    await fs.unlink(csvFile).catch(error => { if (error.code !== "ENOENT") throw error; });
    await fs.rmdir(directory);
  }
  const reportPdf = await window.webContents.printToPDF({ pageSize: "A4" });
  assert.ok(reportPdf.length > 1000);
  report.reportPdfBytes = reportPdf.length;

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
