import {
  fetchInvoicesWithFallback,
  currentBillingMonth,
  isBackendConfigured,
} from "@/lib/sheets";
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
  const { result, actualMonth, fellBackFrom } = await fetchInvoicesWithFallback(
    preferredMonth,
  );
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
    />
  );
}
