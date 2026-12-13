import type { Metadata, Viewport } from "next";
import { Lexend_Giga, Noto_Sans_JP } from "next/font/google";
import { googleAnalyticsMeasurementId, isProductionAnalytics } from "@/app/lib/google-analytics";
import { SITE_URL } from "@/app/lib/site-url";
import { pageMetadata } from '@/app/lib/page-metadata';
import { SiteGoogleAnalytics } from '@/components/analytics/SiteGoogleAnalytics';
import { AppHeaderProvider } from '@/components/navigation/AppHeader';
import "./globals.css";

// 和文フォント。Noto Sans JP は可変フォントなので、太さを列挙せず 100〜900 の範囲（variable）で読む。
// 太さを列挙すると Google Fonts が太さごとの @font-face を返し（同じファイルを指す）、900 を足した後は
// ビルド時の取得が断続的に失敗した（next/font の "Cannot read properties of null (reading '1')"）。
// 範囲で読めば @font-face は字形の分割ごとに1つになり、400〜900 のどの太さも同じファイルで描ける
const notoSansJP = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  subsets: ["latin"],
  weight: "variable",
  display: "swap",
});

// 数字・ロゴ周辺のアクセント英字（デザインシステム 2.2.4）。大きい数字は 500 を使うので 500 も読む
const lexendGiga = Lexend_Giga({
  variable: "--font-lexend-giga",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...pageMetadata('/'),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ea580c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <body
        className={`${notoSansJP.variable} ${lexendGiga.variable} font-sans antialiased bg-background text-foreground`}
        suppressHydrationWarning
      >
        <AppHeaderProvider>{children}</AppHeaderProvider>
        <footer
          style={{
            padding: "16px 20px",
            fontSize: 12,
            color: "#6b7280",
            borderTop: "1px solid #e5e7eb",
            lineHeight: 1.8,
          }}
        >
          これは政党チームみらいが運営しているものではありません。
          本サイトは rs-vis（政府予算ビュー）のオープンソース（AGPL-3.0）を基にした世田谷区版「世田谷予算ビュー」です。
          ソースコード：
          <a href="https://github.com/takara45/rs-vis" style={{ color: "#ea580c" }}>
            github.com/takara45/rs-vis
          </a>
          ／本家：
          <a href="https://rs-vis.team-mir.ai/" style={{ color: "#ea580c" }}>
            rs-vis.team-mir.ai
          </a>
        </footer>
        {isProductionAnalytics() ? (
          <SiteGoogleAnalytics gaId={googleAnalyticsMeasurementId()} />
        ) : null}
      </body>
    </html>
  );
}
