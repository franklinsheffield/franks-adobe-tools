const { chromium } = require('playwright');
const G='/mnt/project-files/games/';
const L=[['alchemists-gambit','/home/user/franks-adobe-tools/apps/oracle-discord/activity/src/gambit/alchemists-gambit.html'],
['sigil-crossing',G+'02-sigil-crossing/sigil-crossing.html'],['watchers-web',G+'03-watchers-web/watchers-web.html'],
['essence-wells',G+'04-essence-wells/essence-wells.html'],['pilgrims-road',G+'05-pilgrims-road/pilgrims-road.html'],
['nine-seals',G+'06-nine-seals/nine-seals.html'],['grimoire-grid',G+'07-grimoire-grid/grimoire-grid.html'],
['hexcraft',G+'08-hexcraft/hexcraft.html'],['five-pointed',G+'09-five-pointed/five-pointed.html'],
['star-pilgrimage',G+'10-star-pilgrimage/star-pilgrimage.html'],['wolf-and-coven',G+'11-wolf-and-coven/wolf-and-coven.html'],
['passage-of-the-dead',G+'12-passage-of-the-dead/passage-of-the-dead.html'],['hierophants-escape',G+'13-hierophants-escape/hierophants-escape.html'],
['codexclash',G+'14-codex-clash/codex-clash.html']];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1400,height:1000},deviceScaleFactor:1});
for(const [id,f] of L){await p.goto('file://'+f);await p.waitForTimeout(1500);
const box=await p.evaluate(()=>{let best=null,ba=0;for(const e of document.querySelectorAll('canvas,svg,[class*=board],[id*=board],[class*=table]')){const r=e.getBoundingClientRect();const a=r.width*r.height;if(r.width>200&&r.height>150&&a>ba&&r.width<1200){ba=a;best={x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,tag:e.tagName+'.'+e.className}}}return best});
console.log(id,JSON.stringify(box));
if(box) await p.screenshot({path:'boards/'+id+'.png',clip:{x:box.x,y:box.y,width:box.width,height:box.height},fullPage:true});}
await b.close();})();
