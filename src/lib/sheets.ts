import { CLIENTS } from "./mock";
import type { Invoice, InvoicePaymentMethod } from "./types";

export type SheetRow = {
  rowIndex: number;
  salonName: string;
  brandCount?: number | string;
  storeCount?: number | string;
  paymentMethod?: string;
  subscriberId?: string;
  payeeName?: string;
  amount?: number | string;
  progress?: string;
  legacyUser?: boolean | string;
  bankTransferProgress?: string;
  note?: string;
  subscriptionStatus?: string;
  marketer?: string;
  otherAdSpendUrl?: string;
  adSpend?: number | string;
  minAmount?: number | string;
  operationFeeExTax?: number | string;
  operationFeeIncTax?: number | string;
};

export type DashboardTotals = {
  configured: boolean;
  // GAS 呼び出しがタイムアウト/エラーで空データを返した場合に true。
  // 「実データが 0」と「取得失敗で空」を UI 側で区別するために使う。
  failed?: boolean;
  month: string;
  sheetName?: string;
  revenue: number;
  customerCount: number;
  brandCount: number;
  storeCount: number;
  operationFeeExTax: number;
  operationFeeIncTax: number;
  transferCount: number;
  invoiceCount: number;
  cancelledCount: number;
  // 請求書払いの未入金 (進捗確認が「入金確認済み」でも「請求なし」でもない行) の
  // 件数と金額。/clients と同じ判定ロジック。
  unpaidCount: number;
  unpaidAmount: number;
};

export type SheetInvoice = Omit<Invoice, "clientId"> & {
  clientName: string;
  clientId: string | null;
  brandCount?: number;
  storeCount?: number;
  progress?: string;
  bankTransferProgress?: string;
  otherAdSpendUrl?: string;
  adSpend?: number;
  minAmount?: number;
  operationFeeExTax?: number;
  operationFeeIncTax?: number;
};

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// ダッシュボード・請求書・広告売上のデフォルト月。
// 「今月の稼働分は翌月請求」の運用に合わせて、常に翌月を返す。
// 例: 今日が 2026-07-07 → 2026-08 (「2026年8月分（7月稼働分）」)
export function currentBillingMonth(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthRange(month: string): { issueDate: string; dueDate: string } {
  const [y, m] = month.split("-").map((s) => parseInt(s, 10));
  const last = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, "0");
  return {
    issueDate: `${y}-${mm}-01`,
    dueDate: `${y}-${mm}-${String(last).padStart(2, "0")}`,
  };
}

function parseAmount(v: number | string | undefined): number {
  if (typeof v === "number") return Math.round(v);
  if (!v) return 0;
  const cleaned = String(v).replace(/[¥,\s円]/g, "");
  const n = parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : 0;
}

function normalizePaymentMethod(v: string | undefined): InvoicePaymentMethod | undefined {
  if (!v) return undefined;
  const s = v.trim();
  if (s.includes("振替")) return "振替";
  if (s.includes("請求書")) return "請求書";
  return undefined;
}

export function mapStatus(
  row: SheetRow,
  due: string,
): Invoice["status"] {
  const sub = (row.subscriptionStatus ?? "").trim();
  if (sub.includes("解約")) return "draft";

  const method = normalizePaymentMethod(row.paymentMethod);
  const progress = (row.progress ?? "").trim();
  const bank = (row.bankTransferProgress ?? "").trim();
  const today = new Date().toISOString().slice(0, 10);

  const isPaid = (s: string) =>
    s.includes("完了") || s.includes("入金") || s.includes("済") || s.includes("成功");
  const isFailed = (s: string) =>
    s.includes("失敗") || s.includes("再請求") || s.includes("不能");

  if (method === "振替") {
    if (isPaid(bank) || isPaid(progress)) return "paid";
    if (isFailed(bank)) return "overdue";
  } else if (method === "請求書") {
    if (isPaid(progress)) return "paid";
  } else {
    if (isPaid(progress) || isPaid(bank)) return "paid";
  }

  if (today > due) return "overdue";
  return "unpaid";
}

function slug(s: string): string {
  return s.replace(/\s+/g, "").toLowerCase();
}

export function resolveClientId(name: string): string | null {
  if (!name) return null;
  const target = slug(name);
  const match = CLIENTS.find((c) => slug(c.name) === target);
  if (match) return match.id;
  const partial = CLIENTS.find(
    (c) => slug(c.name).includes(target) || target.includes(slug(c.name)),
  );
  return partial ? partial.id : null;
}

export function rowToInvoice(row: SheetRow, month: string): SheetInvoice {
  const { issueDate, dueDate } = monthRange(month);
  const amount = parseAmount(row.amount);
  const status = mapStatus(row, dueDate);
  const paymentMethod = normalizePaymentMethod(row.paymentMethod);
  const id = `INV-${month.replace("-", "")}-${String(row.rowIndex).padStart(3, "0")}`;
  const clientId = resolveClientId(row.salonName);
  const brandCount = parseAmount(row.brandCount) || undefined;
  const storeCount = parseAmount(row.storeCount) || undefined;
  const adSpend = parseAmount(row.adSpend) || undefined;
  const minAmount = parseAmount(row.minAmount) || undefined;
  const operationFeeExTax = parseAmount(row.operationFeeExTax) || undefined;
  const operationFeeIncTax = parseAmount(row.operationFeeIncTax) || undefined;

  return {
    id,
    clientId,
    clientName: row.salonName,
    issueDate,
    dueDate,
    amount,
    status,
    items: [
      {
        label: paymentMethod === "振替" ? "広告運用代行費（口座振替）" : "広告運用代行費",
        quantity: 1,
        unitPrice: amount,
      },
    ],
    paymentMethod,
    subscriberId: row.subscriberId || undefined,
    payeeName: row.payeeName || undefined,
    note: row.note || undefined,
    subscriptionStatus: row.subscriptionStatus || undefined,
    marketer: row.marketer || undefined,
    brandCount,
    storeCount,
    progress: row.progress || undefined,
    bankTransferProgress: row.bankTransferProgress || undefined,
    otherAdSpendUrl: row.otherAdSpendUrl || undefined,
    adSpend,
    minAmount,
    operationFeeExTax,
    operationFeeIncTax,
  };
}

type GasBackend = "stores" | "billing";

// Return the {url, token} to use for a given backend.
// The billing backend prefers its dedicated env vars but falls back to the
// shared SHEETS_GAS_URL / SHEETS_GAS_TOKEN so setups with a single spreadsheet
// keep working.
function backendConfig(backend: GasBackend): {
  url?: string;
  token?: string;
} {
  if (backend === "billing") {
    return {
      url:
        process.env.SHEETS_GAS_URL_BILLING || process.env.SHEETS_GAS_URL,
      token:
        process.env.SHEETS_GAS_TOKEN_BILLING || process.env.SHEETS_GAS_TOKEN,
    };
  }
  return {
    url: process.env.SHEETS_GAS_URL,
    token: process.env.SHEETS_GAS_TOKEN,
  };
}

export function isBackendConfigured(backend: GasBackend): boolean {
  const cfg = backendConfig(backend);
  return Boolean(cfg.url && cfg.token);
}

function isConfigured(): boolean {
  return isBackendConfigured("stores");
}

// GAS へのリクエストを AbortController でタイムアウト付きラップする。
// タイムアウトなし fetch だと GAS が遅延した際に Vercel の 10 秒制限まで
// 待たされ、その間ページには何も表示されずフリーズに見える。
// 8 秒でアボートすれば、UI 側にエラーを伝えて再読み込みボタンを出せる。
// (Vercel Hobby の関数上限 10s に対して 2s の余裕を持たせる)
//
// リトライ方針:
//   - 5xx: 1 回だけ短時間 (2s) リトライ (通常は即エラーで戻ってくるため無害)
//   - ネットワーク切断: 同上
//   - タイムアウト (AbortError): 再試行しても Vercel 上限を超える危険があるため即失敗
//   - 4xx: リトライしても意味がないのでそのまま返す
async function fetchGas(
  url: string,
  init: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
  timeoutMs: number = 8000,
): Promise<Response | null> {
  // 1 回目: 通常タイムアウト
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) return res;
    // 5xx: 短時間だけリトライ (通常は即失敗なので Vercel 上限は超えない)
    if (res.status >= 500) {
      return retryOnce(url, init, 2000) ?? res;
    }
    return res;
  } catch (err) {
    clearTimeout(timer);
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError");
    if (isAbort) {
      // タイムアウトなら残り時間が少ないためリトライしない。
      const host = safeHost(url);
      console.warn(`[sheets] fetch timeout after ${timeoutMs}ms host=${host}`);
      return null;
    }
    // ネットワーク切断はリトライ 1 回
    const retried = await retryOnce(url, init, 2000);
    if (retried) return retried;
    console.warn("[sheets] fetch failed after retry", err);
    return null;
  }
}

async function retryOnce(
  url: string,
  init: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
  timeoutMs: number,
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    clearTimeout(timer);
    return res.ok ? res : null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

// URL からホスト部分だけ抜き出す (ログ用)。トークン等が漏れないようにする。
function safeHost(u: string): string {
  try {
    return new URL(u).host;
  } catch {
    return "unknown";
  }
}

// 最終手段のフォールバック用: 最後に成功したフェッチ結果をモジュール変数に
// 保持しておく。GAS がタイムアウトした際、真っ白ではなく直近のデータを
// 表示する (最大 30 分)。Vercel サーバレスコンテナが暖まっている間だけ有効。
const STALE_CACHE_TTL_MS = 30 * 60 * 1000;
type StaleEntry<T> = { at: number; value: T };
const staleCache = new Map<string, StaleEntry<unknown>>();

function readStale<T>(key: string): T | null {
  const entry = staleCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > STALE_CACHE_TTL_MS) {
    staleCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function writeStale<T>(key: string, value: T): void {
  staleCache.set(key, { at: Date.now(), value });
}

// 新システム移行タブの 1 レコード。subscriberId を主キーに sattou 全ユーザー共有。
export type MigrationStatusRecord = {
  clientName: string;
  completed: boolean;
  migrationDate: string;
  plannedDate: string;
  note: string;
};

// 直近 12 ヶ月分の請求書シートを横断的にスキャンして、
// 過去に一度でも「解約」または「マーケのみ」表記が付いたことのある
// 加入者識別番号の集合を返す。
// /system-migration で「解約済みクライアントを除外する」目的で使う。
export async function fetchCancelledSubscriberIds(): Promise<Set<string>> {
  const cancelled = new Set<string>();
  const months: string[] = [];
  const d = new Date();
  // currentBillingMonth (今月 + 1) から 12 ヶ月遡って月キーを組み立てる。
  d.setMonth(d.getMonth() + 1);
  for (let i = 0; i < 12; i++) {
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
    d.setMonth(d.getMonth() - 1);
  }

  const results = await Promise.all(
    months.map((m) => fetchInvoicesForMonthStrict(m)),
  );
  results.forEach((rows) => {
    rows.forEach((r) => {
      const sid = (r.subscriberId ?? "").trim();
      if (!sid) return;
      const sub = (r.subscriptionStatus ?? "").trim();
      if (sub === "マーケのみ" || sub.includes("解約")) {
        cancelled.add(sid);
      }
    });
  });
  return cancelled;
}

// 新システム移行の画面用に「最新のクライアント一覧」を取得。
// 移行作業は月を跨いだ運用なので、月ごとに違う一覧が出ると使いづらい。
// currentBillingMonth から順に遡って最初にクライアント行がある月のシートを使う。
export async function fetchClientsForMigration(): Promise<InvoicesFetchResult & {
  month: string;
}> {
  const months: string[] = [];
  const d = new Date();
  // currentBillingMonth (今月 + 1) から出発して最大 6 ヶ月遡る。
  d.setMonth(d.getMonth() + 1);
  for (let i = 0; i < 6; i++) {
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
    d.setMonth(d.getMonth() - 1);
  }
  for (const m of months) {
    const result = await fetchInvoicesFromSheetWithMeta(m);
    if (result.rows.length > 0) {
      return { ...result, month: m };
    }
  }
  // 全て空 (=シート未整備) の場合は最新月を返してタブなし警告を出す。
  const fallback = await fetchInvoicesFromSheetWithMeta(months[0]);
  return { ...fallback, month: months[0] };
}

// 全ユーザー共有の「新システム移行」タブを読み込む。
// 返り値: { [subscriberId]: MigrationStatusRecord }
// GAS 側でタブが無ければ自動作成されるので、初回でも空マップが返る。
export async function fetchMigrationStatuses(): Promise<
  Record<string, MigrationStatusRecord>
> {
  const cfg = backendConfig("billing");
  if (!cfg.url || !cfg.token) return {};

  const url = new URL(cfg.url);
  url.searchParams.set("token", cfg.token);
  url.searchParams.set("action", "migrations");

  // 他ユーザーの更新を確実に取り込むため、キャッシュはタグ経由で無効化。
  // 更新 API 側で revalidateTag("migrations-sheet") を呼ぶことで
  // 次回リクエストは必ず GAS を叩き直す。
  const res = await fetchGas(url.toString(), {
    next: { revalidate: 30, tags: ["migrations-sheet"] },
  });
  if (!res || !res.ok) return {};
  try {
    const data = (await res.json()) as {
      migrations?: Record<string, MigrationStatusRecord>;
      error?: string;
    };
    if (data.error) return {};
    return data.migrations ?? {};
  } catch (err) {
    console.warn("[sheets] migrations json parse failed", err);
    return {};
  }
}

// 「解約追加」タブの 1 行。手動入力の解約 (ブランド内 1 店舗だけの解約など)。
export type ManualCancellation = {
  id: string; // uuid、主キー
  month: string; // YYYY-MM (解約月)
  salonName: string;
  storeName: string;
  subscriberId: string;
  payeeName: string;
  marketer: string;
  note: string;
};

// 全ユーザー共有の「解約追加」タブを読み込む。
// GAS 側でタブが無ければ自動作成されるので、初回でも空配列が返る。
export async function fetchManualCancellations(): Promise<
  ManualCancellation[]
> {
  const cfg = backendConfig("billing");
  if (!cfg.url || !cfg.token) return [];

  const url = new URL(cfg.url);
  url.searchParams.set("token", cfg.token);
  url.searchParams.set("action", "manualCancellations");

  const res = await fetchGas(url.toString(), {
    next: { revalidate: 30, tags: ["cancellations-manual"] },
  });
  if (!res || !res.ok) return [];
  try {
    const data = (await res.json()) as {
      cancellations?: ManualCancellation[];
      error?: string;
    };
    if (data.error) return [];
    return data.cancellations ?? [];
  } catch (err) {
    console.warn("[sheets] manual cancellations json parse failed", err);
    return [];
  }
}

export type InvoicesFetchResult = {
  rows: SheetInvoice[];
  sheetName?: string;
  expectedSheets: string[];
  sheetMatched: boolean;
  // GAS 呼び出しがタイムアウト/エラーで空データを返した場合に true。
  failed?: boolean;
};

// 内部関数: sheet 名とマッチ判定も返すバージョン。診断表示に使う。
export async function fetchInvoicesFromSheetWithMeta(
  month: string = currentMonth(),
): Promise<InvoicesFetchResult> {
  const expectedSheets = strictSheetPatternsForMonth(month);
  const empty: InvoicesFetchResult = {
    rows: [],
    expectedSheets,
    sheetMatched: false,
  };
  const cfg = backendConfig("billing");
  if (!cfg.url || !cfg.token) return empty;

  const url = new URL(cfg.url);
  url.searchParams.set("token", cfg.token);
  url.searchParams.set("month", month);

  // ページ遷移 (/clients ↔ /ads など) を速くするために 60 秒キャッシュ。
  // 双方向同期の鮮度は次の 3 経路で確保している:
  //   1. sattou 側の書き戻し成功時 → /api/invoices/update が revalidateTag
  //   2. タブフォーカス復帰時       → クライアントが /api/invoices/revalidate を叩いてから refresh
  //   3. 「シート更新」ボタン       → 同上
  // これにより、無編集の単純なページ切り替えはキャッシュヒットで瞬時、
  // 何か変化があった直後は必ず最新を取り直す構成になっている。
  const staleKey = `invoices:${month}`;
  const res = await fetchGas(url.toString(), {
    next: { revalidate: 60, tags: ["invoices-sheet"] },
  });
  if (!res) {
    // タイムアウトまたはリトライ後もネットワーク失敗。直近成功データがあれば
    // それを表示し、UI 側でシルバー枠のバナーを出す。
    const stale = readStale<InvoicesFetchResult>(staleKey);
    if (stale) return { ...stale, failed: true };
    return { ...empty, failed: true };
  }
  if (!res.ok) {
    console.warn(`[sheets] GAS responded ${res.status}`);
    const stale = readStale<InvoicesFetchResult>(staleKey);
    if (stale) return { ...stale, failed: true };
    return { ...empty, failed: true };
  }
  try {
    const data = (await res.json()) as {
      rows?: SheetRow[];
      sheet?: string;
      error?: string;
    };
    if (data.error) {
      console.warn(`[sheets] GAS error: ${data.error}`);
      const stale = readStale<InvoicesFetchResult>(staleKey);
      if (stale) return { ...stale, failed: true };
      return { ...empty, failed: true };
    }
    const sheetName = data.sheet;
    const sheetMatched = !!sheetName && expectedSheets.includes(sheetName);
    const rows = data.rows ?? [];
    const invoices = rows
      .filter((r) => r.salonName && r.salonName.trim())
      .map((r) => rowToInvoice(r, month))
      .sort((a, b) => {
        const na = parseInt(a.subscriberId ?? "", 10);
        const nb = parseInt(b.subscriberId ?? "", 10);
        const aFin = Number.isFinite(na);
        const bFin = Number.isFinite(nb);
        if (aFin && bFin) return na - nb;
        if (aFin) return -1;
        if (bFin) return 1;
        return (a.subscriberId ?? "").localeCompare(b.subscriberId ?? "");
      });
    const result: InvoicesFetchResult = {
      rows: invoices,
      sheetName,
      expectedSheets,
      sheetMatched,
    };
    writeStale(staleKey, result);
    return result;
  } catch (err) {
    console.warn("[sheets] json parse failed", err);
    const stale = readStale<InvoicesFetchResult>(staleKey);
    if (stale) return { ...stale, failed: true };
    return { ...empty, failed: true };
  }
}

export async function fetchInvoicesFromSheet(
  month: string = currentMonth(),
): Promise<SheetInvoice[]> {
  const { rows } = await fetchInvoicesFromSheetWithMeta(month);
  return rows;
}

// 「希望月の請求書シート」を取りに行き、失敗 or 存在しない場合は前月に
// 遡ってデータを探す。月ごとの請求書シートがまだ作られていない時期
// (例: 11月中に 12月請求のシートがまだ無い) でも /ads や /clients が
// 空にならないようにするための保険。
//
// 返り値:
//   - result: 実際にデータを取得できた月のフェッチ結果
//   - actualMonth: データが見つかった月 (YYYY-MM)。希望月と違えば fallback 済み。
//   - fellBackFrom: フォールバックが発生した場合、元の希望月。無ければ undefined。
export async function fetchInvoicesWithFallback(
  preferredMonth: string,
  maxFallback: number = 3,
): Promise<{
  result: InvoicesFetchResult;
  actualMonth: string;
  fellBackFrom?: string;
}> {
  const months = buildMonthFallbackList(preferredMonth, maxFallback);
  let primary: InvoicesFetchResult | null = null;
  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    const r = await fetchInvoicesFromSheetWithMeta(m);
    if (i === 0) primary = r;
    const hasRows = r.rows.length > 0;
    const tabOk = r.sheetMatched !== false; // undefined は許容
    // 希望月がヒットしていれば即返す。失敗 or 不一致 or 空なら次へ。
    if (hasRows && tabOk && !r.failed) {
      if (i === 0) {
        return { result: r, actualMonth: m };
      }
      return { result: r, actualMonth: m, fellBackFrom: preferredMonth };
    }
  }
  // 全月で取れなかった場合は希望月の結果 (空 or 失敗) をそのまま返す。
  return {
    result: primary ?? {
      rows: [],
      expectedSheets: strictSheetPatternsForMonth(preferredMonth),
      sheetMatched: false,
      failed: true,
    },
    actualMonth: preferredMonth,
  };
}

// 希望月から始めて 1 ヶ月ずつ遡った月文字列の配列を作る。
function buildMonthFallbackList(preferredMonth: string, n: number): string[] {
  const list: string[] = [];
  const [y, m] = preferredMonth.split("-").map((s) => parseInt(s, 10));
  const d = new Date(y, m - 1, 1);
  for (let i = 0; i < n; i++) {
    list.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
    d.setMonth(d.getMonth() - 1);
  }
  return list;
}

// Sheet names that legitimately map to a specific month. Excludes generic
// fallback names (like "請求管理") so we can tell when the GAS returned
// the active sheet as a fallback for a month whose tab doesn't exist.
export function strictSheetPatternsForMonth(month: string): string[] {
  const [y, m] = month.split("-");
  const mNum = parseInt(m, 10);
  const opMonth = mNum === 1 ? 12 : mNum - 1;
  return [
    month,
    `${y}年${mNum}月_請求管理`,
    `${y}年${mNum}月`,
    `${y}年請求書${mNum}月`,
    `${y}年請求書${mNum}月（${opMonth}月稼働）`,
    `${y}年請求書${mNum}月(${opMonth}月稼働)`,
  ];
}

// Fetch a specific month's invoices, returning [] when GAS falls back to an
// unrelated sheet (i.e. the requested tab doesn't exist). Used by
// multi-month aggregation views like /cancellations.
export async function fetchInvoicesForMonthStrict(
  month: string,
): Promise<SheetInvoice[]> {
  const cfg = backendConfig("billing");
  if (!cfg.url || !cfg.token) return [];

  const url = new URL(cfg.url);
  url.searchParams.set("token", cfg.token);
  url.searchParams.set("month", month);

  const res = await fetchGas(url.toString(), {
    next: { revalidate: 60, tags: ["invoices-sheet"] },
  });
  if (!res || !res.ok) return [];
  try {
    const data = (await res.json()) as {
      rows?: SheetRow[];
      sheet?: string;
      error?: string;
    };
    if (data.error) return [];
    const expected = strictSheetPatternsForMonth(month);
    if (!data.sheet || !expected.includes(data.sheet)) return [];
    return (data.rows ?? [])
      .filter((r) => r.salonName && r.salonName.trim())
      .map((r) => rowToInvoice(r, month));
  } catch (err) {
    console.warn("[sheets] strict json parse failed", err);
    return [];
  }
}

export async function fetchDashboardTotals(
  month: string = currentMonth(),
): Promise<DashboardTotals> {
  const empty: DashboardTotals = {
    configured: false,
    month,
    revenue: 0,
    customerCount: 0,
    brandCount: 0,
    storeCount: 0,
    operationFeeExTax: 0,
    operationFeeIncTax: 0,
    transferCount: 0,
    invoiceCount: 0,
    cancelledCount: 0,
    unpaidCount: 0,
    unpaidAmount: 0,
  };
  const cfg = backendConfig("billing");
  if (!cfg.url || !cfg.token) return empty;

  const url = new URL(cfg.url);
  url.searchParams.set("token", cfg.token);
  url.searchParams.set("month", month);

  const res = await fetchGas(url.toString(), {
    next: { revalidate: 60, tags: ["invoices-sheet"] },
  });
  if (!res) {
    return { ...empty, configured: true, failed: true };
  }
  if (!res.ok) {
    console.warn(`[sheets] GAS responded ${res.status}`);
    return { ...empty, configured: true, failed: true };
  }
  try {
    const data = (await res.json()) as {
      rows?: SheetRow[];
      sheet?: string;
      error?: string;
    };
    if (data.error) {
      console.warn(`[sheets] GAS error: ${data.error}`);
      return { ...empty, configured: true, failed: true };
    }
    const rows = (data.rows ?? []).filter(
      (r) => r.salonName && r.salonName.trim(),
    );
    return {
      configured: true,
      month,
      sheetName: data.sheet,
      revenue: rows.reduce((s, r) => s + parseAmount(r.amount), 0),
      customerCount: rows.length,
      brandCount: rows.reduce((s, r) => s + parseAmount(r.brandCount), 0),
      storeCount: rows.reduce((s, r) => s + parseAmount(r.storeCount), 0),
      operationFeeExTax: rows.reduce(
        (s, r) => s + parseAmount(r.operationFeeExTax),
        0,
      ),
      operationFeeIncTax: rows.reduce(
        (s, r) => s + parseAmount(r.operationFeeIncTax),
        0,
      ),
      transferCount: rows.filter((r) =>
        (r.paymentMethod ?? "").includes("振替"),
      ).length,
      invoiceCount: rows.filter((r) =>
        (r.paymentMethod ?? "").includes("請求書"),
      ).length,
      cancelledCount: rows.filter((r) =>
        (r.subscriptionStatus ?? "").includes("解約"),
      ).length,
      // /clients の未入金判定に揃える: 請求書払い かつ 「入金確認済み」でも「請求なし」でもない行。
      unpaidCount: rows.filter((r) => {
        const pm = (r.paymentMethod ?? "").includes("請求書");
        const progress = (r.progress ?? "").trim();
        return pm && progress !== "入金確認済み" && progress !== "請求なし";
      }).length,
      unpaidAmount: rows.reduce((s, r) => {
        const pm = (r.paymentMethod ?? "").includes("請求書");
        const progress = (r.progress ?? "").trim();
        const isUnpaid =
          pm && progress !== "入金確認済み" && progress !== "請求なし";
        return isUnpaid ? s + parseAmount(r.amount) : s;
      }, 0),
    };
  } catch (err) {
    console.warn("[sheets] dashboard json parse failed", err);
    return { ...empty, configured: true, failed: true };
  }
}


// 指定年の 1月〜12月の請求書シートを横断スキャンし、年間総計を返す。
// ダッシュボード最下部で「年間売上サマリー」を表示するために使う。
// 12 ヶ月を並列に取る (fetchDashboardTotals 経由。各月は 60 秒キャッシュ済み)。
export type YearlyTotals = {
  year: number;
  // 税込/税抜両方。各月の合計をそのまま積み上げたもの。
  revenueIncTax: number;
  revenueExTax: number;
  operationFeeIncTax: number;
  operationFeeExTax: number;
  systemRevenueIncTax: number;
  systemRevenueExTax: number;
  // データが取れた月の数 (0〜12)。空の月は集計から除外されるので、
  // 「何ヶ月分の合計か」を UI に表示するのに使う。
  monthsFound: number;
  // 月ごとの総売上 (税込)。棒グラフ等の拡張用に残しておく。
  perMonth: Array<{ month: string; revenueIncTax: number; opFeeIncTax: number }>;
};

export async function fetchYearlyTotals(year: number): Promise<YearlyTotals> {
  const months: string[] = [];
  for (let m = 1; m <= 12; m++) {
    months.push(`${year}-${String(m).padStart(2, "0")}`);
  }
  const results = await Promise.all(months.map((m) => fetchDashboardTotals(m)));

  let revenueIncTax = 0;
  let operationFeeIncTax = 0;
  let operationFeeExTax = 0;
  let monthsFound = 0;
  const perMonth: YearlyTotals["perMonth"] = [];

  results.forEach((r, i) => {
    const month = months[i];
    const rev = r.configured && !r.failed ? r.revenue : 0;
    const opInc = r.configured && !r.failed ? r.operationFeeIncTax : 0;
    const opEx = r.configured && !r.failed ? r.operationFeeExTax : 0;
    if (r.configured && !r.failed && r.customerCount > 0) {
      monthsFound++;
      revenueIncTax += rev;
      operationFeeIncTax += opInc;
      operationFeeExTax += opEx;
    }
    perMonth.push({ month, revenueIncTax: rev, opFeeIncTax: opInc });
  });

  // 税抜きは税込みから 10% 割戻し。運用代行費は実データに税抜き列があれば
  // それを優先、無ければ割戻し。
  const revenueExTax = Math.round(revenueIncTax / 1.1);
  const opFeeExFinal =
    operationFeeExTax > 0
      ? operationFeeExTax
      : Math.round(operationFeeIncTax / 1.1);
  const systemRevenueIncTax = Math.max(revenueIncTax - operationFeeIncTax, 0);
  const systemRevenueExTax = Math.max(revenueExTax - opFeeExFinal, 0);

  return {
    year,
    revenueIncTax,
    revenueExTax,
    operationFeeIncTax,
    operationFeeExTax: opFeeExFinal,
    systemRevenueIncTax,
    systemRevenueExTax,
    monthsFound,
    perMonth,
  };
}

// Build a subscriberId → salonName lookup by scanning the most recent N
// billing months. The most recent month's mapping wins in case of drift.
// Used by /store-additions and /new-registrations to auto-fill the brand
// name field when the operator types an existing subscriber id.
export async function fetchSubscriberBrandMap(
  monthsToScan: number = 6,
): Promise<Record<string, string>> {
  const cfg = backendConfig("billing");
  if (!cfg.url || !cfg.token) return {};

  const months: string[] = [];
  const d = new Date();
  // Start from the current billing month (今月+1) and walk backwards.
  d.setMonth(d.getMonth() + 1);
  for (let i = 0; i < monthsToScan; i++) {
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    );
    d.setMonth(d.getMonth() - 1);
  }

  const results = await Promise.all(
    months.map((m) => fetchInvoicesForMonthStrict(m)),
  );

  const map: Record<string, string> = {};
  // months is newest-first; iterate in that order and keep the first hit so
  // the newest sheet wins.
  results.forEach((rows) => {
    rows.forEach((r) => {
      const sid = (r.subscriberId ?? "").trim();
      if (!sid) return;
      if (map[sid]) return;
      const name = (r.clientName ?? "").trim();
      if (!name) return;
      map[sid] = name;
    });
  });
  return map;
}

export type StoreSheetRow = {
  order: number;
  identifier: string;
  clientId: string | null;
  clientName: string;
  url: string;
  cancelled: string;
  marketer: string;
  systemDelivery: string;
  legacyUser: boolean;
  hpbLinked: string;
  initialSheetUrl: string;
};

function isTruthyFlag(v: unknown): boolean {
  if (v === true) return true;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (!s || s === "false" || s === "no" || s === "0") return false;
    return true;
  }
  return false;
}

function formatDeliveryDate(v: unknown): string {
  if (v == null || v === "" || v === 0) return "";
  const s = typeof v === "number" ? String(v) : String(v).trim();
  if (!s) return "";

  // ISO or slash: 2026-10-15 / 2026/10/15
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${parseInt(m[2], 10)}/${parseInt(m[3], 10)} 導入済み`;

  // Japanese: 10月15日 (with or without suffix)
  m = s.match(/^(\d{1,2})月(\d{1,2})日/);
  if (m) return `${parseInt(m[1], 10)}/${parseInt(m[2], 10)} 導入済み`;

  // Slash: 10/15 or 10/15/2026
  m = s.match(/^(\d{1,2})[/](\d{1,2})/);
  if (m) return `${parseInt(m[1], 10)}/${parseInt(m[2], 10)} 導入済み`;

  return s;
}

export type StoreSheetResult = {
  configured: boolean;
  sheetName?: string;
  rows: StoreSheetRow[];
  // GAS 呼び出しがタイムアウト/エラーで空データを返した場合に true。
  failed?: boolean;
};

// Reinterpret the sheet columns for the "sattou導入店舗" view:
//   A → order        (was salonName in billing mapping)
//   E → clientName   (was subscriberId)
//   F → url          (was payeeName)
//   Q → identifier   (was marketer)
//   N → hpbLinked    (was bankTransferProgress; often ✓)
//   P → cancelled/継続 (was subscriptionStatus)
export async function fetchStoresFromSheet(
  month: string = currentMonth(),
): Promise<StoreSheetResult> {
  const cfg = backendConfig("stores");
  if (!cfg.url || !cfg.token) return { configured: false, rows: [] };

  const url = new URL(cfg.url);
  url.searchParams.set("token", cfg.token);
  url.searchParams.set("month", month);

  const staleKey = `stores:${month}`;
  const res = await fetchGas(url.toString(), {
    next: { revalidate: 60, tags: ["invoices-sheet"] },
  });
  if (!res) {
    const stale = readStale<StoreSheetResult>(staleKey);
    if (stale) return { ...stale, failed: true };
    return { configured: true, rows: [], failed: true };
  }
  if (!res.ok) {
    console.warn(`[sheets] GAS responded ${res.status}`);
    const stale = readStale<StoreSheetResult>(staleKey);
    if (stale) return { ...stale, failed: true };
    return { configured: true, rows: [], failed: true };
  }
  try {
    const data = (await res.json()) as {
      rows?: SheetRow[];
      sheet?: string;
      error?: string;
    };
    if (data.error) {
      console.warn(`[sheets] GAS error: ${data.error}`);
      const stale = readStale<StoreSheetResult>(staleKey);
      if (stale) return { ...stale, failed: true };
      return { configured: true, sheetName: data.sheet, rows: [], failed: true };
    }
    const rows = (data.rows ?? []).filter(
      (r) => (r.subscriberId ?? "").trim() || (r.salonName ?? "").trim(),
    );
    const stores: StoreSheetRow[] = rows.map((r, i) => {
      const clientName =
        (r.subscriberId ?? "").trim() ||
        (typeof r.salonName === "string" ? r.salonName.trim() : "") ||
        "—";
      const identifier = (r.marketer ?? "").trim();
      const urlValue = (r.payeeName ?? "").trim();
      const orderRaw =
        typeof r.salonName === "string" ? parseInt(r.salonName, 10) : NaN;
      const order = Number.isFinite(orderRaw) ? orderRaw : i + 1;
      const hpbLinked = (r.bankTransferProgress ?? "").trim() || "—";
      const clientId = resolveClientId(clientName);
      const systemDelivery = formatDeliveryDate(r.amount);
      return {
        order,
        identifier,
        clientId,
        clientName,
        url: urlValue,
        cancelled: "",
        marketer: identifier,
        systemDelivery,
        legacyUser: isTruthyFlag(r.legacyUser),
        hpbLinked,
        initialSheetUrl: (r.otherAdSpendUrl ?? "").trim(),
      };
    });
    const result: StoreSheetResult = {
      configured: true,
      sheetName: data.sheet,
      rows: stores,
    };
    writeStale(staleKey, result);
    return result;
  } catch (err) {
    console.warn("[sheets] stores json parse failed", err);
    const stale = readStale<StoreSheetResult>(staleKey);
    if (stale) return { ...stale, failed: true };
    return { configured: true, rows: [], failed: true };
  }
}

export async function findInvoiceById(id: string): Promise<SheetInvoice | null> {
  const m = id.match(/^INV-(\d{4})(\d{2})-/);
  if (!m) return null;
  const month = `${m[1]}-${m[2]}`;
  const rows = await fetchInvoicesFromSheet(month);
  return rows.find((r) => r.id === id) ?? null;
}
