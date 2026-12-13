"use client";

import { useEffect, useMemo, useState } from "react";

type Project = {
  kan: string; kou: string; moku: string; project: string;
  department: string; amount_yen: number; prev_amount_yen: number;
  general_fund_yen: number; specific_fund_yen: number;
};
type BudgetAccount = {
  account: string; total_yen: number;
  revenue_by_kan: { name: string; amount_yen: number }[];
  expenditure_by_kan: { name: string; amount_yen: number }[];
  projects: Project[];
};
type SettleProject = {
  kan: string; kou: string; moku: string; project: string;
  departments: string[];
  budget_current_yen: number; executed_yen: number;
  carryover_yen: number; unused_yen: number;
};
type SettleAccount = {
  account: string;
  budget_current_yen: number; executed_yen: number;
  carryover_yen: number; unused_yen: number; revenue_collected_yen: number;
  by_kan: { name: string; budget_current_yen: number; executed_yen: number;
            carryover_yen: number; unused_yen: number }[];
  projects: SettleProject[];
};
type IndexData = {
  budget_years: number[]; settlement_years: number[]; accounts: string[];
  totals: Record<string, Record<string, number>>;
};

const ORANGE = "#ea580c";
const yen = (v: number) =>
  v >= 1e12 ? `${(v / 1e12).toFixed(2)}兆円`
  : v >= 1e8 ? `${(v / 1e8).toFixed(1)}億円`
  : v >= 1e4 ? `${Math.round(v / 1e4).toLocaleString()}万円`
  : `${v.toLocaleString()}円`;
const era = (y: number) =>
  y <= 2018 ? `平成${y - 1988}年度` : y === 2019 ? "令和元年度" : `令和${y - 2018}年度`;
const pct = (v: number, total: number) =>
  total > 0 ? `${((v / total) * 100).toFixed(1)}%` : "—";

const card: React.CSSProperties = {
  background: "#fff", borderRadius: 14, padding: 16, marginBottom: 16,
};
const chip = (active: boolean): React.CSSProperties => ({
  padding: "8px 14px", borderRadius: 999, fontSize: 14, cursor: "pointer",
  border: `1px solid ${ORANGE}`,
  background: active ? ORANGE : "#fff", color: active ? "#fff" : "#9a3412",
});
const inputStyle: React.CSSProperties = {
  padding: 10, border: "1px solid #fdba74", borderRadius: 10, fontSize: 15,
};
const th: React.CSSProperties = {
  textAlign: "left", padding: "7px 6px", borderBottom: "2px solid #ffedd5",
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  padding: "7px 6px", borderBottom: "1px solid #f3f4f6", verticalAlign: "top",
};
const tdNum: React.CSSProperties = { ...td, textAlign: "right", whiteSpace: "nowrap" };

/* ---------- サンキー図（歳入 → 会計 → 款 → 項） ---------- */
type Node = { id: string; label: string; col: number; value: number; y: number; h: number };
type Link = { from: string; to: string; value: number };

function buildSankey(data: BudgetAccount) {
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
  const rev = [...data.revenue_by_kan].sort((a, b) => b.amount_yen - a.amount_yen);
  const revOther = rev.slice(8).reduce((s, r) => s + r.amount_yen, 0);
  const revItems = [
    ...rev.slice(0, 8).map((r) => ({ id: `rev:${r.name}`, label: r.name, value: r.amount_yen })),
    ...(revOther > 0 ? [{ id: "rev:その他", label: "その他の歳入", value: revOther }] : []),
  ];
  addColumn(0, revItems);
  addColumn(1, [{ id: "account", label: data.account, value: data.total_yen }]);
  for (const r of revItems) links.push({ from: r.id, to: "account", value: r.value });

  const kanItems = [...data.expenditure_by_kan]
    .sort((a, b) => b.amount_yen - a.amount_yen)
    .map((k) => ({ id: `kan:${k.name}`, label: k.name, value: k.amount_yen }));
  addColumn(2, kanItems);
  for (const k of kanItems) links.push({ from: "account", to: k.id, value: k.value });

  const kouMap = new Map<string, number>();
  for (const p of data.projects) {
    const key = `${p.kan}・${p.kou}`;
    kouMap.set(key, (kouMap.get(key) ?? 0) + p.amount_yen);
  }
  const kouAll = [...kouMap.entries()]
    .map(([key, value]) => ({ key, kan: key.split("・")[0], label: key.split("・")[1], value }))
    .sort((a, b) => b.value - a.value);
  const kouOtherByKan = new Map<string, number>();
  for (const k of kouAll.slice(24)) kouOtherByKan.set(k.kan, (kouOtherByKan.get(k.kan) ?? 0) + k.value);
  const kouItems = [
    ...kouAll.slice(0, 24).map((k) => ({ id: `kou:${k.key}`, label: `${k.kan}・${k.label}`, value: k.value, kan: k.kan })),
    ...[...kouOtherByKan.entries()].map(([kan, value]) => ({
      id: `kou:${kan}・その他`, label: `${kan}・その他`, value, kan,
    })),
  ].sort((a, b) => b.value - a.value);
  addColumn(3, kouItems);
  for (const k of kouItems) links.push({ from: `kan:${k.kan}`, to: k.id, value: k.value });
  return { nodes, links, scale, H };
}

function Sankey({ data }: { data: BudgetAccount }) {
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
    <div style={{ overflowX: "auto" }}>
      <svg viewBox={`0 0 ${W} ${H + 10}`} style={{ width: "100%", minWidth: 720, height: "auto" }}
        role="img" aria-label={`${data.account}予算の流れ（サンキー図）`}>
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
    </div>
  );
}

/* ---------- 款別構成比バー ---------- */
function KanBars({ items, total, title }: {
  items: { name: string; amount_yen: number }[]; total: number; title: string;
}) {
  const sorted = [...items].sort((a, b) => b.amount_yen - a.amount_yen);
  const max = sorted[0]?.amount_yen ?? 1;
  return (
    <section style={card}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>{title}</h2>
      {sorted.map((k) => (
        <div key={k.name} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 13 }}>
          <span style={{ width: 130, flexShrink: 0, textAlign: "right" }}>{k.name}</span>
          <span style={{ flex: 1, background: "#ffedd5", borderRadius: 4, height: 16, position: "relative" }}>
            <span style={{
              position: "absolute", inset: 0, width: `${(k.amount_yen / max) * 100}%`,
              background: ORANGE, borderRadius: 4,
            }} />
          </span>
          <span style={{ width: 150, flexShrink: 0, whiteSpace: "nowrap" }}>
            {yen(k.amount_yen)}（{pct(k.amount_yen, total)}）
          </span>
        </div>
      ))}
    </section>
  );
}

/* ---------- 年度推移バー ---------- */
function TrendBars({ index, account, year, onSelect }: {
  index: IndexData; account: string; year: number; onSelect: (y: number) => void;
}) {
  const years = index.budget_years;
  const vals = years.map((y) => index.totals[String(y)]?.[account] ?? 0);
  const max = Math.max(...vals, 1);
  return (
    <section style={card}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>{account} 当初予算の推移</h2>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 150 }}>
        {years.map((y, i) => (
          <button key={y} onClick={() => onSelect(y)} title={`${era(y)} ${yen(vals[i])}`}
            style={{
              flex: 1, border: "none", background: "transparent", cursor: "pointer",
              display: "flex", flexDirection: "column", alignItems: "center",
              justifyContent: "flex-end", height: "100%", padding: 0, minWidth: 0,
            }}>
            <span style={{ fontSize: 11, color: "#6b7280", whiteSpace: "nowrap" }}>
              {vals[i] >= 1e8 ? `${Math.round(vals[i] / 1e8).toLocaleString()}億` : ""}
            </span>
            <span style={{
              width: "80%", height: `${Math.max(2, (vals[i] / max) * 110)}px`,
              background: y === year ? ORANGE : "#fdba74", borderRadius: "4px 4px 0 0",
            }} />
            <span style={{ fontSize: 11, marginTop: 4, fontWeight: y === year ? 700 : 400 }}>
              {y}
            </span>
          </button>
        ))}
      </div>
      <p style={{ fontSize: 12, color: "#6b7280", margin: "8px 0 0" }}>
        バーを押すとその年度に切り替わります。
      </p>
    </section>
  );
}

/* ---------- 予算事業一覧 ---------- */
type BudgetSort = "amount" | "diff_up" | "diff_down" | "name";
function BudgetProjects({ data, year }: { data: BudgetAccount; year: number }) {
  const [query, setQuery] = useState("");
  const [kanFilter, setKanFilter] = useState("すべて");
  const [sort, setSort] = useState<BudgetSort>("amount");
  const [limit, setLimit] = useState(100);
  const [open, setOpen] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim();
    const diffRate = (p: Project) =>
      p.prev_amount_yen ? (p.amount_yen - p.prev_amount_yen) / p.prev_amount_yen : -Infinity;
    return data.projects
      .filter((p) => kanFilter === "すべて" || p.kan === kanFilter)
      .filter((p) => !q || `${p.project}${p.kan}${p.kou}${p.moku}${p.department}`.includes(q))
      .sort((a, b) =>
        sort === "amount" ? b.amount_yen - a.amount_yen
        : sort === "diff_up" ? diffRate(b) - diffRate(a)
        : sort === "diff_down" ? diffRate(a) - diffRate(b)
        : a.project.localeCompare(b.project, "ja"));
  }, [data, query, kanFilter, sort]);

  const kans = ["すべて", ...data.expenditure_by_kan.map((k) => k.name)];
  return (
    <section style={card}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>予算事業の一覧・検索</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(100); }}
          placeholder="事業名・所属課で検索（例：保育、防災）"
          style={{ ...inputStyle, flex: 1, minWidth: 200 }} />
        <select value={kanFilter} onChange={(e) => setKanFilter(e.target.value)} style={inputStyle}>
          {kans.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as BudgetSort)} style={inputStyle}>
          <option value="amount">金額順</option>
          <option value="diff_up">前年比 増加順</option>
          <option value="diff_down">前年比 減少順</option>
          <option value="name">事業名順</option>
        </select>
      </div>
      <p style={{ fontSize: 13, color: "#6b7280" }}>
        {filtered.length.toLocaleString()}件（{Math.min(limit, filtered.length)}件を表示。事業名を押すと詳細）
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr>{["事業", "款・項・目", "所属", "予算額", "前年比"].map((h) => (
              <th key={h} style={th}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {filtered.slice(0, limit).map((p, i) => {
              const key = `${p.kan}/${p.kou}/${p.moku}/${p.project}/${i}`;
              const diff = p.prev_amount_yen
                ? ((p.amount_yen - p.prev_amount_yen) / p.prev_amount_yen) * 100 : null;
              const fundValid = p.general_fund_yen + p.specific_fund_yen === p.amount_yen
                && p.amount_yen > 0;
              return [
                <tr key={key}>
                  <td style={td}>
                    <button onClick={() => setOpen(open === key ? null : key)}
                      style={{ border: "none", background: "none", cursor: "pointer",
                               color: "#9a3412", fontSize: 13, padding: 0, textAlign: "left" }}>
                      {open === key ? "▼ " : "▶ "}{p.project}
                    </button>
                  </td>
                  <td style={td}>{p.kan}・{p.kou}・{p.moku}</td>
                  <td style={td}>{p.department}</td>
                  <td style={tdNum}>{yen(p.amount_yen)}</td>
                  <td style={tdNum}>{diff === null ? "—" : `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`}</td>
                </tr>,
                open === key && (
                  <tr key={`${key}-detail`}>
                    <td colSpan={5} style={{ ...td, background: "#fff7ed", lineHeight: 1.9 }}>
                      {era(year)}予算 {yen(p.amount_yen)}
                      （前年度 {yen(p.prev_amount_yen)}
                      {diff !== null && `、${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`}）
                      ／所属：{p.department}／{p.kan}・{p.kou}・{p.moku}
                      <br />
                      {fundValid ? (
                        <>
                          財源内訳：一般財源 {yen(p.general_fund_yen)}
                          （{pct(p.general_fund_yen, p.amount_yen)}）・
                          特定財源 {yen(p.specific_fund_yen)}
                          （{pct(p.specific_fund_yen, p.amount_yen)}）
                          <span style={{ display: "flex", height: 12, borderRadius: 4,
                                         overflow: "hidden", marginTop: 4, maxWidth: 480 }}>
                            <span style={{ width: pct(p.general_fund_yen, p.amount_yen),
                                           background: ORANGE }} />
                            <span style={{ flex: 1, background: "#fdba74" }} />
                          </span>
                        </>
                      ) : "財源内訳：この年度は原資料に行単位の内訳が揃っていないため表示しません。"}
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      {filtered.length > limit && (
        <button onClick={() => setLimit(limit + 200)} style={{ ...chip(false), marginTop: 12 }}>
          さらに表示（残り{(filtered.length - limit).toLocaleString()}件）
        </button>
      )}
    </section>
  );
}

/* ---------- 決算 ---------- */
type SettleSort = "executed" | "unused" | "rate_low" | "rate_high";
function Settlement({ data, year }: { data: SettleAccount; year: number }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SettleSort>("executed");
  const [limit, setLimit] = useState(100);
  const rate = (p: { budget_current_yen: number; executed_yen: number }) =>
    p.budget_current_yen > 0 ? p.executed_yen / p.budget_current_yen : 0;

  const filtered = useMemo(() => {
    const q = query.trim();
    return data.projects
      .filter((p) => !q || `${p.project}${p.kan}${p.kou}${p.moku}${p.departments.join("")}`.includes(q))
      .sort((a, b) =>
        sort === "executed" ? b.executed_yen - a.executed_yen
        : sort === "unused" ? b.unused_yen - a.unused_yen
        : sort === "rate_low" ? rate(a) - rate(b)
        : rate(b) - rate(a));
  }, [data, query, sort]);

  const summary = [
    ["予算現額", yen(data.budget_current_yen)],
    ["執行額", yen(data.executed_yen)],
    ["執行率", pct(data.executed_yen, data.budget_current_yen)],
    ["不用額（執行残額）", yen(data.unused_yen)],
    ["翌年度繰越額", yen(data.carryover_yen)],
    ["歳入 収入済額", yen(data.revenue_collected_yen)],
  ];
  return (
    <>
      <section style={card}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>
          {era(year)} {data.account} 決算の概要
        </h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {summary.map(([label, value]) => (
            <div key={label} style={{ background: "#fff7ed", borderRadius: 10,
                                      padding: "10px 16px", minWidth: 140 }}>
              <div style={{ fontSize: 12, color: "#9a3412" }}>{label}</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{value}</div>
            </div>
          ))}
        </div>
        <div style={{ overflowX: "auto", marginTop: 16 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>{["款", "予算現額", "執行額", "執行率", "不用額"].map((h) => (
                <th key={h} style={th}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {data.by_kan.map((k) => (
                <tr key={k.name}>
                  <td style={td}>{k.name}</td>
                  <td style={tdNum}>{yen(k.budget_current_yen)}</td>
                  <td style={tdNum}>{yen(k.executed_yen)}</td>
                  <td style={{ ...td, minWidth: 150 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ flex: 1, background: "#ffedd5", height: 12,
                                     borderRadius: 4, position: "relative" }}>
                        <span style={{ position: "absolute", inset: 0,
                                       width: `${Math.min(100, rate(k) * 100)}%`,
                                       background: ORANGE, borderRadius: 4 }} />
                      </span>
                      {pct(k.executed_yen, k.budget_current_yen)}
                    </span>
                  </td>
                  <td style={tdNum}>{yen(k.unused_yen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section style={card}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>事業別 執行状況（中事業単位）</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(100); }}
            placeholder="事業名・所属課で検索（例：保育、防災）"
            style={{ ...inputStyle, flex: 1, minWidth: 200 }} />
          <select value={sort} onChange={(e) => setSort(e.target.value as SettleSort)} style={inputStyle}>
            <option value="executed">執行額順</option>
            <option value="unused">不用額順</option>
            <option value="rate_low">執行率 低い順</option>
            <option value="rate_high">執行率 高い順</option>
          </select>
        </div>
        <p style={{ fontSize: 13, color: "#6b7280" }}>
          {filtered.length.toLocaleString()}件（{Math.min(limit, filtered.length)}件を表示）
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>{["事業", "款・項・目", "予算現額", "執行額", "執行率", "不用額"].map((h) => (
                <th key={h} style={th}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((p, i) => (
                <tr key={i}>
                  <td style={td}>{p.project}
                    <div style={{ fontSize: 11, color: "#6b7280" }}>{p.departments.join("、")}</div>
                  </td>
                  <td style={td}>{p.kan}・{p.kou}・{p.moku}</td>
                  <td style={tdNum}>{yen(p.budget_current_yen)}</td>
                  <td style={tdNum}>{yen(p.executed_yen)}</td>
                  <td style={tdNum}>{pct(p.executed_yen, p.budget_current_yen)}</td>
                  <td style={tdNum}>{yen(p.unused_yen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > limit && (
          <button onClick={() => setLimit(limit + 200)} style={{ ...chip(false), marginTop: 12 }}>
            さらに表示（残り{(filtered.length - limit).toLocaleString()}件）
          </button>
        )}
      </section>
    </>
  );
}

/* ---------- 本体 ---------- */
export default function SetagayaBudgetClient() {
  const [index, setIndex] = useState<IndexData | null>(null);
  const [year, setYear] = useState(2026);
  const [account, setAccount] = useState("一般会計");
  const [view, setView] = useState<"budget" | "settlement">("budget");
  const [budget, setBudget] = useState<Record<number, BudgetAccount[]>>({});
  const [settle, setSettle] = useState<Record<number, SettleAccount[]>>({});
  const [error, setError] = useState<string | null>(null);

  const fetchJson = (url: string) =>
    fetch(url).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });

  useEffect(() => {
    fetchJson("/data/local-gov/setagaya/index.json")
      .then((d: IndexData) => {
        setIndex(d);
        setYear(Math.max(...d.budget_years));
      })
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (view === "budget" && !budget[year]) {
      fetchJson(`/data/local-gov/setagaya/budget-${year}.json`)
        .then((d) => setBudget((prev) => ({ ...prev, [year]: d.accounts })))
        .catch((e) => setError(String(e)));
    }
    if (view === "settlement" && !settle[year]) {
      fetchJson(`/data/local-gov/setagaya/settlement-${year}.json`)
        .then((d) => setSettle((prev) => ({ ...prev, [year]: d.accounts })))
        .catch((e) => setError(String(e)));
    }
  }, [view, year, budget, settle]);

  if (error) return <p style={{ padding: 24 }}>データの読み込みに失敗しました（{error}）</p>;
  if (!index) return <p style={{ padding: 24 }}>読み込み中…</p>;

  const years = view === "budget" ? index.budget_years : index.settlement_years;
  const budgetAccount = budget[year]?.find((a) => a.account === account);
  const settleAccount = settle[year]?.find((a) => a.account === account);

  const selectView = (v: "budget" | "settlement") => {
    setView(v);
    const ys = v === "budget" ? index.budget_years : index.settlement_years;
    if (!ys.includes(year)) setYear(Math.max(...ys));
  };

  return (
    <div style={{ background: "#fff7ed", minHeight: "100vh", color: "#1f2937" }}>
      <header style={{ background: ORANGE, color: "#fff", padding: "24px 20px" }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>世田谷予算ビュー</h1>
        <p style={{ margin: "8px 0 0", fontSize: 14, opacity: 0.95, lineHeight: 1.7 }}>
          世田谷区の予算（{index.budget_years[0]}〜{Math.max(...index.budget_years)}年度）と
          決算（{index.settlement_years[0]}〜{Math.max(...index.settlement_years)}年度）を、
          全会計・事業単位で見やすく。
        </p>
      </header>
      <main style={{ maxWidth: 1100, margin: "0 auto", padding: 16 }}>
        <section style={{ ...card, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <strong style={{ fontSize: 14, width: 52 }}>区分</strong>
            <button style={chip(view === "budget")} onClick={() => selectView("budget")}>予算</button>
            <button style={chip(view === "settlement")} onClick={() => selectView("settlement")}>決算</button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <strong style={{ fontSize: 14, width: 52 }}>年度</strong>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} style={inputStyle}>
              {[...years].reverse().map((y) => (
                <option key={y} value={y}>{era(y)}（{y}年度）</option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <strong style={{ fontSize: 14, width: 52 }}>会計</strong>
            {index.accounts.map((a) => (
              <button key={a} style={chip(account === a)} onClick={() => setAccount(a)}>
                {a.replace("事業会計", "").replace("会計", "") === "一般" ? "一般会計" : a}
              </button>
            ))}
          </div>
        </section>

        <TrendBars index={index} account={account}
          year={view === "budget" ? year : -1}
          onSelect={(y) => { setView("budget"); setYear(y); }} />

        {view === "budget" && !budgetAccount && <p style={{ padding: 8 }}>読み込み中…</p>}
        {view === "budget" && budgetAccount && budgetAccount.total_yen === 0 && (
          <section style={card}>
            <p style={{ margin: 0, lineHeight: 1.8 }}>
              {era(year)}の{account}は予算額0円です（原資料のとおり）。
              別の年度・会計を選んでください。
            </p>
          </section>
        )}
        {view === "budget" && budgetAccount && budgetAccount.total_yen > 0 && (
          <>
            <section style={card}>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>
                {era(year)} {account} {yen(budgetAccount.total_yen)} の流れ
              </h2>
              <p style={{ fontSize: 13, color: "#6b7280", marginTop: 0 }}>
                歳入 → {account} → 款 → 項（スマホでは横スクロールできます）
              </p>
              <Sankey data={budgetAccount} />
            </section>
            <KanBars title="歳出 款別構成比" total={budgetAccount.total_yen}
              items={budgetAccount.expenditure_by_kan} />
            <KanBars title="歳入 款別構成比" total={budgetAccount.total_yen}
              items={budgetAccount.revenue_by_kan} />
            <BudgetProjects data={budgetAccount} year={year} />
          </>
        )}

        {view === "settlement" && !settleAccount && <p style={{ padding: 8 }}>読み込み中…</p>}
        {view === "settlement" && settleAccount && (
          <Settlement data={settleAccount} year={year} />
        )}

        <footer style={{ fontSize: 12, color: "#6b7280", lineHeight: 1.8, padding: "8px 4px 32px" }}>
          出典：世田谷区「
          <a href="https://www.city.setagaya.lg.jp/02022/6208.html" style={{ color: ORANGE }}>予算の見える化ボード</a>
          」および「
          <a href="https://www.city.setagaya.lg.jp/02022/6214.html" style={{ color: ORANGE }}>決算見える化ボード</a>
          」の公式CSV（CC BY 4.0）を加工。予算CSVの千円単位を円に換算し、推計・按分はしていません。
          全年度・全会計で歳入合計＝歳出合計を検算済みです。財源内訳は2024年度以降のみ原資料に行単位で揃います。
          正確な数字は原資料をご確認ください。
          <br />
          これは政党チームみらいが運営しているものではありません。本サイトは rs-vis（政府予算ビュー）の
          オープンソース（AGPL-3.0）を基にした世田谷区版です。ソースコード：
          <a href="https://github.com/takara45/rs-vis" style={{ color: ORANGE }}>github.com/takara45/rs-vis</a>
        </footer>
      </main>
    </div>
  );
}
