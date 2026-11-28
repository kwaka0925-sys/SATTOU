import {
  fetchInvoicesWithFallback,
  currentBillingMonth,
  isBackendConfigured,
} from "@/lib/sheets";
import { fetchMetaTokenStatus } from "@/lib/meta-ads-token";
import AdsView from "./AdsView";

export const dynamic = "force-dynamic";

type SearchParams = { month?: string };

export default async function AdsPage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  const preferredMonth = searchParams?.month ?? currentBillingMonth();
  // 12月分のシートがまだ無い月初は前月の請求書を表示するフォールバックを挟む。
  // 同時に Meta トークンの残り日数も取る (1時間キャッシュ)。
  const [sheetResult, tokenStatus] = await Promise.all([
    fetchInvoicesWithFallback(preferredMonth),
    fetchMetaTokenStatus(process.env.META_ADS_ACCESS_TOKEN),
  ]);
  const { result, actualMonth, fellBackFrom } = sheetResult;
  const configured = isBackendConfigured("billing");
  return (
    <AdsView
      rows={result.rows}
      month={actualMonth}
      configured={configured}
      isMock={false}
      sheetName={result.sheetName}
      expectedSheets={result.expectedSheets}
      sheetMatched={result.sheetMatched}
      failed={result.failed ?? false}
      fellBackFrom={fellBackFrom}
      metaTokenStatus={tokenStatus}
    />
  );
}
