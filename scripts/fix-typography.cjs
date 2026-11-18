"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const edit = (file, transform) => {const target=path.join(root,file);fs.writeFileSync(target,transform(fs.readFileSync(target,"utf8")));};
const replaceDesktopFonts = text => text
 .replaceAll('font-family:"Segoe UI",Arial,sans-serif', 'font-family:var(--font-sans)')
 .replaceAll('font:600 29px Georgia,serif', 'font:600 29px "Noto Serif",serif')
 .replaceAll('font:600 8px "Segoe UI",sans-serif', 'font:600 10px "Noto Sans",sans-serif')
 .replaceAll('font:27px Georgia,serif', 'font:27px "Noto Serif",serif')
 .replaceAll('Georgia,"Times New Roman",serif', '"Noto Serif",serif')
 .replaceAll('Georgia,serif', '"Noto Serif",serif')
 .replace(/letter-spacing:-[\d.]+px/g, "letter-spacing:normal")
 .replace(/font-size:([6-9])px/g, "font-size:10px")
 .replaceAll("font:500 28px", "font:500 28px/1.5")
 .replaceAll('font:25px "Noto Serif"', 'font:25px/1.5 "Noto Serif"')
 .replaceAll('font:32px "Noto Serif"', 'font:32px/1.5 "Noto Serif"')
 .replaceAll('font:22px "Noto Serif"', 'font:22px/1.5 "Noto Serif"')
 .replaceAll('font:15px "Noto Serif"', 'font:15px/1.5 "Noto Serif"')
 .replaceAll('font:44px/1.15', 'font:42px/1.5');
edit("frontend/src/app/globals.css", text => replaceDesktopFonts(text)
 .replace('--font-sans: "Inter", "Segoe UI", sans-serif;', '--font-sans: "Noto Sans", "Segoe UI", Arial, sans-serif;')
 .replace('--font-heading: "Playfair Display", "Times New Roman", Georgia, serif;', '--font-heading: "Noto Serif", "Noto Sans", serif;')
 .replace('font-family: var(--font-sans);', 'font-family: var(--font-sans);\n    font-kerning: normal;\n    line-height: 1.6;'));
edit("scripts/desktop.css", replaceDesktopFonts);
edit("frontend/tailwind.config.js", text => text
 .replace('heading: [\'\"Playfair Display\"\', \'Georgia\', \'serif\']', 'heading: [\'\"Noto Serif\"\', \'serif\']')
 .replace('sans: [\'\"Inter\"\', \'system-ui\', \'-apple-system\', \'sans-serif\']', 'sans: [\'\"Noto Sans\"\', \'\"Segoe UI\"\', \'sans-serif\']'));
edit("frontend/src/app/layout.tsx", text => text.replace('import "./globals.css";', 'import "./fonts.css";\nimport "./globals.css";'));
edit("assets/splash.html", text => text
 .replace("style-src 'unsafe-inline'", "style-src 'unsafe-inline'; font-src 'self'")
 .replace("<style>", '<link rel="stylesheet" href="fonts.css"><style>')
 .replace("style-src 'unsafe-inline'; font-src", "style-src 'self' 'unsafe-inline'; font-src")
 .replace("font-family:Segoe UI,sans-serif", 'font-family:"Noto Sans","Segoe UI",sans-serif')
 .replace("font:42px Georgia,serif", 'font:42px "Noto Serif",serif'));
const file = path.join(root,"package.json");
const pkg=JSON.parse(fs.readFileSync(file,"utf8"));
pkg.scripts["build:frontend"]="node scripts/sync-fonts.cjs && npm --prefix frontend run build && node scripts/prepare.cjs";
fs.writeFileSync(file,JSON.stringify(pkg,null,2)+"\n");
