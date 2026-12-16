"""Compose iOS icon editions from the checked-in transparent HoopCheck marks.

Run from any directory with Python + Pillow. App builds copy these PNGs as-is.
"""
from math import sqrt
from pathlib import Path
from PIL import Image, ImageColor, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets"
OUTPUT = ASSETS / "alternate-icons"
S = 1024
# center, edge, rim/accent, use dark official mark, panel direction
PALETTES = {
    "Blackout": ("#272D36", "#06070B", "#4A5367", False, "radial"),
    "Orange": ("#FFD09C", "#FF5A1F", "#B83319", True, "diagonal"),
    "Whiteout": ("#FFFFFF", "#DED9D0", "#C1AFA0", True, "radial"),
    "Gold": ("#FFF2B3", "#9E5E15", "#B98031", True, "gold"),
    "Chrome": ("#F0F6FF", "#6D849D", "#9DAFC3", True, "chrome"),
    "ElectricBlue": ("#265CDD", "#080E3E", "#4294FF", False, "diagonal"),
    "Stealth": ("#27232F", "#030305", "#342B46", False, "stealth"),
    "Court": ("#8A421F", "#2B150E", "#B76D3C", False, "court"),
}
def mix(a,b,t): return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
def plate(center,edge,name):
    a,b=ImageColor.getrgb(center),ImageColor.getrgb(edge)
    n=256; im=Image.new("RGB",(n,n))
    values=[]
    for y in range(n):
        for x in range(n):
            u,v=x/(n-1),y/(n-1)
            distance=sqrt(((u-.42)*1.44)**2+((v-.36)*1.35)**2)
            factor=max(0,min(1,(distance-.13)*1.04))
            if name=="diagonal":factor=.38*factor+.62*(u+v)*.5
            if name=="chrome":factor=.52*factor+.48*abs(v-.36)
            if name=="gold":factor=.77*factor+.23*abs(v-.31)
            if name=="stealth":factor=.6*factor+.4*abs(u-v)
            values.append(mix(a,b,factor))
    im.putdata(values)
    return im.resize((S,S),Image.Resampling.BICUBIC)
def compose(name,settings):
    center,edge,accent,dark,layout=settings
    im=plate(center,edge,layout)
    lines=Image.new("RGBA",im.size)
    d=ImageDraw.Draw(lines)
    c=ImageColor.getrgb(accent)
    if layout=="court":
        for x in range(0,S,71):
            d.line((x,0,x,S),fill=c+(68,),width=2)
        d.rectangle((188,170,836,854),outline=c+(175,),width=3)
        d.ellipse((292,292,732,732),outline=c+(135,),width=3)
        d.line((188,512,836,512),fill=c+(100,),width=3)
    elif layout=="chrome":
        for k,opa in [(99,110),(124,70),(149,44)]:
            d.line((0,k,1024,k+265),fill=c+(opa,),width=3)
        d.line((0,930,1024,590),fill=c+(96,),width=3)
    elif layout=="gold":
        d.arc((90,90,934,934),38,287,fill=c+(154,),width=4)
        d.arc((118,118,906,906),210,413,fill=c+(94,),width=3)
    elif layout=="diagonal":
        d.polygon([(653,-120),(1045,-120),(1045,610),(489,-15)],fill=c+(76,))
        d.line((1048,700,547,100),fill=c+(145,),width=4)
        d.line((19,873,402,1019),fill=c+(114,),width=3)
    elif layout=="stealth":
        d.polygon([(10,0),(446,0),(792,1024),(357,1024)],fill=c+(69,))
        d.line((908,77,771,226),fill=c+(116,),width=3)
    elif name=="Whiteout":
        d.arc((115,115,909,909),17,161,fill=c+(131,),width=3)
        d.arc((115,115,909,909),213,337,fill=c+(131,),width=3)
    else:
        d.arc((110,110,914,914),42,309,fill=c+(128,),width=3)
    im=Image.alpha_composite(im.convert("RGBA"),lines)
    mark=Image.open(ASSETS/("hoopcheck-mark-light.png" if dark else "hoopcheck-mark.png")).convert("RGBA")
    box=mark.getchannel("A").getbbox()
    if not box or box==(0,0,mark.width,mark.height):raise ValueError("A transparent official logo is required")
    mark=mark.crop(box)
    mark.thumbnail((512,512),Image.Resampling.LANCZOS)
    # Both house variants use the original vector proportions. Keep all
    # artwork well inside the iOS corner mask and never put an icon in an icon.
    w=620;mark=mark.resize((w,round(mark.height*w/mark.width)),Image.Resampling.LANCZOS)
    im.alpha_composite(mark,((S-mark.width)//2,(S-mark.height)//2))
    im.convert("RGB").save(OUTPUT/(name+".png"),optimize=True)
if __name__=="__main__":
    OUTPUT.mkdir(exist_ok=True)
    for pair in PALETTES.items():compose(*pair)
