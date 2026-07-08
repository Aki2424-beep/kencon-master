#!/usr/bin/env python3
"""Illustrator書き出しSVGの取り込み前処理スクリプト。

Illustratorが書き出すSVGは全ファイルで .st0〜.stN のクラス名を再利用するため、
複数のSVGを同一HTMLにインライン展開すると内部<style>が衝突して配色が壊れる。
本スクリプトはクラス名にファイル毎のプレフィックスを付け、重複するroot idを除去する。

使い方:
    python3 normalize_svg.py input.svg PREFIX [-o output.svg]
例:
    python3 normalize_svg.py event00_back.svg b_ -o back_ns.svg
    (クラスは b_st0, b_st1, ... にリネームされる)

プレフィックス運用ルール(要件定義 §9.6):
    裏面=b_ / イベント表=f_ / 業務段階=g{番号}_ / 得意分野=t{番号}_ など、ページ内で一意にする。
"""
import re
import sys
import argparse


def normalize(svg: str, prefix: str) -> str:
    svg = re.sub(r"<\?xml[^>]*\?>\s*", "", svg)          # XML宣言を除去
    svg = re.sub(r"<!--.*?-->\s*", "", svg, flags=re.S)     # コメントを除去
    svg = re.sub(r"\bst(\d+)\b", prefix + r"st\1", svg)  # .st0 → {prefix}st0 (style/class両方に効く)
    svg = re.sub(r"\s(id|data-name)=\"[^\"]*\"", "", svg, count=2)  # root の id/data-name を除去
    return svg.strip()


def main():
    ap = argparse.ArgumentParser(description="Illustrator SVG class-name namespacer")
    ap.add_argument("input")
    ap.add_argument("prefix", help="例: b_ / f_ / g01_")
    ap.add_argument("-o", "--output", default=None)
    args = ap.parse_args()

    with open(args.input, encoding="utf-8") as fp:
        svg = fp.read()
    out = normalize(svg, args.prefix)
    if args.output:
        with open(args.output, "w", encoding="utf-8") as fp:
            fp.write(out)
        print(f"OK: {args.input} -> {args.output} (prefix={args.prefix})")
    else:
        sys.stdout.write(out)


if __name__ == "__main__":
    main()
