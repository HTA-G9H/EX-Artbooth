"""Verify the generated donation QR codes actually scan.

The encoder in tools/make-donate-qr.js is hand-written, so the only check
worth anything is an independent decode: rasterise the SVG module grid and
hand it to OpenCV's QR decoder, then compare the payload byte for byte
against what we meant to encode.

    pip install opencv-python-headless numpy
    python3 tools/verify-donate-qr.py
"""
import re
import sys
import pathlib

import numpy as np
import cv2
import cairosvg

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXPECTED = {
    "momo": "00020101021138630010A000000727013300069710250119PSP26062158000000320208QRIBFTTA53037045802VN62450515MOMOW2W862500360622mkCfw-iig52mW8s_euEDZA6304340E",
    "paypal": "https://www.paypal.com/paypalme/HTAP9P",
}

SCALE = 12
failures = 0

for name, want in EXPECTED.items():
    path = ROOT / "app" / "donate" / f"{name}-qr.svg"
    svg = path.read_text()

    # Rasterise the SVG with an outside renderer rather than parsing it
    # ourselves: re-reading our own output with our own parser would hide
    # exactly the kind of bug this script exists to catch.
    png = cairosvg.svg2png(bytestring=svg.encode(), scale=SCALE)
    arr = np.frombuffer(png, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)

    ok, infos, _, _ = cv2.QRCodeDetector().detectAndDecodeMulti(img)
    got = infos[0] if ok and infos else None

    if got == want:
        print(f"PASS  {name}-qr.svg decodes to the intended payload "
              f"({len(want)} chars)")
    else:
        failures += 1
        print(f"FAIL  {name}-qr.svg")
        print(f"      want: {want[:70]}")
        print(f"      got : {str(got)[:70]}")

# The PayPal code must point at PayPal directly, not at a redirector.
if "qrc-ai" in EXPECTED["paypal"] or not EXPECTED["paypal"].startswith("https://www.paypal.com/"):
    failures += 1
    print("FAIL  the PayPal QR does not point straight at paypal.com")
else:
    print("PASS  the PayPal QR points straight at paypal.com, no redirector")

# The MoMo payload must still be a VietQR/EMVCo string with the MoMo acquirer.
if EXPECTED["momo"].startswith("000201") and "971025" in EXPECTED["momo"] and "MOMO" in EXPECTED["momo"]:
    print("PASS  the MoMo payload is an intact VietQR string for MoMo (971025)")
else:
    failures += 1
    print("FAIL  the MoMo payload no longer looks like a VietQR MoMo string")

print(f"\n{'all checks passed' if not failures else str(failures) + ' FAILED'}")
sys.exit(1 if failures else 0)
