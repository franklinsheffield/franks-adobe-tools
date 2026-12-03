# Art cards for the ♟-board-room-games forum, Night Arcade brand (brand-bible.md): Lab Night ground, Neon Cyan headline,
# Halo Magenta accent, Honey Gold seal, Starlight body. Centred composition (Frank 2026-11-30: logos looked off-centre).
# Needs boards/<id>.png (boards.js) and shots/codex-play.png; fonts: Orbitron (OFL), Inter, JetBrains Mono.
from PIL import Image, ImageDraw, ImageFont, ImageChops, ImageFilter
import os, sys
G=[("alchemists-gambit","The Alchemist's Gambit","Chess"),("codexclash","Codex Clash","Flashcards by category"),
("sigil-crossing","Sigil Crossing","Checkers"),("watchers-web","The Watcher's Web","Go"),("essence-wells","Essence Wells","Mancala"),
("pilgrims-road","Pilgrim's Road","Backgammon"),("nine-seals","The Nine Seals","Nine men's morris"),("grimoire-grid","Grimoire Grid","Dots and boxes"),
("hexcraft","Hexcraft","Hex"),("five-pointed","Five Pointed","Five in a row"),("star-pilgrimage","Star Pilgrimage","Chinese checkers"),
("wolf-and-coven","The Wolf and the Coven","Fox and geese"),("passage-of-the-dead","Passage of the Dead","Senet"),("hierophants-escape","The Hierophant's Escape","Hnefatafl")]
ORB="Orbitron.ttf"; INT="/usr/share/fonts/opentype/inter/Inter-Medium.otf"; MONO="/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf"
WATCHER="/mnt/project-files/brand/logo-concepts/watcher/watcher-icon-512.png"
NIGHT,VIOLET,CYAN,MAG,GOLD,STAR=(14,11,26),(42,26,74),(34,229,255),(255,61,184),(242,182,60),(244,241,255)
W,H=1200,630
def orb(size,weight="Black"):
    f=ImageFont.truetype(ORB,size)
    try: f.set_variation_by_name(weight)
    except Exception: pass
    return f
def trim(im):
    im=im.convert("RGB"); bg=Image.new("RGB",im.size,im.getpixel((im.width-1,im.height-1)))
    b=ImageChops.difference(im,bg).convert("L").point(lambda v:255 if v>18 else 0).getbbox(); return im.crop(b) if b else im
def ctext(d,y,t,f,fill): d.text(((W-d.textlength(t,font=f))/2,y),t,font=f,fill=fill)
def glow_text(c,y,t,f,col,r=10):
    lay=Image.new("RGBA",(W,H),(0,0,0,0)); ld=ImageDraw.Draw(lay); x=(W-ld.textlength(t,font=f))/2
    ld.text((x,y),t,font=f,fill=col+(200,)); lay=lay.filter(ImageFilter.GaussianBlur(r))
    c.alpha_composite(lay); ImageDraw.Draw(c).text((x,y),t,font=f,fill=col)
seal=Image.open(WATCHER).convert("RGBA").resize((40,40),Image.LANCZOS)
os.makedirs("cards",exist_ok=True)
for gid,name,classic in G:
    if gid=="codexclash":
        src=Image.open("shots/codex-play.png").convert("RGB"); w,h=src.size; board=src.crop((60,130,int(w*0.81),int(h*0.86)))
    else:
        board=trim(Image.open(f"boards/{gid}.png"))
        if gid=="alchemists-gambit": board=trim(board.crop((0,30,board.width,board.height-30)))
    c=Image.new("RGBA",(W,H),NIGHT+(255,))
    g=Image.new("RGBA",(W,H),(0,0,0,0)); ImageDraw.Draw(g).ellipse((W/2-460,20,W/2+460,520),fill=VIOLET+(255,)); c.alpha_composite(g.filter(ImageFilter.GaussianBlur(110)))
    sl=Image.new("RGBA",(W,H),(0,0,0,0)); sd=ImageDraw.Draw(sl)
    for yy in range(0,H,4): sd.line((0,yy,W,yy),fill=(0,0,0,40))
    c.alpha_composite(sl)
    # header: Watcher seal + label, centred as one group
    d=ImageDraw.Draw(c); fm=ImageFont.truetype(MONO,17); lab="SCIENCE IS MAGIC  ·  THE BOARD ROOM"; tw=d.textlength(lab,font=fm)
    gx=int((W-(40+12+tw))/2); c.alpha_composite(seal,(gx,18)); d.text((gx+52,28),lab,font=fm,fill=CYAN)
    # board, centred
    bw,bh=board.size; s=min(360/bh,760/bw); board=board.resize((int(bw*s),int(bh*s)),Image.LANCZOS)
    x=(W-board.width)//2; y=72+(360-board.height)//2
    sh=Image.new("RGBA",(W,H),(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle((x-4,y-4,x+board.width+4,y+board.height+4),14,fill=CYAN+(110,)); c.alpha_composite(sh.filter(ImageFilter.GaussianBlur(18)))
    c.paste(board,(x,y))
    # title in Neon Cyan, one line, centred
    t=name.upper(); size=58
    while ImageDraw.Draw(c).textlength(t,font=orb(size))>1100: size-=2
    glow_text(c,452+(58-size)//2,t,orb(size),CYAN,12)
    d=ImageDraw.Draw(c); d.rounded_rectangle((W/2-60,532,W/2+60,536),2,fill=MAG)
    sub=f"Classic: {classic}   ·   " + ("Mystical: House powers" if gid!="codexclash" else "House vs House, or study mode")
    ctext(d,552,sub,ImageFont.truetype(INT,26),STAR)
    # gold rule frame
    d.rounded_rectangle((10,10,W-11,H-11),18,outline=GOLD+(255,),width=2)
    c.convert("RGB").save(f"cards/{gid}.jpg",quality=86)
print("ok")
