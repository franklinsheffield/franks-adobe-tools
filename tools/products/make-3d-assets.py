# Lab Low-Poly 3D Kit Vol. 1: procedural meshes -> .glb + preview renders. All geometry generated here (no scans, no third-party models).
#   python3 tools/products/make-3d-assets.py <out dir>   (needs numpy, trimesh, Pillow)
import numpy as np, trimesh, os, sys
from trimesh.creation import icosphere, cylinder, cone, box
OUT=sys.argv[1]; os.makedirs(OUT+'/models',exist_ok=True); os.makedirs(OUT+'/previews',exist_ok=True)
rng=np.random.default_rng(7)
def h3(p,s):
    p=np.floor(p).astype(np.int64); h=(p[:,0]*73856093)^(p[:,1]*19349663)^(p[:,2]*83492791)^(s*2654435761)
    h=(h^(h>>13))*1274126177; return ((h^(h>>16))&0xffffff)/0xffffff
def vn(p,s=0):
    i=np.floor(p); f=p-i; u=f*f*(3-2*f); r=0
    for dx in (0,1):
        for dy in (0,1):
            for dz in (0,1):
                w=(u[:,0] if dx else 1-u[:,0])*(u[:,1] if dy else 1-u[:,1])*(u[:,2] if dz else 1-u[:,2])
                r=r+w*h3(i+[dx,dy,dz],s)
    return r
def fbm(p,s=0,o=4):
    a,f,r=0.5,1.0,0
    for k in range(o): r=r+a*vn(p*f,s+k); a*=.5; f*=2
    return r
def col(m,c):
    c=np.array(c,dtype=float)
    if c.ndim==1: c=np.tile(c,(len(m.vertices),1))
    m.visual.vertex_colors=np.c_[np.clip(c,0,255),np.full(len(c),255)].astype(np.uint8); return m
def rock(seed,scale=(1,.75,.9),c=(120,116,110)):
    m=icosphere(3); v=m.vertices; n=v/np.linalg.norm(v,axis=1)[:,None]
    d=fbm(v*1.6+seed,seed)*.55+fbm(v*5+seed,seed+9,3)*.18
    m.vertices=n*(0.7+d)[:,None]*scale
    m.vertices[:,1]=np.maximum(m.vertices[:,1],-0.35*scale[1])   # flat-ish base
    t=fbm(m.vertices*3+seed,seed+3,3)[:,None]; return col(m,np.array(c)*(0.75+0.5*t))
def tint(m,c): return col(m,c)
def place(m,t=(0,0,0),r=None,s=None):
    m=m.copy()
    if s is not None: m.apply_scale(s)
    if r is not None: m.apply_transform(trimesh.transformations.rotation_matrix(r[0],r[1]))
    m.apply_translation(t); return m
models={}
# 1 boulder, 2 rock cluster
models['boulder']=rock(1)
models['rock-cluster']=trimesh.util.concatenate([place(rock(2),(0,0,0)),place(rock(3,(1,.6,.8)),(1.2,-.15,.3),s=.6),place(rock(4),(-.9,-.25,.6),s=.45)])
# 3 crystal cluster
parts=[place(rock(5,(1.3,.35,1.1),(70,64,80)),(0,-.1,0))]
for k in range(9):
    h=rng.uniform(.8,2.2); r=rng.uniform(.12,.25); c=np.array([(140,90,255),(92,242,255),(200,120,255)][k%3])
    pr=cylinder(r,h,sections=6); tip=cone(r,r*2.2,sections=6); tip.apply_translation((0,0,h/2))
    cr=tint(trimesh.util.concatenate([pr,tip]),c)
    cr.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0]))
    cr.apply_translation((0,h/2,0))
    ax=rng.normal(size=3); ax[1]=0; ang=rng.uniform(.1,.6)
    cr.apply_transform(trimesh.transformations.rotation_matrix(ang,ax))
    cr.apply_translation((rng.uniform(-.6,.6),0,rng.uniform(-.5,.5))); parts.append(cr)
models['crystal-cluster']=trimesh.util.concatenate(parts)
# 4 low-poly pine
def up(m): m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0])); return m
pine=[tint(place(up(cylinder(.12,1,sections=7)),(0,.5,0)),(92,60,40))]
for i,(r,y) in enumerate([(1.0,.8),(.8,1.5),(.58,2.15),(.36,2.7)]):
    c=up(cone(r,1.1,sections=8)); c.apply_translation((0,y,0)); pine.append(tint(c,(40+i*8,110+i*12,70)))
models['pine-tree']=trimesh.util.concatenate(pine)
# 5 round tree
can=icosphere(2); v=can.vertices; can.vertices=v*(0.9+0.35*fbm(v*2,11))[:,None]*[1.1,.9,1.1]; can.apply_translation((0,2.1,0))
models['round-tree']=trimesh.util.concatenate([tint(place(up(cylinder(.16,1.5,sections=7)),(0,.75,0)),(96,66,44)),col(can,np.array((70,150,80))*(0.8+0.4*fbm(can.vertices*3,4,2))[:,None])])
# 6 stone arch
seg=[]
for k in range(13):
    a=np.pi*k/12; b=box((.55,.5,.7)); b.apply_transform(trimesh.transformations.rotation_matrix(a-np.pi/2,[0,0,1]))
    b.apply_translation((1.4*np.cos(a),1.4*np.sin(a)+1.0,0)); seg.append(tint(b,np.array((150,140,125))*rng.uniform(.85,1.1)))
for x in (-1.4,1.4): p=box((.6,1.0,.75)); p.apply_translation((x,.5,0)); seg.append(tint(p,(135,126,114)))
models['stone-arch']=trimesh.util.concatenate(seg)
# 7 retro CRT TV (generic, unbranded)
tv=[tint(place(box((1.6,1.2,1.3)),(0,.8,0)),(58,50,62)),tint(place(box((1.25,.9,.05)),(0,.85,.66)),(30,200,190)),
    tint(place(box((.25,.9,.04)),(.62,.85,.67)),(40,34,44))]
for i,yy in enumerate((1.05,.85,.65)): tv.append(tint(place(cylinder(.05,.06,sections=12),(.62,yy,.7),r=(np.pi/2,[1,0,0])),(220,200,120)))
for s in (-1,1):
    a=cylinder(.02,1.2,sections=6); a.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0])); a.apply_transform(trimesh.transformations.rotation_matrix(s*.45,[0,0,1])); a.apply_translation((s*.3,1.9,-.1)); tv.append(tint(a,(190,190,200)))
for x in (-.6,.6):
    for z in (-.5,.5): tv.append(tint(place(box((.12,.2,.12)),(x,.1,z)),(30,26,32)))
models['crt-tv']=trimesh.util.concatenate(tv)
# 8 sci-fi crate
cr=[tint(box((1.2,1.2,1.2)),(70,72,84))]
for ax in range(3):
    for s in (-1,1):
        e=[1.24,1.24,1.24]; e[ax]=.04; p=box(e); t=[0,0,0]; t[ax]=s*.62; 
        inner=[.9,.9,.9]; inner[ax]=.06; q=box(inner); q.apply_translation(t); cr.append(tint(q,(92,242,255) if ax==1 else (40,42,52)))
c8=trimesh.util.concatenate(cr); c8.apply_translation((0,.6,0)); models['scifi-crate']=c8
# 9 terrain tile
N=96; xs=np.linspace(-2,2,N); X,Z=np.meshgrid(xs,xs); P=np.c_[X.ravel()*0.7,np.zeros(N*N)+3.3,Z.ravel()*0.7]
H=(fbm(P,21,5)-0.35)*2.2; H=np.maximum(H,0.05)
V=np.c_[X.ravel(),H,Z.ravel()]; F=[]
for j in range(N-1):
    for i in range(N-1):
        a=j*N+i; F+= [[a,a+N,a+1],[a+1,a+N,a+N+1]]
ter=trimesh.Trimesh(V,np.array(F),process=False)
hc=np.interp(H,[0,.06,.4,.9,1.4],[0,0,0,0,0])
C=np.where(H[:,None]<.06,[60,110,170],np.where(H[:,None]<.55,[90,140,70],np.where(H[:,None]<1.0,[120,110,95],[235,235,240])))
models['terrain-tile']=col(ter,C*(0.85+0.3*fbm(V*4,5,2))[:,None])
# 10 floating island
isl=icosphere(3); v=isl.vertices.copy(); v[:,1]=np.where(v[:,1]>0,v[:,1]*.25,v[:,1]*1.6); v=v*(0.85+0.3*fbm(isl.vertices*2.5,31))[:,None]*[1.4,1,1.4]
isl.vertices=v; C=np.where(v[:,1:2]>0.05,[90,170,90],[120,95,75])
models['floating-island']=trimesh.util.concatenate([col(isl,C),place(models['pine-tree'],(.3,.2,0),s=.35),place(rock(8),(-.6,.25,.3),s=.25)])

# ---- Vol. 1 additions (models 11-30) ----
def ring_y(m): return m
def disc(r,h,c,sections=16,y=0): d=up(cylinder(r,h,sections=sections)); d.apply_translation((0,y+h/2,0)); return tint(d,c)
def ybox(e,t,c): b=box(e); b.apply_translation(t); return tint(b,c)
# 11 mushroom
cap=icosphere(2); v=cap.vertices; v[:,1]=np.maximum(v[:,1],0)*.7; cap.vertices=v*[.9,1,.9]; cap.apply_translation((0,1,0))
models['mushroom']=trimesh.util.concatenate([disc(.22,1,(235,225,205),10),tint(cap,(210,50,60))]+[tint(place(icosphere(1),(x,1+.7*np.sqrt(max(0,1-(x*x+z*z)/.81)),z),s=.09),(250,245,235)) for x,z in [(.3,.2),(-.35,.1),(.1,-.45),(-.1,.4),(.45,-.2)]])
# 12 cactus
def arm(x,y,h,s): a=disc(.16,h,(70,150,80),8,y); a.apply_translation((x,0,0)); b=place(up(cylinder(.14,.5*abs(x)/.5,sections=8)),(x/2,y,0),r=(np.pi/2,[0,0,1])); return [a,tint(b,(70,150,80))]
models['cactus']=trimesh.util.concatenate([disc(.26,2.2,(60,140,75),9)]+arm(.5,.9,.8,1)+arm(-.5,1.3,.6,1)+[tint(place(cone(.12,.2,sections=6),(0,2.2,0),r=(-np.pi/2,[1,0,0])),(255,120,170))])
# 13 palm tree
pt=[]
for i in range(8): seg=disc(.16-.008*i,.42,(130+i*4,100,70),7,i*.4); seg.apply_translation((np.sin(i*.25)*.35,0,0)); pt.append(seg)
top=np.array((np.sin(8*.25)*.35,3.2,0))
for k in range(7):
    a=k*2*np.pi/7; leaf=box((1.6,.04,.35)); leaf.apply_translation((.8,0,0)); leaf.apply_transform(trimesh.transformations.rotation_matrix(-.45,[0,0,1]))
    leaf.apply_transform(trimesh.transformations.rotation_matrix(a,[0,1,0])); leaf.apply_translation(top); pt.append(tint(leaf,(60,150+k*6,70)))
models['palm-tree']=trimesh.util.concatenate(pt)
# 14 bush
bu=[]
for k in range(6):
    b=icosphere(2); b.vertices*= (0.9+0.3*fbm(b.vertices*2,50+k))[:,None]; b.apply_scale(rng.uniform(.35,.55)); b.apply_translation((rng.uniform(-.5,.5),.35+rng.uniform(0,.25),rng.uniform(-.4,.4)))
    bu.append(col(b,np.array((60,130,60))*(0.8+0.4*fbm(b.vertices*4,k,2))[:,None]))
models['bush']=trimesh.util.concatenate(bu)
# 15 wooden fence
fe=[ybox((.14,1.1,.1),(x,.55,0),(150,110,70)) for x in (-1,-.5,0,.5,1)]+[ybox((2.3,.1,.05),(0,y,.07),(165,122,80)) for y in (.35,.8)]
models['wooden-fence']=trimesh.util.concatenate(fe)
# 16 barrel
br=up(cylinder(.5,1.2,sections=14)); v=br.vertices; v[:,:2]*=(1+.15*np.cos(v[:,2]/.6*np.pi/2))[:,None]; br.apply_translation((0,.6,0))
models['barrel']=trimesh.util.concatenate([tint(br,(140,95,55))]+[disc(.58,.05,(70,70,76),14,y) for y in (.18,.98)])
# 17 wooden crate
wc=[ybox((1,1,1),(0,.5,0),(170,125,75))]
for ax in (0,2):
    for s in (-1,1):
        t=[0,.5,0]; t[ax]=s*.51; e=[1.04,.12,1.04]; e[ax]=.04
        for y in (.06,.94): tt=list(t); tt[1]=y; wc.append(ybox(e,tt,(120,85,50)))
models['wooden-crate']=trimesh.util.concatenate(wc)
# 18 street lamp
models['street-lamp']=trimesh.util.concatenate([disc(.25,.15,(40,40,46),10),disc(.07,3,(50,50,58),8,.15),ybox((.6,.08,.08),(.25,3.1,0),(50,50,58)),
    tint(place(cone(.22,.3,sections=8),(.5,3.05,0),r=(np.pi/2,[1,0,0])),(40,40,46)),tint(place(icosphere(1),(.5,2.92,0),s=.12),(255,230,150))])
# 19 park bench
bn=[ybox((1.8,.06,.14),(0,.48,z),(160,115,70)) for z in (-.2,0,.2)]+[ybox((1.8,.14,.05),(0,y,-.3),(160,115,70)) for y in (.7,.9)]
bn+=[ybox((.06,.5,.6),(x,.25,0),(40,40,44)) for x in (-.8,.8)]+[ybox((.06,.5,.05),(x,.75,-.3),(40,40,44)) for x in (-.8,.8)]
models['park-bench']=trimesh.util.concatenate(bn)
# 20 rock pillar
rp=rock(40,(.55,2.2,.5),(140,120,105)); rp.apply_translation((0,1.4,0)); models['rock-pillar']=trimesh.util.concatenate([rp,place(rock(41),(.6,.1,.3),s=.4)])
# 21 low-poly mountain
mt=cone(2.2,3,sections=9); mt.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0])); mt=mt.subdivide().subdivide()
v=mt.vertices; v[:,[0,2]]*=(0.8+0.4*fbm(v*1.3,60))[:,None]; mt.vertices=v
C=np.where(v[:,1:2]>1.9,[240,240,245],np.where(v[:,1:2]>.9,[120,112,104],[80,120,70]))
models['mountain']=col(mt,C)
# 22 cloud
cl=[place(icosphere(2),(x,y,z),s=r) for x,y,z,r in [(0,0,0,.7),(.7,-.1,.1,.55),(-.7,-.15,0,.5),(.3,.35,0,.5),(-.3,.3,.1,.45)]]
models['cloud']=tint(trimesh.util.concatenate(cl),(245,245,252))
# 23 campfire
cf=[]
for k in range(5):
    lg=place(up(cylinder(.08,1,sections=6)),(0,0,0),r=(np.pi/2,[0,0,1])); lg.apply_transform(trimesh.transformations.rotation_matrix(k*2*np.pi/5,[0,1,0])); lg.apply_translation((0,.1,0)); cf.append(tint(lg,(110,72,45)))
stone=icosphere(1)
for k in range(10): a=k*2*np.pi/10; st=place(stone,(np.cos(a)*.65,.08,np.sin(a)*.65),s=(.16,.1,.14)); cf.append(tint(st,np.array((110,108,104))*rng.uniform(.8,1.1)))
for i,(h,r,c) in enumerate([(.9,.3,(255,120,30)),(.65,.2,(255,200,60)),(.4,.1,(255,245,180))]): cf.append(tint(place(cone(r,h,sections=7),(0,.1,0),r=(-np.pi/2,[1,0,0])),c))
models['campfire']=trimesh.util.concatenate(cf)
# 24 signpost
models['signpost']=trimesh.util.concatenate([disc(.06,2,(130,95,60),7),ybox((.9,.25,.05),(.35,1.7,.06),(190,150,95)),ybox((.8,.22,.05),(-.3,1.35,.06),(180,140,90))])
# 25 stone well
wl=[]
for k in range(16):
    a=k*2*np.pi/16
    for j in range(3): b=box((.4,.28,.3)); b.apply_transform(trimesh.transformations.rotation_matrix(-a+(j%2)*.2,[0,1,0])); b.apply_translation((np.cos(a+(j%2)*.2)*.8,.14+j*.28,np.sin(a+(j%2)*.2)*.8)); wl.append(tint(b,np.array((150,145,135))*rng.uniform(.85,1.1)))
wl+=[disc(.7,.05,(30,60,90),16,.5),ybox((.1,1.4,.1),(-.8,1.4,0),(110,80,50)),ybox((.1,1.4,.1),(.8,1.4,0),(110,80,50))]
rf=cone(1.3,.7,sections=4); rf.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2,[1,0,0])); rf.apply_translation((0,2.1,0)); wl.append(tint(rf,(150,60,45)))
models['stone-well']=trimesh.util.concatenate(wl)
# 26 tent (triangular prism + door)
V=np.array([[-1,0,-1.3],[1,0,-1.3],[0,1.4,-1.3],[-1,0,1.3],[1,0,1.3],[0,1.4,1.3]],float)
F=np.array([[0,2,1],[3,4,5],[0,3,5],[0,5,2],[1,2,5],[1,5,4],[0,1,4],[0,4,3]])
c0=V.mean(0); F=np.array([f if np.dot(np.cross(V[f[1]]-V[f[0]],V[f[2]]-V[f[0]]),V[f].mean(0)-c0)>0 else f[::-1] for f in F]); tn=trimesh.Trimesh(V,F,process=False)
dr=trimesh.Trimesh(np.array([[-.35,0,1.31],[.35,0,1.31],[0,.95,1.31]]),np.array([[0,1,2]]))
models['tent']=trimesh.util.concatenate([tint(tn,(230,140,50)),tint(dr,(60,40,30))])
# 27 lantern
models['lantern']=trimesh.util.concatenate([disc(.25,.06,(40,40,44),8),ybox((.34,.5,.34),(0,.31,0),(255,210,120)),disc(.27,.06,(40,40,44),8,.56),
    tint(place(cone(.25,.25,sections=8),(0,.62,0),r=(-np.pi/2,[1,0,0])),(40,40,44)),tint(place(trimesh.creation.torus(.1,.02),(0,.95,0),r=(np.pi/2,[1,0,0])),(60,60,66))])
# 28 ringed planet
pl=icosphere(3); t=fbm(pl.vertices*np.array([.5,4,.5])+2,80,3)
ri=trimesh.creation.annulus(1.4,2.2,.02,sections=48); ri.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2,[1,0,0])); ri.apply_transform(trimesh.transformations.rotation_matrix(.35,[0,0,1]))
models['ringed-planet']=trimesh.util.concatenate([col(pl,np.array((200,140,255))*(0.6+0.6*t)[:,None]),tint(ri,(230,210,170))])
# 29 satellite dish
dh=icosphere(3); v=dh.vertices; dh.vertices=np.c_[v[:,0],np.minimum(v[:,1],-.3)*.5,v[:,2]]; dh.apply_transform(trimesh.transformations.rotation_matrix(-.7,[1,0,0])); dh.apply_translation((0,1.6,0))
models['satellite-dish']=trimesh.util.concatenate([disc(.4,.2,(80,80,90),8),disc(.08,1.2,(150,150,160),8,.2),tint(dh,(225,225,232)),tint(place(up(cylinder(.02,.9,sections=6)),(0,1.75,.35),r=(-.7,[1,0,0])),(150,150,160))])
# 30 treasure chest (generic)
ch=[ybox((1.2,.6,.75),(0,.3,0),(140,90,50))]; lid=cylinder(.375,1.2,sections=12); lid.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2,[0,1,0]))
v=lid.vertices; v[:,1]=np.maximum(v[:,1],0); lid.vertices=v; lid.apply_translation((0,.6,0)); ch.append(tint(lid,(150,98,55)))
ch+=[ybox((.08,.62,.78),(x,.31,0),(210,170,60)) for x in (-.45,.45)]+[ybox((.16,.2,.05),(0,.55,.39),(230,190,70))]
models['treasure-chest']=trimesh.util.concatenate(ch)
for k,m in models.items():
    m.export(f'{OUT}/models/lab-{k}.glb')
# --- preview renderer (numpy z-buffer, Lambert + ambient, 512 px)
def render(m,W=512):
    v=m.vertices-m.bounds.mean(0); s=1.0/np.linalg.norm(v,axis=1).max()
    yaw,pitch=np.radians(35),np.radians(-22)
    Ry=np.array([[np.cos(yaw),0,np.sin(yaw)],[0,1,0],[-np.sin(yaw),0,np.cos(yaw)]]); Rx=np.array([[1,0,0],[0,np.cos(pitch),-np.sin(pitch)],[0,np.sin(pitch),np.cos(pitch)]])
    p=(v*s)@Ry.T@Rx.T; f=m.faces; tri=p[f]
    n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]); n/=np.linalg.norm(n,axis=1)[:,None]+1e-9
    L=np.array([-.4,.7,.6]); L/=np.linalg.norm(L); sh=np.clip(np.abs(n@L),0,1)*.75+.3
    vc=np.clip(m.visual.vertex_colors[:,:3].astype(float)[f].mean(1)*sh[:,None],0,255)
    img=np.zeros((W,W,3)); img[:]=[12,10,24]; zb=np.full((W,W),-1e9)
    sc=lambda q:np.c_[(q[:,0]*.9+1)*W/2,(1-q[:,1]*.9-0.0)*W/2]
    for t,c in zip(tri,vc):
        q=sc(t); x0,y0=np.floor(q.min(0)).astype(int); x1,y1=np.ceil(q.max(0)).astype(int)
        x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,W-1),min(y1,W-1)
        if x1<x0 or y1<y0: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        (ax,ay),(bx,by),(cx,cy)=q; d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
        if abs(d)<1e-9: continue
        w0=((by-cy)*(xs-cx)+(cx-bx)*(ys-cy))/d; w1=((cy-ay)*(xs-cx)+(ax-cx)*(ys-cy))/d; w2=1-w0-w1
        ins=(w0>=0)&(w1>=0)&(w2>=0); z=w0*t[0,2]+w1*t[1,2]+w2*t[2,2]
        sub=zb[y0:y1+1,x0:x1+1]; upd=ins&(z>sub); sub[upd]=z[upd]; img[y0:y1+1,x0:x1+1][upd]=c
    return img.astype(np.uint8)
from PIL import Image, ImageDraw, ImageFont
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',18)
tiles=[]
for k,m in models.items():
    im=Image.fromarray(render(m)); im.save(f'{OUT}/previews/lab-{k}.png'); tiles.append((k,im,len(m.faces)))
cols=6; T=260; rows=(len(tiles)+cols-1)//cols; sheet=Image.new('RGB',(cols*(T+10)+10,rows*(T+40)+60),(5,4,12)); d=ImageDraw.Draw(sheet)
d.text((10,14),'Lab Low-Poly 3D Kit Vol. 1 (procedural, fully owned, .glb)',fill=(92,242,255),font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22))
for i,(k,im,nf) in enumerate(tiles):
    x=10+(i%cols)*(T+10); y=55+(i//cols)*(T+40); sheet.paste(im.resize((T,T)),(x,y)); d.text((x,y+T+6),f'{k}  ({nf:,} tris)',fill=(230,230,240),font=F)
sheet.save(f'{OUT}/contact-sheet.jpg',quality=88); print('ok')
