#!/usr/bin/env python3
"""世田谷区「予算の見える化ボード」CSV -> rs-vis世田谷版用JSON + プレビューHTML

出典: 世田谷区公式 予算の見える化ボード (CC BY 4.0)
  https://www.city.setagaya.lg.jp/02022/6208.html
  歳出 https://www.city.setagaya.lg.jp/documents/6208/ippansaisyutu.csv
  歳入 https://www.city.setagaya.lg.jp/documents/6208/ippansainyu.csv
金額はCSVの千円単位を円に換算して出力する。
"""
import csv, collections, json, pathlib

BASE = pathlib.Path(__file__).parent
DATA = BASE / "data"

def num(s):
    try:
        return int(str(s).replace(",", "") or 0)
    except ValueError:
        return 0

def load(name):
    with (DATA / name).open(encoding="cp932", newline="") as f:
        return list(csv.DictReader(f))

def main():
    exp = load("ippansaisyutu.csv")
    rev = load("ippansainyu.csv")
    years = sorted({r["年度"] for r in exp})

    # 検算: 年度ごとに歳入見積額合計 == 歳出見積額合計
    checks = []
    for y in years:
        e = sum(num(r["予算見積額"]) for r in exp if r["年度"] == y)
        r_ = sum(num(r["予算見積額"]) for r in rev if r["年度"] == y)
        checks.append({"year": int(y), "expenditure_thousand_yen": e,
                       "revenue_thousand_yen": r_, "balanced": e == r_})
        assert e == r_, (y, e, r_)

    # 2026年度（令和8年度）一般会計
    e26 = [r for r in exp if r["年度"] == "2026" and r["会計名称"] == "一般会計"]
    r26 = [r for r in rev if r["年度"] == "2026" and r["会計名称"] == "一般会計"]
    total = sum(num(r["現計予算額"]) for r in e26)  # 千円
    assert total == sum(num(r["現計予算額"]) for r in r26)
    # 公表値: 令和8年度一般会計 4,313億5,300万円 = 431,353,000千円（CSVは431,353,010千円）
    assert abs(total - 431_353_000) < 100, total

    projects = [{
        "kan": r["款名称"], "kou": r["項名称"], "moku": r["目名称"],
        "project": r["予算事業名称"], "department": r["所属名称"],
        "amount_yen": num(r["現計予算額"]) * 1000,
        "prev_amount_yen": num(r["予算前額"]) * 1000,
        "general_fund_yen": num(r["一般財源額"]) * 1000,
    } for r in e26]
    projects.sort(key=lambda p: -p["amount_yen"])

    def agg(rows, key):
        c = collections.Counter()
        for r in rows:
            c[r[key]] += num(r["現計予算額"]) * 1000
        return [{"name": k, "amount_yen": v} for k, v in c.most_common() if v]

    out = {
        "gov": "setagaya",
        "name": "予算ビュー＠世田谷区（試作データ）",
        "fiscal_year": 2026,
        "account": "一般会計",
        "total_yen": total * 1000,
        "source": {
            "page": "https://www.city.setagaya.lg.jp/02022/6208.html",
            "expenditure_csv": "https://www.city.setagaya.lg.jp/documents/6208/ippansaisyutu.csv",
            "revenue_csv": "https://www.city.setagaya.lg.jp/documents/6208/ippansainyu.csv",
            "license": "CC BY 4.0（世田谷区オープンデータ）",
            "note": "CSVは2018〜2026年度・全会計分を含む。金額は千円単位を円に換算。推計・按分なし。",
        },
        "checks_by_year": checks,
        "revenue_by_kan": agg(r26, "款名称"),
        "expenditure_by_kan": agg(e26, "款名称"),
        "projects": projects,
    }
    (BASE / "setagaya-budget-2026.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    # サンキー用リンク: 歳入款(上位8+その他) -> 一般会計 -> 歳出款 -> 項(款ごと上位4+その他)
    links = []
    rev_kan = out["revenue_by_kan"]
    for item in rev_kan[:8]:
        links.append({"source": item["name"], "target": "一般会計", "value": item["amount_yen"]})
    other = sum(i["amount_yen"] for i in rev_kan[8:])
    if other:
        links.append({"source": "その他の歳入", "target": "一般会計", "value": other})
    kou_by_kan = collections.defaultdict(collections.Counter)
    for r in e26:
        kou_by_kan[r["款名称"]][r["項名称"]] += num(r["現計予算額"]) * 1000
    for item in out["expenditure_by_kan"]:
        kan = item["name"]
        links.append({"source": "一般会計", "target": kan, "value": item["amount_yen"]})
        kous = [(k, v) for k, v in kou_by_kan[kan].most_common() if v]
        for k, v in kous[:4]:
            links.append({"source": kan, "target": f"{kan}・{k}", "value": v})
        rest = sum(v for _, v in kous[4:])
        if rest:
            links.append({"source": kan, "target": f"{kan}・その他", "value": rest})
    nodes = sorted({l["source"] for l in links} | {l["target"] for l in links})

    html = TEMPLATE.replace("__NODES__", json.dumps([{"name": n} for n in nodes], ensure_ascii=False))
    html = html.replace("__LINKS__", json.dumps(links, ensure_ascii=False))
    html = html.replace("__PROJECTS__", json.dumps(projects[:30], ensure_ascii=False))
    html = html.replace("__TOTAL__", f"{total/100000:,.1f}")
    (BASE / "preview.html").write_text(html, encoding="utf-8")
    print(f"OK total={total:,}千円 projects={len(projects)} links={len(links)} years={years}")

TEMPLATE = """<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>予算ビュー＠世田谷区（試作）</title>
<script src="https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js"></script>
<style>
body{font-family:-apple-system,'Hiragino Sans','Noto Sans JP',sans-serif;margin:0;background:#fff7ed;color:#1f2937}
header{background:#ea580c;color:#fff;padding:20px}h1{margin:0;font-size:22px}
.sub{opacity:.92;font-size:13px;margin-top:6px}main{max-width:1100px;margin:auto;padding:16px}
.card{background:#fff;border-radius:14px;padding:16px;margin:14px 0;box-shadow:0 1px 6px #0001}
#sankey{width:100%;height:640px}table{width:100%;border-collapse:collapse;font-size:13px}
td,th{padding:7px 6px;border-bottom:1px solid #f3f4f6;text-align:left}td.n{text-align:right;white-space:nowrap}
.note{font-size:12px;color:#6b7280;line-height:1.7}a{color:#ea580c}
</style></head><body>
<header><h1>予算ビュー＠世田谷区（試作）</h1>
<div class="sub">令和8年度 一般会計 __TOTAL__億円 ｜ 歳入 → 一般会計 → 款 → 項 の流れ</div></header>
<main>
<div class="card"><div id="sankey"></div></div>
<div class="card"><h2>予算事業トップ30</h2><table id="tbl">
<tr><th>事業</th><th>款・項</th><th>所属</th><th style="text-align:right">予算額</th></tr></table></div>
<div class="card note">
出典：世田谷区「<a href="https://www.city.setagaya.lg.jp/02022/6208.html">予算の見える化ボード</a>」
一般会計歳出・歳入予算CSV（CC BY 4.0）を加工。金額は千円単位を円に換算し、推計・按分はしていません。
歳入・歳出の合計が一致することを検算済みです。<br>
これは政党チームみらいが運営しているものではありません。rs-vis（政府予算ビュー）の地方版の試作です。
正確な数字は原資料をご確認ください。
</div></main>
<script>
const yen=v=>v>=1e12?(v/1e12).toFixed(2)+'兆円':v>=1e8?(v/1e8).toFixed(1)+'億円':(v/1e4).toLocaleString()+'万円';
echarts.init(document.getElementById('sankey')).setOption({
 tooltip:{trigger:'item',formatter:p=>p.dataType==='edge'
   ?p.data.source+' → '+p.data.target+'<br><b>'+yen(p.data.value)+'</b>'
   :p.name},
 series:[{type:'sankey',emphasis:{focus:'adjacency'},nodeAlign:'justify',
  label:{fontSize:11},lineStyle:{color:'gradient',opacity:.35},
  data:__NODES__,links:__LINKS__}]});
const tbl=document.getElementById('tbl');
for(const p of __PROJECTS__){const tr=document.createElement('tr');
 tr.innerHTML='<td>'+p.project+'</td><td>'+p.kan+'・'+p.kou+'</td><td>'+p.department+'</td><td class="n">'+yen(p.amount_yen)+'</td>';
 tbl.appendChild(tr);}
</script></body></html>
"""

if __name__ == "__main__":
    main()
