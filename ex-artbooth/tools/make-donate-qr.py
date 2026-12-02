"""Regenerate the two donation QR codes as SVG.

Why regenerate rather than ship the uploaded images:
  * The MoMo one was a phone screenshot with app chrome around it.
  * The PayPal one encoded https://qrc-ai.com/VoUh- - a third-party
    shortener that 302s to paypal.me. A donation button must not depend on
    someone else's redirect staying alive and honest, so the QR here encodes
    the final PayPal URL directly.

A hand-written QR encoder was tried first and produced codes that no decoder
could read, so this uses segno. Always follow this with:

    python3 tools/verify-donate-qr.py

    pip install segno
    python3 tools/make-donate-qr.py
"""
import pathlib

import segno

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "donate"

# Error-correction level per code, not one global setting.
#
# PayPal's payload is short, so level H (30% redundancy) costs nothing and
# survives a scuffed screen. The MoMo VietQR payload is 152 characters; at
# level H it needs a version-12 symbol (65x65 modules), and no decoder
# available here could read that back - dense symbols are where scanners
# start failing. Level Q is version 10, still 25% redundancy, and verifies
# cleanly. An unreadable payment code is worse than a slightly less
# redundant one.
TARGETS = {
    # EMVCo / VietQR payload lifted from the user's MoMo screenshot.
    "momo": ("00020101021138630010A000000727013300069710250119PSP26062158000000320208QRIBFTTA53037045802VN62450515MOMOW2W862500360622mkCfw-iig52mW8s_euEDZA6304340E", "q"),
    "paypal": ("https://www.paypal.com/paypalme/HTAP9P", "h"),
}

OUT.mkdir(parents=True, exist_ok=True)

for name, (payload, ecc) in TARGETS.items():
    qr = segno.make(payload, error=ecc)
    path = OUT / f"{name}-qr.svg"
    qr.save(
        str(path),
        kind="svg",
        scale=1,
        border=4,
        dark="#0b0d12",
        light="#ffffff",
        svgclass=None,
        lineclass=None,
        omitsize=True,
    )
    size = path.stat().st_size
    print(f"{name}: version {qr.version}, ecc {qr.error}, {size / 1024:.1f} KB -> {path.relative_to(ROOT)}")
