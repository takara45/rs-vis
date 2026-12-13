"use client";

import { useEffect, useMemo, useState } from "react";

type Project = {
  kan: string; kou: string; moku: string; project: string;
  department: string; amount_yen: number; prev_amount_yen: number; general_fund_yen: number;
};
type BudgetData = {
  name: string; fiscal_year: number; account: string; total_yen: number;
  revenue_by_kan: { name: string; amount_yen: number }[];
  expenditure_by_kan: { name: string; amount_yen: number }[];
  projects: Project[];
};

const ORANGE = "#ea580c";
const yen = (v: number) =>
  v >= 1e12 ? `${(v / 1e12).toFixed(2)}兆円`
  : v >= 1e8 ? `${(v / 1e8).toFixed(1)}億円`
  : `${Math.round(v / 1e4).toLocaleString()}万円`;

type Node = { id: string; label: string; col: number; value: number; y: number; h: number };
type Link = { from: string; to: string; value: number };

function buildSankey(data: BudgetData) {
  const nodes: Node[] = [];
  const links: Link[] = [];
  const H = 720, GAP = 6;
  const scale = (H - GAP * 20) / data.total_yen;

  const addColumn = (col: number, items: { id: string; label: string; value: number }[]) => {
    let y = 0;
    for (const it of items) {
      const h = Math.max(2, it.value * scale);
      nodes.push({ ...it, col, y, h });
      y += h + GAP;
    }
  };

  // 歳入（上位8＋その他）
  const rev = [...data.revenue_by_kan].sort((a, b) => b.amount_yen - a.amount_yen);
  const revTop = rev.slice(0, 8);
  const revOther = rev.slice(8).reduce((s, r) => s + r.amount_yen, 0);
  const revItems = [
    ...revTop.map((r) => ({ id: `rev:${r.name}`, label: r.name, value: r.amount_yen })),
    ...(revOther > 0 ? [{ id: "rev:その他", label: "その他の歳入", value: revOther }] : []),
  ];
  addColumn(0, revItems);
  addColumn(1, [{ id: "account", label: data.account, value: data.total_yen }]);
  for (const r of revItems) links.push({ from: r.id, to: "account", value: r.value });

  // 款
  const kanItems = [...data.expenditure_by_kan]
    .sort((a, b) => b.amount_yen - a.amount_yen)
    .map((k) => ({ id: `kan:${k.name}`, label: k.name, value: k.amount_yen }));
  addColumn(2, kanItems);
  for (const k of kanItems) links.push({ from: "account", to: k.id, value: k.value });

  // 項（款ごとに集計、上位24＋その他）
  const kouMap = new Map<string, number>();
  for (const p of data.projects) {
    const key = `${p.kan}・${p.kou}`;
    kouMap.set(key, (kouMap.get(key) ?? 0) + p.amount_yen);
  }
  const kouAll = [...kouMap.entries()]
    .map(([key, value]) => ({ key, kan: key.split("・")[0], label: key.split("・")[1], value }))
    .sort((a, b) => b.value - a.value);
  const kouTop = kouAll.slice(0, 24);
  const kouOtherByKan = new Map<string, number>();
  for (const k of kouAll.slice(24)) kouOtherByKan.set(k.kan, (kouOtherByKan.get(k.kan) ?? 0) + k.value);
  const kouItems = [
    ...kouTop.map((k) => ({ id: `kou:${k.key}`, label: `${k.kan}・${k.label}`, value: k.value, kan: k.kan })),
    ...[...kouOtherByKan.entries()].map(([kan, value]) => ({
      id: `kou:${kan}・その他`, label: `${kan}・その他`, value, kan,
    })),
  ].sort((a, b) => b.value - a.value);
  addColumn(3, kouItems);
  for (const k of kouItems) links.push({ from: `kan:${k.kan}`, to: k.id, value: k.value });

  return { nodes, links, scale, H };
}

function Sankey({ data }: { data: BudgetData }) {
  const { nodes, links, scale, H } = useMemo(() => buildSankey(data), [data]);
  const W = 1100, COL_X = [10, 300, 560, 820], NODE_W = 16;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const outOff = new Map<string, number>(), inOff = new Map<string, number>();
  const paths = links.map((l, i) => {
    const a = byId.get(l.from)!, b = byId.get(l.to)!;
    const h = Math.max(1, l.value * scale);
    const y1 = a.y + (outOff.get(l.from) ?? 0);
    const y2 = b.y + (inOff.get(l.to) ?? 0);
    outOff.set(l.from, (outOff.get(l.from) ?? 0) + h);
    inOff.set(l.to, (inOff.get(l.to) ?? 0) + h);
    const x1 = COL_X[a.col] + NODE_W, x2 = COL_X[b.col], mx = (x1 + x2) / 2;
    return (
      <path key={i} fill={ORANGE} opacity={0.28}
        d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2} L${x2},${y2 + h} C${mx},${y2 + h} ${mx},${y1 + h} ${x1},${y1 + h} Z`}>
        <title>{`${a.label} → ${b.label}：${yen(l.value)}`}</title>
      </path>
    );
  });
  return (
    <svg viewBox={`0 0 ${W} ${H + 10}`} style={{ width: "100%", height: "auto" }} role="img"
      aria-label="世田谷区一般会計予算の流れ（サンキー図）">
      {paths}
      {nodes.map((n) => (
        <g key={n.id}>
          <rect x={COL_X[n.col]} y={n.y} width={NODE_W} height={n.h} fill={ORANGE} rx={2}>
            <title>{`${n.label}：${yen(n.value)}`}</title>
          </rect>
          {n.h >= 12 && (
            <text x={COL_X[n.col] + NODE_W + 6} y={n.y + Math.min(n.h / 2 + 4, 14)} fontSize={12} fill="#1f2937">
              {n.label} {yen(n.value)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export default function SetagayaBudgetClient() {
  const [data, setData] = useState<BudgetData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kanFilter, setKanFilter] = useState("すべて");

  useEffect(() => {
    fetch("/data/local-gov/setagaya/setagaya-budget-2026.json")
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setData)
      .catch((e) => setError(String(e)));
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim();
    return data.projects
      .filter((p) => kanFilter === "すべて" || p.kan === kanFilter)
      .filter((p) => !q || `${p.project}${p.kan}${p.kou}${p.moku}${p.department}`.includes(q))
      .sort((a, b) => b.amount_yen - a.amount_yen);
  }, [data, query, kanFilter]);

  if (error) return <p style={{ padding: 24 }}>データの読み込みに失敗しました（{error}）</p>;
  if (!data) return <p style={{ padding: 24 }}>読み込み中…</p>;

  const kans = ["すべて", ...data.expenditure_by_kan.map((k) => k.name)];

  return (
    <div style={{ background: "#fff7ed", minHeight: "100vh", color: "#1f2937" }}>
      <header style={{ background: ORANGE, color: "#fff", padding: "24px 20px" }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>世田谷予算ビュー</h1>
        <p style={{ margin: "8px 0 0", fontSize: 14, opacity: 0.95 }}>
          令和{data.fiscal_year - 2018}年度（{data.fiscal_year}年度）{data.account} {yen(data.total_yen)}
          ｜歳入 → {data.account} → 款 → 項 の流れと、予算事業{data.projects.length.toLocaleString()}件
        </p>
      </header>
      <main style={{ maxWidth: 1100, margin: "0 auto", padding: 16 }}>
        <section style={{ background: "#fff", borderRadius: 14, padding: 16, marginBottom: 16 }}>
          <Sankey data={data} />
        </section>
        <section style={{ background: "#fff", borderRadius: 14, padding: 16, marginBottom: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>予算事業の一覧・検索</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="事業名・所属課で検索（例：保育、防災）"
              style={{ flex: 1, minWidth: 220, padding: 10, border: "1px solid #fdba74", borderRadius: 10, fontSize: 15 }} />
            <select value={kanFilter} onChange={(e) => setKanFilter(e.target.value)}
              style={{ padding: 10, border: "1px solid #fdba74", borderRadius: 10, fontSize: 15 }}>
              {kans.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          <p style={{ fontSize: 13, color: "#6b7280" }}>
            {filtered.length.toLocaleString()}件（金額順、上位100件を表示）
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>{["事業", "款・項・目", "所属", "予算額", "前年比"].map((h) => (
                  <th key={h} style={{ textAlign: "left", padding: "7px 6px", borderBottom: "2px solid #ffedd5" }}>{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {filtered.slice(0, 100).map((p, i) => {
                  const diff = p.prev_amount_yen ? ((p.amount_yen - p.prev_amount_yen) / p.prev_amount_yen) * 100 : null;
                  return (
                    <tr key={i}>
                      <td style={{ padding: "7px 6px", borderBottom: "1px solid #f3f4f6" }}>{p.project}</td>
                      <td style={{ padding: "7px 6px", borderBottom: "1px solid #f3f4f6" }}>{p.kan}・{p.kou}・{p.moku}</td>
                      <td style={{ padding: "7px 6px", borderBottom: "1px solid #f3f4f6" }}>{p.department}</td>
                      <td style={{ padding: "7px 6px", borderBottom: "1px solid #f3f4f6", textAlign: "right", whiteSpace: "nowrap" }}>{yen(p.amount_yen)}</td>
                      <td style={{ padding: "7px 6px", borderBottom: "1px solid #f3f4f6", textAlign: "right", whiteSpace: "nowrap" }}>
                        {diff === null ? "—" : `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <footer style={{ fontSize: 12, color: "#6b7280", lineHeight: 1.8, padding: "8px 4px 32px" }}>
          出典：世田谷区「
          <a href="https://www.city.setagaya.lg.jp/02022/6208.html" style={{ color: ORANGE }}>予算の見える化ボード</a>
          」一般会計歳出・歳入予算CSV（CC BY 4.0）を加工。金額は千円単位を円に換算し、推計・按分はしていません。
          歳入・歳出の合計が一致することを検算済みです。正確な数字は原資料をご確認ください。
          <br />
          これは政党チームみらいが運営しているものではありません。本サイトは rs-vis（政府予算ビュー）の
          オープンソース（AGPL-3.0）を基にした世田谷区版です。ソースコード：
          <a href="https://github.com/takara45/rs-vis" style={{ color: ORANGE }}>github.com/takara45/rs-vis</a>
        </footer>
      </main>
    </div>
  );
}
