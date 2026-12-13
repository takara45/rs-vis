import type { Metadata } from "next";
import SetagayaBudgetClient from "./SetagayaBudgetClient";

export const metadata: Metadata = {
  title: "世田谷予算ビュー｜世田谷区の予算の流れと事業一覧",
  description:
    "世田谷区一般会計予算（令和8年度 4,313.5億円）の歳入→款→項の流れをサンキー図で、予算事業1,077件を検索・一覧で。出典は世田谷区「予算の見える化ボード」公式CSV（CC BY 4.0）。",
};

export default function SetagayaPage() {
  return <SetagayaBudgetClient />;
}
