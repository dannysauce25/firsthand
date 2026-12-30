// Renders the icon PNGs from these SVGs: node icons/src/render.cjs (needs Playwright).
// The 128 uses the flea market frog. 48, 32 and 16 are drawn separately, each
// with fewer and bolder shapes than the last, so they stay crisp.
const { chromium } = require("playwright"); const fs=require("fs");
(async()=>{const b=await chromium.launch(); const p=await b.newPage();
for (const [src,size,out] of [["icon-128.svg",128,"icon128.png"],["icon-48.svg",48,"icon48.png"],["icon-32.svg",32,"icon32.png"],["icon-16.svg",16,"icon16.png"]]){
 let svg=fs.readFileSync(__dirname + "/" + src,"utf8").replace(/width="\d+" height="\d+"/,`width="${size}" height="${size}"`);
 svg=svg.replace("frog-128.webp",`data:image/webp;base64,${fs.readFileSync(__dirname+"/frog-128.webp").toString("base64")}`);
 await p.setViewportSize({width:size,height:size});
 await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
 await p.screenshot({path:__dirname + "/../" + out,omitBackground:true,clip:{x:0,y:0,width:size,height:size}});}
await b.close();})();
