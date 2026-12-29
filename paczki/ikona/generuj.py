#!/usr/bin/env python3
"""Tworzy ikonę ShipSim: ShipSim.icns (macOS), ShipSim.ico (Windows) i podgląd ShipSim.png.
Uruchamiać na macOS (swift, iconutil), potrzebny Pillow:   python3 paczki/ikona/generuj.py
Wyniki są w repozytorium, więc budowa paczek nie wymaga tego skryptu."""
import math, pathlib, subprocess, tempfile
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
RENDER = '''import AppKit
let a = CommandLine.arguments, n = Int(a[3])!
let img = NSImage(contentsOfFile: a[1])!
let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: n, pixelsHigh: n, bitsPerSample: 8, samplesPerPixel: 4,
  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r)
img.draw(in: NSRect(x: 0, y: 0, width: n, height: n))
try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2]))
'''

def svg(maly, windows):
    """maly: uproszczony rysunek do 16-32 px. windows: kafel bez marginesu, który jest przyjęty na macOS."""
    vb = "100 100 824 824" if windows else "0 0 1024 1024"
    def pt(r, d):
        a = math.radians(d); return 512 + r*math.sin(a), 512 - r*math.cos(a)
    # tarcza kompasu za statkiem
    dial = "" if maly else '<circle cx="512" cy="512" r="338" fill="none" stroke="#fff" stroke-opacity=".30" stroke-width="7"/>' + "".join(
        '<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#fff" stroke-opacity="%s" stroke-width="%d" stroke-linecap="round"/>'
        % (*pt(338, d), *pt(290 if d % 30 == 0 else 314, d), ".75" if d % 30 == 0 else ".4", 12 if d % 30 == 0 else 7)
        for d in range(-100, 101, 10))
    if maly:
        ship = '''
<rect x="482" y="190" width="60" height="140" fill="#fff"/>
<rect x="262" y="300" width="500" height="80" rx="14" fill="#fff"/>
<rect x="332" y="340" width="360" height="170" fill="#fff"/>
<rect x="332" y="392" width="360" height="56" fill="#0b2f55"/>
<path d="M232 480 L512 450 L512 850 L400 800 Q290 680 232 480Z" fill="#ff6a3d"/>
<path d="M792 480 L512 450 L512 850 L624 800 Q734 680 792 480Z" fill="#d63a1e"/>'''
        sea = '<path d="M100 760 Q203 690 306 760 T512 760 T718 760 T924 760 V924 H100Z" fill="#0a3158"/>' \
              '<path d="M100 760 Q203 690 306 760 T512 760 T718 760 T924 760" fill="none" stroke="#fff" stroke-width="44"/>'
    else:
        win = "".join('<rect x="%d" y="372" width="42" height="40" rx="5" fill="#0b2f55"/>' % x for x in range(359, 640, 53))
        ship = f'''
<rect x="503" y="206" width="18" height="130" fill="#fff"/>
<rect x="436" y="232" width="152" height="20" rx="10" fill="#fff"/>
<rect x="462" y="282" width="100" height="16" rx="8" fill="#dbe7f1"/>
<rect x="418" y="318" width="188" height="40" rx="8" fill="#dbe7f1"/>
<path d="M270 350 H754 V392 Q754 404 742 404 H282 Q270 404 270 392Z" fill="#dbe7f1"/>
<rect x="336" y="346" width="352" height="180" rx="12" fill="#fff"/>{win}
<rect x="336" y="436" width="352" height="10" fill="#c3d4e3"/>
<path d="M252 486 Q380 470 512 452 L512 850 L410 810 Q300 690 252 486Z" fill="url(#l)"/>
<path d="M772 486 Q644 470 512 452 L512 850 L614 810 Q724 690 772 486Z" fill="url(#p)"/>
<path d="M252 486 Q380 470 512 452 Q644 470 772 486 L765 514 Q640 498 512 480 Q384 498 259 514Z" fill="#fff"/>
<path d="M392 566 l34 -5 v52 l-24 4Z" fill="#7d1d10"/><path d="M632 566 l-34 -5 v52 l24 4Z" fill="#5f140a"/>'''
        sea = '''<path d="M100 742 Q168 706 237 742 T374 742 T512 742 T650 742 T787 742 T924 742 V924 H100Z" fill="url(#m)"/>
<path d="M100 742 Q168 706 237 742 T374 742 T512 742 T650 742 T787 742 T924 742" fill="none" stroke="#fff" stroke-width="16"/>
<path d="M512 690 Q470 760 330 800 Q440 808 512 776 Q584 808 694 800 Q554 760 512 690Z" fill="#fff"/>
<path d="M190 838 Q240 814 290 838 T390 838 M634 838 Q684 814 734 838 T834 838" fill="none" stroke="#8fd0f5" stroke-opacity=".7" stroke-width="13" stroke-linecap="round"/>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="1024" height="1024">
<defs>
<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d4a86"/><stop offset=".75" stop-color="#3fa9e6"/></linearGradient>
<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#11599a"/><stop offset="1" stop-color="#072a4e"/></linearGradient>
<linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a45"/><stop offset="1" stop-color="#e2452a"/></linearGradient>
<linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dc4526"/><stop offset="1" stop-color="#a82a16"/></linearGradient>
<clipPath id="k"><rect x="100" y="100" width="824" height="824" rx="185"/></clipPath>
</defs>
<g clip-path="url(#k)"><rect x="100" y="100" width="824" height="824" fill="url(#t)"/>{dial}{ship}{sea}</g>
</svg>'''

with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    (tmp/"r.swift").write_text(RENDER)
    subprocess.run(["swiftc", "-o", tmp/"r", tmp/"r.swift"], check=True)
    def png(n, windows):
        s, p = tmp/"i.svg", tmp/"i.png"
        s.write_text(svg(n <= 32, windows))
        subprocess.run([tmp/"r", s, p, str(n * 4 if n <= 256 else n)], check=True)
        im = Image.open(p).convert("RGBA")
        return im.resize((n, n), Image.LANCZOS) if im.width != n else im.copy()
    iset = tmp/"ShipSim.iconset"; iset.mkdir()
    # Bez obrazów 16-64 px: macOS 27 wstawia je w szarą ramkę, a zmniejszony obraz 128 px pokazuje czysto.
    for n in (128, 256, 512):
        png(n, False).save(iset/f"icon_{n}x{n}.png")
        png(2*n, False).save(iset/f"icon_{n}x{n}@2x.png")
    subprocess.run(["iconutil", "-c", "icns", "-o", HERE/"ShipSim.icns", iset], check=True)
    ims = [png(n, True) for n in (256, 128, 64, 48, 40, 32, 24, 20, 16)]
    ims[0].save(HERE/"ShipSim.ico", sizes=[i.size for i in ims], append_images=ims[1:])
    png(1024, False).save(HERE/"ShipSim.png")
