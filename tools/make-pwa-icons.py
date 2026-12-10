"""
SelfStorm PWA-Symbole aus dem Brand-Kit ableiten.

Quelle ist das offizielle App-Icon `icon-512.png` aus dem Brand-Kit
(Schild zentriert, transparenter Hintergrund, 512x512). Self-Regel:
Symbole immer freigestellt, nie das dunkle Quadrat (avatar-512).
Chrome/Android braucht quadratische 192/512-px-Symbole. Nur die
"maskable"-Variante bekommt den dunklen Marken-Hintergrund (Android
verlangt eine volle Flaeche) und leicht verkleinerten Inhalt, damit
er in der Safe-Zone (innerer 80%-Kreis) bleibt.

Aufruf:
    python tools/make-pwa-icons.py <pfad\\zum\\brand-kit\\logo>

Erzeugt im assets/-Ordner:
    icon-192.png           192x192  (purpose: any)
    icon-512.png           512x512  (purpose: any)
    icon-maskable-512.png  512x512  (purpose: maskable, Inhalt auf ~78 %)
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets")
BG = (8, 12, 17, 255)          # --self-bg-0
MASKABLE_FILL = 0.78           # Inhalt auf ~78 % skalieren -> Safe-Zone (80 %-Kreis)


def main():
    if len(sys.argv) != 2:
        sys.exit("Aufruf: python tools/make-pwa-icons.py <pfad\\zum\\brand-kit\\logo>")
    src = os.path.join(sys.argv[1], "icon-512.png")
    if not os.path.isfile(src):
        sys.exit(f"icon-512.png nicht gefunden unter: {src}")

    icon = Image.open(src).convert("RGBA")
    if icon.size != (512, 512):
        sys.exit(f"icon-512.png ist {icon.size[0]}x{icon.size[1]}, erwartet 512x512")

    # 192 + 512: transparent, unveraendert, nur skaliert
    icon.resize((192, 192), Image.LANCZOS).save(os.path.join(ASSETS, "icon-192.png"))
    icon.save(os.path.join(ASSETS, "icon-512.png"))

    # maskable: gleicher Hintergrund, Inhalt verkleinert in die Safe-Zone
    inner = int(512 * MASKABLE_FILL)
    mask = Image.new("RGBA", (512, 512), BG)
    off = (512 - inner) // 2
    mask.alpha_composite(icon.resize((inner, inner), Image.LANCZOS), (off, off))
    mask.save(os.path.join(ASSETS, "icon-maskable-512.png"))

    for name in ("icon-192.png", "icon-512.png", "icon-maskable-512.png"):
        p = os.path.join(ASSETS, name)
        print(f"geschrieben: {os.path.normpath(p)} ({os.path.getsize(p)} Bytes)")


if __name__ == "__main__":
    main()