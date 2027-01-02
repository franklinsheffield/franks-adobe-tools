"use strict";
// Core look for the full-window Lab apps (Frank picked "Mix: each where it fits", 2026-12-23): a live
// hollow sphere, the wordmark, our own icons and lit sliders on top of each app's own page.
// Loaded in <head> after core-data.js:  LabCore.start({ code: "LS-11", icons: { openBtn: "open" } })
// Everything is optional decoration: without WebGL the sphere is a plain glass ring and the app works the same.
window.LabCore = (function () {
  const DATA = window.LAB_CORE_DATA, still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let app = null, orbs = [];
  const VERT = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FRAG = `#version 300 es
precision highp float;
uniform vec2 res; uniform float t; uniform int mode; uniform vec3 A, B; out vec4 o;
float h1(float n){return fract(sin(n*91.345)*47453.5);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return no(p)*.55+no(p*2.1+7.)*.3+no(p*4.3+3.)*.15;}
mat2 ro(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}

uniform vec2 rot; uniform float calm;
vec2 pat(vec3 p){
  float la=asin(clamp(p.y,-1.,1.)),lo=atan(p.x,p.z);vec2 q=vec2(lo,la);float cl=cos(la);
  if(mode==0){vec2 g=vec2(max(3.,floor(18.*cl)),10.);float r=floor((la+1.5708)/3.1416*11.);float n=max(3.,floor(22.*cos((r+.5)/11.*3.1416-1.5708)));vec2 f=vec2(fract((lo/6.2832+.5)*n),fract((la+1.5708)/3.1416*11.))-.5;float s=.12+.32*(.5-.5*p.y);return vec2(smoothstep(s,s-.12,length(f)),.5+.5*p.y);}
  if(mode==1){float w=sin(la*9.+sin(lo*2.+la*3.)*1.6);return vec2(pow(.5+.5*w,3.),.5+.5*sin(la*4.5+lo));}
  if(mode==2){float e=la*7.+fb(p.xz*2.+4.)*3.4;return vec2(smoothstep(.78,1.,sin(e*3.1416)*.5+.5),.5+.5*p.y);}
  if(mode==3){return vec2(exp(-la*la*38.)*1.2+.25*pow(.5+.5*sin(lo*8.),14.)*cl,.5+.5*sin(lo));}
  if(mode==4){vec2 g=vec2(12.,8.);vec2 u=vec2((lo/6.2832+.5)*g.x,(la/3.1416+.5)*g.y);float r=h2(floor(u));vec2 f=abs(fract(u)-.5);return vec2(step(.45,r)*step(max(f.x,f.y),.42)*(.35+r*.6),step(.75,r)<.5?1.:0.);}
  if(mode==5){return vec2(smoothstep(.25,.75,.5+.5*sin(p.y*34.)),.5+.5*sin(lo*1.+p.y*2.));}
  if(mode==6){vec3 a=abs(p);vec2 u=a.x>a.y&&a.x>a.z?p.yz/a.x:a.y>a.z?p.xz/a.y:p.xy/a.z;vec2 f=abs(fract(u*1.5+.5)-.5);float e=smoothstep(.36,.42,max(f.x,f.y));return vec2(1.-e>.5?.32:.95*step(max(f.x,f.y),.46),e);}
  if(mode==7){float a=smoothstep(.94,1.,abs(cos(lo*4.))),b=smoothstep(.95,1.,abs(cos(la*4.)));return vec2(max(a,b)*.7+a*b*2.,a>b?1.:0.);}
  if(mode==8){float w=no(vec2(lo*1.6+la*2.,la*13.));return vec2(smoothstep(.45,.9,w),no(vec2(lo,la*3.)));}
  if(mode==9){float g=fb(vec2(lo*2.4,1.))*.75-.35;float r=abs(p.y-g);return vec2(smoothstep(.045,.0,r)*1.2+(p.y<g?smoothstep(.8,1.,sin((p.y-g)*46.))*.55:.0),p.y<g?0.:1.);}
  if(mode==10){vec2 u=vec2(lo*4.,la*5.);float r=h2(floor(u)+floor(t*.6));vec2 f=fract(u);return vec2(r<.35?step(abs(f.y-.5),.09)*step(abs(f.x-.5),.3):r<.65?step(abs(f.x-.5),.08)*step(abs(f.y-.5),.32):r<.85?step(length(f-.5),.13):0.,r);}
  if(mode==11){float d=length(p.xy*vec2(1.,.8))+no(p.xy*2.5)*.14;return vec2(smoothstep(.3,.8,sin(d*30.)),.5+.5*p.y);}
  if(mode==12){vec2 u=vec2(lo*4.8,la*5.);float a=length(fract(u)-.5),b=length(fract(u+vec2(.34,.3))-.5);return vec2(max(step(a,.3),step(b,.24)*.9),a<.3?1.:0.);}
  if(mode==13){float r=floor(la*9.);float w=no(vec2(lo*1.4+h1(r)*30.+t*.1,r));return vec2(step(.52,w)*.9,h1(r+3.));}
  if(mode==14){vec2 u=vec2(lo*3.2,la*6.);u.x+=step(1.,mod(u.y,2.))*.5;vec2 f=abs(fract(u)-.5);return vec2(max(f.x,f.y)<.43?.45+.3*h2(floor(u)):0.,h2(floor(u)+2.));}
  if(mode==15){vec2 u=vec2(lo*2.55,la*3.2);u.x+=u.y*.5;vec2 f=fract(u);float d=min(min(f.x,f.y),abs(1.-f.x-f.y)*.7);return vec2(smoothstep(.055,.0,d),step(min(f.x,f.y),abs(1.-f.x-f.y)*.7));}
  if(mode==16){float s=sin(lo*3.+la*7.);float st=step(.965,h2(floor(q*14.)));return vec2(smoothstep(.72,1.,s)+st*1.5,st+.5*p.y);}
  if(mode==17){return vec2(pow(.5+.5*sin(lo*11.+sin(la*3.)*.6),2.5),step(0.,p.y-.05*sin(lo*11.)));}
  if(mode==18){return vec2(abs(lo)<.05?1.2:.32+.3*step(0.,lo)*step(.5,fract(la*5.)),step(0.,lo));}
  float w=sin(lo*5.+la*8.);return vec2(smoothstep(-.12,.12,w)*.9,.5+.5*p.y);
}
void main(){
  vec2 q=(gl_FragCoord.xy/res*2.-1.)*1.12;float r2=dot(q,q);float aa=2.2/min(res.x,res.y);float r=sqrt(r2);
  vec3 c=vec3(0);float a=0.;
  float hal=exp(-max(r-1.,0.)*26.)*step(1.,r)*.55;vec3 rim=mix(B,A,smoothstep(-.8,.8,q.y*.8-q.x*.5));
  if(r<1.){
    float z=sqrt(1.-r2);vec3 n=vec3(q,z),b=vec3(q,-z);
    mat2 ry=ro(rot.x),rx=ro(rot.y);vec3 f=n,g=b;f.yz=rx*f.yz;f.xz=ry*f.xz;g.yz=rx*g.yz;g.xz=ry*g.xz;
    vec2 pf=pat(f),pb=pat(g);float ed=smoothstep(0.,.28,z);
    c+=mix(B,A,clamp(pb.y,0.,1.))*pb.x*.2*ed*calm;
    c+=mix(B,A,clamp(pf.y,0.,1.))*pf.x*(.3+.55*pow(1.-z,1.2))*ed*calm;
    float fr=pow(1.-z,3.2);c+=rim*fr*1.5+vec3(1)*pow(1.-z,14.)*.7;
    c+=B*pow(max(dot(n,normalize(vec3(.35,-.85,.2))),0.),5.)*.55;
    vec2 s=q-vec2(-.26,.5);float wn=smoothstep(.86,.82,length(q))*smoothstep(.93,.98,length(q-vec2(.16,-.32)))*smoothstep(.0,.5,q.y)*smoothstep(.55,.0,q.x);c+=vec3(1)*wn*.2;
    c+=vec3(1)*exp(-dot(s,s)*90.)*.5;
    a=max(.62,min(1.,max(c.r,max(c.g,c.b))));a*=smoothstep(1.,1.-aa,r);c*=smoothstep(1.,1.-aa,r);
  } else {c=rim*hal;a=hal*.8;}
  o=vec4(min(c,vec3(1)),min(1.,max(a,max(c.r,max(c.g,c.b)))));o.rgb=min(o.rgb,o.aaa);
}`;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // ---------- the hollow sphere ----------
  function orb(canvas, size, big) {
    let live = big;
    const ratio = Math.min(2, window.devicePixelRatio || 1); canvas.width = canvas.height = Math.round(size * ratio); canvas.className = "lc-orb"; canvas.style.width = canvas.style.height = size + "px"; canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl) { canvas.classList.add("plain"); return null; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { canvas.classList.add("plain"); return null; }
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    // no graphics card: the sphere stays still, so it never slows the picture down
    const info = gl.getExtension("WEBGL_debug_renderer_info"); if (live && info && /swiftshader|llvmpipe|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) live = false;
    const at = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = (n) => gl.getUniformLocation(pr, n), o = { canvas, head: !big, live, turn: 0.6, tilt: -0.28, slow: 0, dead: false };
    canvas.addEventListener("webglcontextlost", () => { o.dead = true; canvas.classList.add("plain"); });
    o.draw = (time) => {
      if (o.dead || !app) return;
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(u("res"), canvas.width, canvas.height); gl.uniform1f(u("t"), time); gl.uniform1i(u("mode"), app.mode);
      gl.uniform3fv(u("A"), rgb(app.lead).map((v) => v / 255)); gl.uniform3fv(u("B"), rgb(app.second).map((v) => v / 255));
      gl.uniform2f(u("rot"), o.turn, o.tilt); gl.uniform1f(u("calm"), big ? 1 : 1.25); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    orbs.push(o); o.draw(1); return o;
  }
  // the big sphere turns slowly while it can be seen; the header one follows the pointer. Slow computers get a still one.
  let last = 0, asked = false;
  function frame(now) {
    const gap = now - last;
    if (gap >= 32) {
      last = now;
      for (const o of orbs) {
        if (!o.live || o.dead || !o.canvas.offsetParent) continue;
        o.slow = gap > 90 && gap < 1000 ? o.slow + 1 : Math.max(0, o.slow - 1);
        if (o.slow > 12) { o.live = false; continue; }
        o.turn += 0.008; o.draw(now / 1000);
      }
    }
    asked = false; wake();
  }
  function wake() { if (asked || still || document.hidden || !document.hasFocus() || !orbs.some((o) => o.live && !o.dead && o.canvas.offsetParent)) return; asked = true; requestAnimationFrame(frame); }
  let moved = 0;
  function follow(e) {
    if (still || e.timeStamp - moved < 32) return; moved = e.timeStamp;
    const head = orbs.find((o) => o.head); if (!head || head.dead) return;
    head.turn = 0.6 + (e.clientX / innerWidth - 0.5) * 2.4; head.tilt = -0.28 + (e.clientY / innerHeight - 0.5) * 0.9; head.draw(1);
  }

  // ---------- Flight Deck: the jog dial, one frame per 6 degrees ----------
  // jog(box, { frame(), count(), fps(), seek(n), hold() }) returns paint(), to call whenever the shown frame changes
  function jog(box, o) {
    const arcAt = (a) => { const q = a * Math.PI / 180; return (50 + 48 * Math.sin(q)).toFixed(2) + " " + (50 - 48 * Math.cos(q)).toFixed(2); };
    const ring = (n, a, b) => { let d = ""; for (let i = 0; i < n; i++) { const q = i / n * 2 * Math.PI, x = Math.sin(q), y = Math.cos(q); d += "M" + (50 + a * x).toFixed(1) + " " + (50 - a * y).toFixed(1) + "L" + (50 + b * x).toFixed(1) + " " + (50 - b * y).toFixed(1); } return d; };
    box.classList.add("lc-jog"); box.tabIndex = 0; box.setAttribute("role", "slider"); box.setAttribute("aria-label", "Frame"); box.setAttribute("aria-valuemin", "0");
    box.innerHTML = '<canvas></canvas><svg viewBox="0 0 100 100" aria-hidden="true"><g class="rim"><path d="' + ring(60, 40, 45) + '"/><circle cx="50" cy="13" r="4.5"/></g><circle class="track" cx="50" cy="50" r="48"/><circle class="track" cx="50" cy="50" r="37.5"/><path class="lit"/></svg><div class="mid"><b></b><small></small></div>';
    const ball = orb(box.querySelector("canvas"), 104, true), rim = box.querySelector(".rim"), lit = box.querySelector(".lit"), num = box.querySelector("b"), sub = box.querySelector("small");
    if (ball) { ball.live = false; ball.head = false; }
    const angle = (e) => { const r = box.getBoundingClientRect(); return Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180 / Math.PI; };
    let grab = null;
    box.addEventListener("pointerdown", (e) => { if (e.button || !o.count()) return; box.setPointerCapture(e.pointerId); o.hold(); grab = { a: angle(e), f: o.frame() }; });
    box.addEventListener("pointermove", (e) => {
      if (!grab) return; const a = angle(e); let d = a - grab.a; if (d > 180) d -= 360; if (d < -180) d += 360; grab.a = a;
      grab.f = Math.max(0, Math.min(o.count() - 1, grab.f + d / 6)); const f = Math.round(grab.f); if (f !== o.frame()) o.seek(f);
    });
    ["pointerup", "pointercancel"].forEach((n) => box.addEventListener(n, () => { grab = null; }));
    box.addEventListener("keydown", (e) => { const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (!by || !o.count()) return; e.preventDefault(); o.hold(); o.seek(o.frame() + by); });
    const paint = () => {
      const n = o.count(), f = n ? o.frame() : 0, part = n > 1 ? f / (n - 1) : 0, a = Math.min(359.9, part * 360);
      rim.setAttribute("transform", "rotate(" + f * 6 % 360 + " 50 50)"); lit.setAttribute("d", part ? "M50 2A48 48 0 " + (a > 180 ? 1 : 0) + " 1 " + arcAt(a) : "");
      num.textContent = f; sub.textContent = n ? (f / (o.fps() || 25)).toFixed(2) + " s" : "frame";
      box.setAttribute("aria-valuemax", Math.max(0, n - 1)); box.setAttribute("aria-valuenow", f);
      if (ball) { ball.turn = f * 0.1; ball.draw(1); }
    };
    paint(); return paint;
  }

  // ---------- lit sliders: --p says how far the light reaches ----------
  const VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  function tube(r) { const lo = r.min === "" ? 0 : +r.min, hi = r.max === "" ? 100 : +r.max; r.style.setProperty("--p", (hi > lo ? Math.max(0, Math.min(1, (VALUE.get.call(r) - lo) / (hi - lo))) * 100 : 0).toFixed(2) + "%"); }
  // the apps set slider values from code too (looks, undo): keep the light right without touching their code
  function watchSliders() {
    Object.defineProperty(HTMLInputElement.prototype, "value", { configurable: true, enumerable: VALUE.enumerable, get: VALUE.get, set(v) { VALUE.set.call(this, v); if (this.type === "range") tube(this); } });
    document.addEventListener("input", (e) => { if (e.target.type === "range") tube(e.target); }, true);
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.matches("input[type=range]")) tube(n); n.querySelectorAll("input[type=range]").forEach(tube); history(n); })))
      .observe(document.body, { childList: true, subtree: true });
    document.querySelectorAll("input[type=range]").forEach(tube);
  }

  // ---------- icons: a mask in front of the button's own words, so code that changes the words keeps working ----------
  function iconRules() {
    return Object.keys(DATA.icons).map((n) => {
      const i = DATA.icons[n], b = i.b, dot = (c) => (b ? '<circle cx="' + b[0] + '" cy="' + b[1] + '" r="' + (b[2] || 2) + '" stroke="none" fill="' + c + '"/>' : "");
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + i.d + (i.x || "") + dot("#fff") + "</svg>";
      const at = (v) => (v / 24 * 100).toFixed(1) + "%";
      return '[data-lc="' + n + '"]::before{-webkit-mask:url("data:image/svg+xml,' + encodeURIComponent(svg) + '") center/contain no-repeat;background:' + (b ? "radial-gradient(circle at " + at(b[0]) + " " + at(b[1]) + ",var(--second) 0 " + at((b[2] || 2) + 0.2) + ",currentColor " + at((b[2] || 2) + 0.7) + ")" : "currentColor") + "}";
    }).join("\n");
  }

  // undo and redo are made by the shared history code, so they have no fixed id
  function history(root) { root.querySelectorAll(".history button").forEach((b) => { const n = b.textContent.trim().toLowerCase(); if (n === "undo" || n === "redo") b.setAttribute("data-lc", n); }); }

  function wear(code) {
    const a = DATA.apps[code]; if (!a) return; app = a;
    const s = document.documentElement.style, line = (h, al) => "rgba(" + rgb(h).join(",") + "," + al + ")";
    s.setProperty("--lead", a.lead); s.setProperty("--second", a.second);
    s.setProperty("--lead-line", line(a.lead, 0.55)); s.setProperty("--lead-haze", line(a.lead, 0.2)); s.setProperty("--second-line", line(a.second, 0.5)); s.setProperty("--second-haze", line(a.second, 0.15));
    orbs.forEach((o) => o.draw(1));
  }
  function start(o) {
    const rules = document.createElement("style"); rules.textContent = iconRules(); document.head.appendChild(rules);
    wear(o.code);
    const ready = () => {
      document.body.classList.add("core"); if (o.deck) document.body.classList.add("deck");
      Object.keys(o.icons || {}).forEach((id) => { const b = document.getElementById(id); if (b) b.setAttribute("data-lc", o.icons[id]); });
      const mark = document.querySelector(".top .mark");
      if (mark) { const c = document.createElement("canvas"); mark.insertBefore(c, mark.firstChild); orb(c, 54, false); }
      const drop = document.querySelector(".stage .drop");
      if (drop) { const h = document.createElement("div"), c = document.createElement("canvas"); h.className = "lc-hero"; h.appendChild(c); drop.insertBefore(h, drop.firstChild); orb(c, 260, true); }
      history(document); watchSliders();
      document.addEventListener("pointermove", follow, { passive: true });
      ["focus", "blur"].forEach((n) => window.addEventListener(n, wake)); document.addEventListener("visibilitychange", wake); wake();
    };
    if (document.body) ready(); else document.addEventListener("DOMContentLoaded", ready);
  }
  return { start, wear, jog };
})();
