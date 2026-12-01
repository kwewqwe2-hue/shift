"""Build the offline runtime subset of the approved sprite package."""
import json
import shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps
import math
import sys
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "美术设定" / "动态资产"
EXTRA = ROOT / "美术设定" / "网页增补-蹲伏与弹弓"
OUTPUT = ROOT / "art"

def distant_harbour(source, sheets):
    """Build a single rooted far shoreline from the approved port artwork."""
    port=Image.open(SOURCE/"背景"/"port-unobstructed.png").convert("RGB")
    sea=Image.open(SOURCE/"背景"/"sea.png").convert("RGB")
    far=sea.crop((575,0,1305,887)).resize(port.size,Image.Resampling.NEAREST)
    far.paste(port.crop((0,0,1774,270)),(0,0))
    coast=ImageDraw.Draw(far)
    waterline=592
    def shore_y(x):
        t=max(0,min(1,(x-118)/1314))
        # The approved bay supplies the hill profile. Both headlands taper
        # into the *same* waterline instead of ending at an image rectangle.
        sx=round(770+460*t)
        crest=next((y for y in range(468,590) if sea.getpixel((sx,y))[0]<216),589)
        return waterline-round((10+(590-crest)*.72)*math.sin(math.pi*t)**.82)
    for x in range(118,1433):
        top=shore_y(x)
        if top>=waterline:continue
        coast.line((x,top,x,waterline),fill=(195,195,195))
        inner=round((waterline-top)*(.30+.13*math.sin(x/103)))
        coast.line((x,top+inner,x,waterline),fill=(188,188,188))
        coast.line((x,waterline-2,x,waterline),fill=(177,177,177))
    def piece(id, width, height):
        f=source["assets"]["port."+id]["frames"][0]
        x,y,w,h=f["rect"]
        part=sheets[f["page"]].crop((x,y,x+w,y+h))
        part=part.crop(part.getchannel("A").getbbox()).resize((width,height),Image.Resampling.NEAREST)
        tinted=ImageOps.colorize(part.convert("L"),(165,165,165),(211,211,211)).convert("RGBA")
        tinted.putalpha(part.getchannel("A"))
        return tinted
    # Whole cutouts from the unobstructed port master, composed as one small
    # distant settlement. The stepped gatehouse is complete, down to its arch.
    for x,id,width,wall,roof in [(442,"net",31,14,20),(475,"salt",37,18,23),(511,"inn",44,20,21),
        (568,"guild",46,36,41),(617,"salt",31,17,19),(653,"net",36,15,22),(708,"inn",38,15,16)]:
        foot=waterline-2 if id=="guild" else shore_y(x+width//2)+5
        facade=piece(id+"_interior",width,wall)
        crown=piece(id+"_roof",width+4,roof)
        far.paste(facade,(x,foot-wall),facade)
        far.paste(crown,(x-2,foot-wall-roof+2),crown)
    return far


def visible_root(frame, nominal):
    """Bottom of the painted trunk near its rooted pivot, in local pixels."""
    alpha=frame.getchannel("A")
    cx,cy=nominal
    points=[]
    for x in range(max(0,cx-8),min(frame.width,cx+9)):
        for y in range(min(frame.height-1,cy+9),max(-1,cy-32),-1):
            if alpha.getpixel((x,y))>=64:
                points.append((x+.5,y+1));break
    if not points:
        return list(nominal)
    bottom=max(p[1] for p in points)
    feet=[p[0] for p in points if p[1]>=bottom-1]
    return [round(sum(feet)/len(feet),2),bottom]

STANDING_TREES = (
    "orchard.tree_whole", "orchard.tree_back", "orchard.tree_front",
    "orchard.tree_grow", "orchard.tree_wind", "orchard.tree_burn",
)


def trunk_shifts(tree, nominal):
    """Follow the painted stem between root flare and first major fork."""
    alpha = tree.getchannel("A")
    height = alpha.getbbox()[3] - alpha.getbbox()[1]
    axis = nominal[0]
    bottom = round(visible_root(tree, nominal)[1] - height*.14)
    top = round(bottom - height*.29)
    centres = {}
    previous = axis
    for y in range(bottom, top-1, -1):
        runs = []
        start = None
        for x in range(tree.width+1):
            solid = x < tree.width and alpha.getpixel((x,y)) >= 96
            if solid and start is None:
                start = x
            if not solid and start is not None:
                if x-start >= 2:
                    runs.append((start,x))
                start = None
        if runs:
            lo,hi = min(runs,key=lambda r:(max(r[0]-previous, previous-r[1], 0),
                                           abs((r[0]+r[1])*.5-previous)))
            # A side branch joining this scanline must not drag the axis with it.
            centre = (lo+hi)*.5
            previous += max(-1.25,min(1.25,centre-previous))
        centres[y] = previous
    def shift(y):
        level = max(top,min(bottom,y))
        neighbours = [centres[n] for n in range(max(top,level-1),min(bottom,level+1)+1)]
        return round(axis-median(neighbours))
    # The crown translates as a whole above the fork. Roots keep their spread.
    return [shift(y) for y in range(tree.height)]


def shift_rows(image, offsets):
    out = Image.new("RGBA",image.size)
    for y,dx in enumerate(offsets):
        out.paste(image.crop((0,y,image.width,y+1)),(dx,y))
    return out


def pack_standing_trees(source, originals, sheets, assets):
    # Read every original region before writing a sheet shared by several poses.
    frames = {}
    for key in STANDING_TREES:
        frames[key] = []
        for f in source["assets"][key]["frames"]:
            x,y,w,h = f["rect"]
            frames[key].append(originals[f["page"]].crop((x,y,x+w,y+h)))
    whole = "orchard.tree_whole"
    neutral = source["assets"][whole]
    rest = trunk_shifts(frames[whole][0],neutral["pivot"])
    full = shift_rows(frames[whole][0],rest)
    common_contact = [neutral["pivot"][0],visible_root(full,neutral["pivot"])[1]]
    for key in STANDING_TREES:
        original = source["assets"][key]
        packed = assets[key]
        # Never edit original anchor dictionaries; several layers use the same rig.
        sockets = []
        for i,raw in enumerate(frames[key]):
            anchor = original["anchors"][i]
            nominal = anchor.get("root",original["pivot"])
            separate = key in ("orchard.tree_grow","orchard.tree_wind")
            offsets = trunk_shifts(raw,nominal) if separate else rest
            upright = shift_rows(raw,offsets)
            contact = [nominal[0],visible_root(upright,nominal)[1]] if separate else common_contact
            def moved(p):
                return [p[0]+offsets[max(0,min(len(offsets)-1,round(p[1])))],p[1]]
            adjusted = {name:moved(p) for name,p in anchor.items()}
            adjusted["root"] = contact
            sockets.append(adjusted)
            f = packed["frames"][i]
            x,y,_,_ = f["rect"]
            sheets[f["page"]].paste(upright,(x,y))
            f["rootContact"] = contact
            f["ink"] = list(upright.getchannel("A").getbbox())
        packed["anchors"] = sockets


def write_atlas(images,assets):
    with (OUTPUT/"atlas.js").open("w",encoding="utf-8",newline="\n") as out:
        compact = lambda x: json.dumps(x,ensure_ascii=True,separators=(",",":"))
        out.write('// Generated by tools/pack-art.py from the approved atlas.\n')
        out.write('globalThis.RobberyAtlas={"images":'+compact(images)+',"assets":{\n')
        out.write(",\n".join(compact(k)+":"+compact(v) for k,v in assets.items()))
        out.write('\n}};\nif(typeof module!=="undefined"&&module.exports)module.exports=globalThis.RobberyAtlas;\n')


def update_tree_pages(source):
    # A tree-only art edit does not republish other teams' runtime textures.
    text = (OUTPUT/"atlas.js").read_text(encoding="utf-8")
    packed = json.loads(text.split("globalThis.RobberyAtlas=",1)[1].split(";\nif(",1)[0])
    pages = {f["page"] for key in STANDING_TREES for f in source["assets"][key]["frames"]}
    originals = {k:Image.open(SOURCE/source["pages"][k]["file"]).convert("RGBA") for k in pages}
    sheets = {k:Image.open(OUTPUT/(k+".png")).convert("RGBA") for k in pages}
    pack_standing_trees(source,originals,sheets,packed["assets"])
    for k,image in sheets.items():
        image.save(OUTPUT/(k+".png"))
    write_atlas(packed["images"],packed["assets"])


def main():
    source = json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8-sig"))
    if "--trees-only" in sys.argv[1:]:
        update_tree_pages(source)
        return
    extra=json.loads((EXTRA/"manifest.json").read_text(encoding="utf-8-sig"))
    for key,asset in extra["asset_extensions"].items():
        asset["frames"][0]=source["assets"][key]["frames"][0]
        source["assets"][key]=asset
    source["assets"].update(extra["assets"])
    OUTPUT.mkdir(exist_ok=True)
    images, sheets, assets = {}, {}, {}
    for key,page in {**source["pages"],**extra["pages"]}.items():
        path=(EXTRA if key in extra["pages"] else SOURCE)/page["file"]
        shutil.copyfile(path, OUTPUT / (key + ".png"))
        sheets[key] = Image.open(path).convert("RGBA")
        images[key] = {"file": f"art/{key}.png", "size": list(sheets[key].size)}
    for key, asset in source["assets"].items():
        clean = {k: asset[k] for k in ("size", "count", "duration_ms", "playback", "pivot",
                 "anchors", "attachments", "frames") if k in asset}
        for i,f in enumerate(clean["frames"]):
            x, y, w, h = f["rect"]
            frame = sheets[f["page"]].crop((x, y, x+w, y+h))
            f["ink"] = list(frame.getchannel("A").getbbox() or (0, 0, w, h))
            if key.startswith("orchard.tree_"):
                f["rootContact"]=visible_root(frame,asset["anchors"][i].get("root",asset["pivot"]))
            if key in ("port.flag_calm", "port.flag_wind"):
                # Keep the approved waving outline; the renderer typesets the
                # English shop name on the cloth at the real camera size.
                pixels = frame.load()
                for col in range(w):
                    rows = [r for r in range(h) if pixels[col, r][3] > 0]
                    if not rows:
                        continue
                    for row in rows:
                        alpha = pixels[col, row][3]
                        edge = row == rows[0] or row == rows[-1] or col < f["ink"][0]+2
                        shade = 57 if edge else 209 + (col//6+row//5) % 3 * 5
                        pixels[col, row] = (shade, shade, shade, alpha)
                sheets[f["page"]].paste(frame, (x, y))
        assets[key] = clean
    pack_standing_trees(source,sheets,sheets,assets)
    for key in {f["page"] for id in STANDING_TREES for f in assets[id]["frames"]}:
        sheets[key].save(OUTPUT/(key+".png"))
    sheets["port-01"].save(OUTPUT / "port-01.png")
    for region, source_name in [("orchard","orchard"),("sea","sea"),("port","port-unobstructed")]:
        path = SOURCE / "背景" / (source_name + ".png")
        filename = "bg-" + region + ".png"
        if region=="port":
            distant_harbour(source,sheets).save(OUTPUT / filename)
        else:
            shutil.copyfile(path, OUTPUT / filename)
        with Image.open(path) as im:
            images["bg."+region] = {"file":"art/"+filename,"size":list(im.size)}
    # One script works from file://, a static host, Node, or a native JS VM.
    write_atlas(images,assets)


if __name__ == "__main__":
    main()
