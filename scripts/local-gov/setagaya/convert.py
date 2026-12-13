#!/usr/bin/env python3
"""世田谷区「予算／決算の見える化ボード」CSV -> 世田谷予算ビュー用JSON

出典（いずれも世田谷区オープンデータ、CC BY 4.0）:
  予算 https://www.city.setagaya.lg.jp/02022/6208.html
    歳出 https://www.city.setagaya.lg.jp/documents/6208/ippansaisyutu.csv
    歳入 https://www.city.setagaya.lg.jp/documents/6208/ippansainyu.csv
  決算 https://www.city.setagaya.lg.jp/02022/6214.html
    歳出 https://www.city.setagaya.lg.jp/documents/6214/ippankaikkeisaisyutu.csv
    歳入 https://www.city.setagaya.lg.jp/documents/6214/ippankaikeisainyuu.csv

予算CSVは2018〜2026年度・全会計（一般／国民健康保険／介護保険／
後期高齢者医療／学校給食費）、金額は千円単位。決算CSVは2018〜2025年度・
全会計、金額は円単位。どちらも円に換算して出力する。推計・按分はしない。

使い方:
  python3 convert.py [--data-dir DIR] [--out-dir DIR]
  CSVが data-dir に無ければ公式URLからダウンロードする。
  既定の出力先は public/data/local-gov/setagaya/（リポジトリ相対）。
"""
import argparse
import collections
import csv
import json
import pathlib
import urllib.request

SOURCES = {
    "ippansaisyutu.csv": "https://www.city.setagaya.lg.jp/documents/6208/ippansaisyutu.csv",
    "ippansainyu.csv": "https://www.city.setagaya.lg.jp/documents/6208/ippansainyu.csv",
    "ippankaikkeisaisyutu.csv": "https://www.city.setagaya.lg.jp/documents/6214/ippankaikkeisaisyutu.csv",
    "ippankaikeisainyuu.csv": "https://www.city.setagaya.lg.jp/documents/6214/ippankaikeisainyuu.csv",
}
ACCOUNT_ORDER = ["一般会計", "国民健康保険事業会計", "介護保険事業会計",
                 "後期高齢者医療会計", "学校給食費会計"]


def num(s):
    try:
        return int(str(s).replace(",", "") or 0)
    except ValueError:
        return 0


def load(data_dir, name):
    path = data_dir / name
    if not path.exists():
        data_dir.mkdir(parents=True, exist_ok=True)
        print(f"download {SOURCES[name]}")
        urllib.request.urlretrieve(SOURCES[name], path)
    with path.open(encoding="cp932", newline="") as f:
        return list(csv.DictReader(f))


def agg(rows, key, amount_key, scale=1000):
    c = collections.Counter()
    for r in rows:
        c[r[key]] += num(r[amount_key]) * scale
    return [{"name": k, "amount_yen": v} for k, v in c.most_common() if v]


def build_budget(exp, rev, year):
    accounts = []
    for account in ACCOUNT_ORDER:
        e = [r for r in exp if r["年度"] == str(year) and r["会計名称"] == account]
        r_ = [r for r in rev if r["年度"] == str(year) and r["会計名称"] == account]
        if not e and not r_:
            continue
        total_exp = sum(num(x["現計予算額"]) for x in e) * 1000
        # 歳入は過年度の現計予算額が0のため予算見積額を使う（歳出と一致を検算）
        total_rev = sum(num(x["予算見積額"]) for x in r_) * 1000
        assert total_exp == total_rev, (year, account, total_exp, total_rev)
        projects = [{
            "kan": x["款名称"], "kou": x["項名称"], "moku": x["目名称"],
            "project": x["予算事業名称"], "department": x["所属名称"],
            "amount_yen": num(x["現計予算額"]) * 1000,
            "prev_amount_yen": num(x["予算前額"]) * 1000,
            # 財源内訳は2024年度以降のみ行単位で一致する。それ以前は原資料の値をそのまま入れる
            "general_fund_yen": num(x["一般財源現計額"]) * 1000,
            "specific_fund_yen": num(x["現計充当額"]) * 1000,
        } for x in e]
        projects.sort(key=lambda p: -p["amount_yen"])
        assert sum(p["amount_yen"] for p in projects) == total_exp
        accounts.append({
            "account": account,
            "total_yen": total_exp,
            "revenue_by_kan": agg(r_, "款名称", "予算見積額"),
            "expenditure_by_kan": agg(e, "款名称", "現計予算額"),
            "projects": projects,
        })
    return {"fiscal_year": year, "accounts": accounts}


def build_settlement(exp, rev, year):
    accounts = []
    for account in ACCOUNT_ORDER:
        e = [r for r in exp if r["年度"] == str(year) and r["会計名称"] == account]
        r_ = [r for r in rev if r["年度"] == str(year) and r["会計名称"] == account]
        if not e:
            continue
        totals = {
            "budget_current_yen": sum(num(x["予算現額"]) for x in e),
            "executed_yen": sum(num(x["執行額"]) for x in e),
            "carryover_yen": sum(num(x["翌年度繰越額"]) for x in e),
            "unused_yen": sum(num(x["執行残額"]) for x in e),
            "revenue_collected_yen": sum(num(x["収入済額"]) for x in r_),
        }
        # 集計レベルで 予算現額 ≒ 執行額＋繰越額＋執行残額（行単位の流用等で僅差あり）
        diff = totals["budget_current_yen"] - (
            totals["executed_yen"] + totals["carryover_yen"] + totals["unused_yen"])
        assert abs(diff) < 100_000_000, (year, account, diff)

        def group(keyfn):
            g = {}
            for x in e:
                k = keyfn(x)
                d = g.setdefault(k, {"budget_current_yen": 0, "executed_yen": 0,
                                     "carryover_yen": 0, "unused_yen": 0,
                                     "departments": set()})
                d["budget_current_yen"] += num(x["予算現額"])
                d["executed_yen"] += num(x["執行額"])
                d["carryover_yen"] += num(x["翌年度繰越額"])
                d["unused_yen"] += num(x["執行残額"])
                if x["所属名称"]:
                    d["departments"].add(x["所属名称"])
            return g

        by_kan = [{"name": k, **{f: v[f] for f in
                   ("budget_current_yen", "executed_yen", "carryover_yen", "unused_yen")}}
                  for k, v in group(lambda x: x["款名称"]).items()]
        by_kan.sort(key=lambda d: -d["budget_current_yen"])

        projects = []
        for (kan, kou, moku, dai, chuu), v in group(
                lambda x: (x["款名称"], x["項名称"], x["目名称"],
                           x["大事業名称"], x["中事業名称"])).items():
            projects.append({
                "kan": kan, "kou": kou, "moku": moku,
                "project": chuu or dai,
                "departments": sorted(v["departments"]),
                "budget_current_yen": v["budget_current_yen"],
                "executed_yen": v["executed_yen"],
                "carryover_yen": v["carryover_yen"],
                "unused_yen": v["unused_yen"],
            })
        projects.sort(key=lambda p: -p["executed_yen"])
        assert sum(p["executed_yen"] for p in projects) == totals["executed_yen"]
        accounts.append({"account": account, **totals,
                         "by_kan": by_kan, "projects": projects})
    return {"fiscal_year": year, "accounts": accounts}


def main():
    repo = pathlib.Path(__file__).resolve().parents[3]
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", type=pathlib.Path,
                    default=pathlib.Path(__file__).parent / "data")
    ap.add_argument("--out-dir", type=pathlib.Path,
                    default=repo / "public/data/local-gov/setagaya")
    args = ap.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    budget_exp = load(args.data_dir, "ippansaisyutu.csv")
    budget_rev = load(args.data_dir, "ippansainyu.csv")
    settle_exp = load(args.data_dir, "ippankaikkeisaisyutu.csv")
    settle_rev = load(args.data_dir, "ippankaikeisainyuu.csv")

    budget_years = sorted({int(r["年度"]) for r in budget_exp})
    settle_years = sorted({int(r["年度"]) for r in settle_exp})
    index = {"gov": "setagaya", "name": "世田谷予算ビュー",
             "budget_years": budget_years, "settlement_years": settle_years,
             "accounts": ACCOUNT_ORDER, "totals": {}}

    for year in budget_years:
        data = build_budget(budget_exp, budget_rev, year)
        path = args.out_dir / f"budget-{year}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                        encoding="utf-8")
        index["totals"][str(year)] = {a["account"]: a["total_yen"]
                                      for a in data["accounts"]}
        print(f"budget-{year}.json {path.stat().st_size:,} bytes "
              + ", ".join(f"{a['account']} {a['total_yen']/1e8:,.1f}億円"
                          f"({len(a['projects'])}事業)" for a in data["accounts"]))

    for year in settle_years:
        data = build_settlement(settle_exp, settle_rev, year)
        path = args.out_dir / f"settlement-{year}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                        encoding="utf-8")
        print(f"settlement-{year}.json {path.stat().st_size:,} bytes "
              + ", ".join(f"{a['account']} 執行率"
                          f"{a['executed_yen']/a['budget_current_yen']*100:.1f}%"
                          f"({len(a['projects'])}事業)" for a in data["accounts"]))

    index["source"] = {
        "budget_page": "https://www.city.setagaya.lg.jp/02022/6208.html",
        "settlement_page": "https://www.city.setagaya.lg.jp/02022/6214.html",
        "license": "CC BY 4.0（世田谷区オープンデータ）",
        "note": "予算CSV（千円単位）と決算CSV（円単位）を円に換算。推計・按分なし。"
                "財源内訳（一般財源・特定財源）は2024年度以降のみ原資料に行単位で揃う。",
    }
    (args.out_dir / "index.json").write_text(
        json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print("index.json written. 検算: 全年度・全会計で歳入合計=歳出合計、"
          "決算は予算現額≒執行+繰越+残（差1億円未満）を確認")


if __name__ == "__main__":
    main()
