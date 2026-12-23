/** G-03：政府資料開放平臺「中華民國政府行政機關辦公日曆表」 */
type Dataset = { result?: { distribution?: { resourceDescription?: string; resourceDownloadUrl?: string }[] } };

/** 依西元年挑出各年的檔案網址；排除 Google 專用，同年多個取最後一個（更新版） */
export function pickCalendarUrls(ds: Dataset, years: number[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const item of ds.result?.distribution ?? []) {
    const desc = item.resourceDescription ?? '';
    const m = /^(\d+)年中華民國政府行政機關辦公日曆表(\(.*更新\))?$/.exec(desc);
    if (!m || !item.resourceDownloadUrl) continue;
    const year = Number(m[1]) + 1911;
    if (years.includes(year)) out[year] = item.resourceDownloadUrl;
  }
  return out;
}

/** 抓指定年份的 CSV 原文；某年還沒公布就略過 */
export async function fetchHolidayCsvs(datasetUrl: string, years: number[], f: typeof fetch = fetch): Promise<string[]> {
  const res = await f(datasetUrl, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  const urls = pickCalendarUrls((await res.json()) as Dataset, years);
  const out: string[] = [];
  for (const url of Object.values(urls)) {
    const r = await f(url, { signal: AbortSignal.timeout(20000) });
    if (r.ok) out.push(await r.text());
  }
  if (out.length === 0) throw new Error('NO_DATA');
  return out;
}
