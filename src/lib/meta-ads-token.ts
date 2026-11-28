// Meta のアクセストークンの有効期限を取得する。
// Graph API の /debug_token にトークン自身を入れて問い合わせることで、
// expires_at (期限切れ時刻) や is_valid が返ってくる。
// 既に期限切れの場合はエラー文に「The token has expired on Monday, 09-Nov-26 17:15:41 PST」
// のような文字列が入るので、そこから期限日を抽出して表示する。

const META_GRAPH_URL = "https://graph.facebook.com/v22.0";

export type MetaTokenStatus =
  | {
      state: "valid";
      // 期限切れ時刻 (UNIX 秒)。無期限トークンの場合は undefined。
      expiresAt?: number;
      // 残り日数 (切り捨て)。無期限なら undefined。
      daysRemaining?: number;
      neverExpires: boolean;
    }
  | {
      state: "expired";
      // "Monday, 09-Nov-26 17:15:41 PST" 等、エラー文から抽出できた場合の期限日
      expiredAtRaw?: string;
    }
  | { state: "unknown"; errorMessage: string }
  | { state: "notConfigured" };

export async function fetchMetaTokenStatus(
  token: string | undefined,
): Promise<MetaTokenStatus> {
  if (!token) return { state: "notConfigured" };

  const url = new URL(`${META_GRAPH_URL}/debug_token`);
  url.searchParams.set("input_token", token);
  url.searchParams.set("access_token", token);

  try {
    const res = await fetch(url.toString(), {
      // 残り日数の表示は 1 時間程度古くても十分実用的なので長めにキャッシュ。
      next: { revalidate: 3600, tags: ["meta-token-status"] },
    });
    const text = await res.text();
    let data: {
      data?: {
        expires_at?: number;
        data_access_expires_at?: number;
        is_valid?: boolean;
        error?: { message?: string; code?: number };
      };
      error?: { message?: string; code?: number };
    } = {};
    try {
      data = JSON.parse(text);
    } catch {
      return { state: "unknown", errorMessage: text.slice(0, 200) };
    }

    // トップレベルの error (多くの場合 code=190 期限切れ)
    if (data.error) {
      const msg = data.error.message ?? "";
      const expiredAtRaw = extractExpiredAt(msg);
      if (data.error.code === 190 || /expired/i.test(msg)) {
        return { state: "expired", expiredAtRaw };
      }
      return { state: "unknown", errorMessage: msg.slice(0, 200) };
    }

    if (!data.data) {
      return { state: "unknown", errorMessage: "Empty response" };
    }
    const d = data.data;
    // debug_token 内の error.code=190 も期限切れを意味する
    if (d.error && (d.error.code === 190 || /expired/i.test(d.error.message ?? ""))) {
      return {
        state: "expired",
        expiredAtRaw: extractExpiredAt(d.error.message ?? ""),
      };
    }
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = d.expires_at;
    const neverExpires = expiresAt === 0 || expiresAt === undefined;
    // is_valid が false なら期限切れとして扱う
    if (d.is_valid === false) {
      return { state: "expired" };
    }
    const daysRemaining =
      !neverExpires && expiresAt
        ? Math.max(0, Math.floor((expiresAt - now) / 86400))
        : undefined;
    return {
      state: "valid",
      expiresAt: neverExpires ? undefined : expiresAt,
      daysRemaining,
      neverExpires,
    };
  } catch (err) {
    return {
      state: "unknown",
      errorMessage: err instanceof Error ? err.message : "Unknown",
    };
  }
}

// "The token has expired on Monday, 09-Nov-26 17:15:41 PST" のような文から
// "09-Nov-26 17:15:41 PST" 以降の部分を抽出する。失敗しても害は無い。
function extractExpiredAt(msg: string): string | undefined {
  const m = msg.match(/expired on\s+([A-Za-z]+,\s+[\d-]+\s+[\d:]+\s+[A-Z]+)/);
  return m?.[1];
}
