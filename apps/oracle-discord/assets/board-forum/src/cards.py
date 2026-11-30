# Art cards for the ♟-board-room-games forum (src/board-forum.js). Run boards.js first (Playwright screenshots of each game preview in
# the project files games/NN-*/ folders into boards/), then this to compose 1200x630 cards into cards/. Copy cards/*.jpg up one level.
from PIL import Image, ImageDraw, ImageFont, ImageChops, ImageFilter
import math
G=[("alchemists-gambit","The Alchemist's Gambit","Chess"),("codexclash","Codex Clash","Flashcards by category"),
("sigil-crossing","Sigil Crossing","Checkers"),("watchers-web","The Watcher's Web","Go"),("essence-wells","Essence Wells","Mancala"),
("pilgrims-road","Pilgrim's Road","Backgammon"),("nine-seals","The Nine Seals","Nine men's morris"),("grimoire-grid","Grimoire Grid","Dots and boxes"),
("hexcraft","Hexcraft","Hex"),("five-pointed","Five Pointed","Five in a row"),("star-pilgrimage","Star Pilgrimage","Chinese checkers"),
("wolf-and-coven","The Wolf and the Coven","Fox and geese"),("passage-of-the-dead","Passage of the Dead","Senet"),("hierophants-escape","The Hierophant's Escape","Hnefatafl")]
UN="/mnt/project-files/brand/fonts/UncialAntiqua-Regular.ttf"; INT="/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
import os
if not os.path.exists(INT): INT="/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf"
def trim(im):
    im=im.convert("RGB"); bg=Image.new("RGB",im.size,im.getpixel((im.width-1,im.height-1)))
    d=ImageChops.difference(im,bg).convert("L").point(lambda v:255 if v>18 else 0); b=d.getbbox(); return im.crop(b) if b else im
W,H=1200,630
for gid,name,classic in G:
    if gid=="codexclash":
        src=Image.open("shots/codex-play.png").convert("RGB"); w,h=src.size; board=src.crop((60,130,int(w*0.81),int(h*0.86)))
    else:
        board=trim(Image.open(f"boards/{gid}.png"))
        if gid=="alchemists-gambit": board=board.crop((0,30,board.width,board.height-30)); board=trim(board)
    c=Image.new("RGB",(W,H),"#0E0B1A"); px=c.load()
    # soft violet glow behind board
    glow=Image.new("RGB",(W,H),"#0E0B1A"); gd=ImageDraw.Draw(glow); gd.ellipse((560,-80,1280,720),fill="#2A1A4A"); glow=glow.filter(ImageFilter.GaussianBlur(120)); c=glow
    bw,bh=board.size; s=min(560/bh,600/bw); board=board.resize((int(bw*s),int(bh*s)),Image.LANCZOS)
    x=W-40-board.width; y=(H-board.height)//2
    sh=Image.new("RGBA",(W,H),(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle((x-6,y-6,x+board.width+6,y+board.height+6),18,fill=(242,182,60,90)); sh=sh.filter(ImageFilter.GaussianBlur(16))
    c=Image.alpha_composite(c.convert("RGBA"),sh).convert("RGB"); c.paste(board,(x,y))
    d=ImageDraw.Draw(c); left=56; maxw=x-left-40
    d.text((left,70),"SCIENCE IS MAGIC  ·  THE BOARD ROOM",font=ImageFont.truetype(INT,20),fill="#22E5FF")
    size=72
    while True:
        f=ImageFont.truetype(UN,size); words=name.split(); lines=[]; cur=""
        for wd in words:
            t=(cur+" "+wd).strip()
            if d.textlength(t,font=f)<=maxw: cur=t
            else: lines.append(cur); cur=wd
        lines.append(cur)
        if len(lines)<=3 and all(d.textlength(l,font=f)<=maxw for l in lines): break
        size-=4
    ty=130
    for l in lines: d.text((left,ty),l,font=f,fill="#F2B63C"); ty+=int(size*1.12)
    ty+=18; d.rounded_rectangle((left,ty,left+70,ty+4),2,fill="#FF3DB8"); ty+=28
    fi=ImageFont.truetype(INT,28)
    d.text((left,ty),f"Classic: {classic}",font=fi,fill="#F4F1FF"); ty+=44
    d.text((left,ty),"+ Mystical mode with House powers" if gid!="codexclash" else "House vs House, or study mode",font=ImageFont.truetype(INT,24),fill="#B9B0D9")
    c.save(f"cards/{gid}.jpg",quality=86)
    print(gid,os.path.getsize(f"cards/{gid}.jpg"))
