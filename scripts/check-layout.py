#!/usr/bin/env python3
"""Analyse analytique de la mise en page des PDFs NTL."""
import pdfplumber, sys

def overlap(a, b):
    ox = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    oy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    return ox * oy

def analyze(path):
    print(f"\n=== {path} ===")
    with pdfplumber.open(path) as pdf:
        for pno, page in enumerate(pdf.pages, 1):
            W, H = page.width, page.height
            issues = []
            # mots
            words = page.extract_words(extra_attrs=["size"])
            boxes = [(w["x0"], w["top"], w["x1"], w["bottom"], w["text"]) for w in words]
            # 1) mots hors page (éparpillé/coupé)
            for bx in boxes:
                if bx[0] < 20 or bx[2] > W - 20 or bx[1] < 10 or bx[3] > H - 10:
                    issues.append(f"hors-page: '{bx[4][:20]}' @ {bx[0]:.0f},{bx[1]:.0f},{bx[2]:.0f},{bx[3]:.0f}")
            # 2) mots qui se superposent fortement (texte éparpillé)
            for i in range(len(boxes)):
                for j in range(i + 1, len(boxes)):
                    a, b = boxes[i], boxes[j]
                    ov = overlap(a[:4], b[:4])
                    area = min((a[2]-a[0])*(a[3]-a[1]), (b[2]-b[0])*(b[3]-b[1]))
                    if area > 0 and ov / area > 0.55 and a[4] != b[4]:
                        issues.append(f"superposition: '{a[4][:15]}' / '{b[4][:15]}'")
                        break
            # 3) images hors page ou coupées
            for im in page.images:
                if im["x0"] < -2 or im["x1"] > W + 2 or im["top"] < -2 or im["bottom"] > H + 2:
                    issues.append(f"image hors-page @ {im['x0']:.0f},{im['top']:.0f}")
            # 4) texte recouvrant une image (texte sur image = illisibile)
            imgs = [(im["x0"], im["top"], im["x1"], im["bottom"]) for im in page.images]
            for bx in boxes:
                for ix in imgs:
                    ov = overlap(bx[:4], ix)
                    iw = (ix[2]-ix[0]) * (ix[3]-ix[1])
                    if iw > 500 and ov / iw > 0.35:
                        issues.append(f"texte-sur-image: '{bx[4][:20]}'")
                        break
            # 5) contenu très proche du bas de page (risque footer/coupure)
            if boxes:
                maxbot = max(b[3] for b in boxes)
                if maxbot > H - 40:
                    issues.append(f"texte trop bas: {maxbot:.0f}/{H:.0f}")
            if issues:
                uniq = list(dict.fromkeys(issues))
                print(f"page {pno:02d}: {len(uniq)} problème(s) -> {uniq[:8]}")
            else:
                print(f"page {pno:02d}: OK")

for f in sys.argv[1:]:
    analyze(f)
