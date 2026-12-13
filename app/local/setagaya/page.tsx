import type { Metadata } from "next";
import SetagayaBudgetClient from "./SetagayaBudgetClient";

export const metadata: Metadata = {
  title: "世田谷予算ビュー｜世田谷区の予算・決算を事業単位で",
  description:
    "世田谷区の予算（2018〜2026年度）と決算（2018〜2025年度）を全会計・事業単位で。サンキー図、款別構成比、執行率・不用額、事業検索。出典は世田谷区「予算／決算の見える化ボード」公式CSV（CC BY 4.0）。",
};

export default function SetagayaPage() {
  return <SetagayaBudgetClient />;
}
