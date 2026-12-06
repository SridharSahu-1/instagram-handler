import sharp from "sharp";
import { publicApiHeaders } from "../research/free-research";
export type StockPhoto = {
  id: string;
  title: string;
  creator: string;
  url: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  provider: string;
};
export function allowedMediaUrl(value: string) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      ([
        "upload.wikimedia.org",
        "thumb.wikimedia.org",
        "live.staticflickr.com",
        "images-assets.nasa.gov",
      ].includes(u.hostname) ||
        /^farm\d+\.staticflickr\.com$/.test(u.hostname))
    );
  } catch {
    return false;
  }
}
const plain = (value: string) =>
  value
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
async function searchOpenversePhotos(query: string): Promise<StockPhoto[]> {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.search = new URLSearchParams({
    q: query.slice(0, 160),
    license: "cc0,by,pdm",
    mature: "false",
    page_size: "20",
    source: "flickr,wikimedia,nasa",
  }).toString();
  const r = await fetch(url, {
    headers: publicApiHeaders,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok)
    throw new Error(
      `Automatic photo search is unavailable (HTTP ${r.status}). No upload is required; try again after the source recovers.`,
    );
  const body = (await r.json()) as {
    results?: {
      id: string;
      title: string;
      creator: string;
      url: string;
      foreign_landing_url: string;
      license: string;
      license_version: string;
      license_url: string;
      source: string;
      mature?: boolean;
      width?: number;
      height?: number;
    }[];
  };
  return (body.results ?? [])
    .filter(
      (p) =>
        !p.mature &&
        allowedMediaUrl(p.url) &&
        ["cc0", "by", "pdm"].includes(p.license) &&
        p.creator &&
        p.foreign_landing_url?.startsWith("https://") &&
        /^https:\/\/creativecommons\.org\/(licenses\/by\/|publicdomain\/)/.test(
          p.license_url,
        ) &&
        (!p.width || p.width >= 540) &&
        (!p.height || p.height >= 540),
    )
    .map((p) => ({
      id: p.id,
      title: plain(p.title).slice(0, 300),
      creator: plain(p.creator).slice(0, 180),
      url: p.url,
      sourceUrl: p.foreign_landing_url,
      license: `${p.license.toUpperCase()} ${p.license_version ?? ""}`.trim(),
      licenseUrl: p.license_url,
      provider: p.source,
    }));
}

export async function searchCommonsPhotos(
  query: string,
): Promise<StockPhoto[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query.slice(0, 160),
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1280",
    iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    format: "json",
    formatversion: "2",
  }).toString();
  const response = await fetch(url, {
    headers: publicApiHeaders,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(`Wikimedia photo search HTTP ${response.status}`);
  const body = (await response.json()) as {
    error?: unknown;
    query?: {
      pages?: {
        pageid: number;
        title: string;
        index?: number;
        imageinfo?: {
          url: string;
          thumburl?: string;
          descriptionurl: string;
          mime: string;
          width: number;
          height: number;
          thumbwidth?: number;
          thumbheight?: number;
          extmetadata?: Record<string, { value?: string }>;
        }[];
      }[];
    };
  };
  if (body.error) throw new Error("Wikimedia photo search unavailable");
  return (body.query?.pages ?? [])
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      if (
        !info ||
        !["image/jpeg", "image/png", "image/webp"].includes(info.mime)
      )
        return [];
      const metadata = info.extmetadata ?? {};
      const creator = plain(metadata.Artist?.value ?? "");
      let licenseUrl = metadata.LicenseUrl?.value ?? "";
      // Commons still supplies HTTP license links for some older uploads.
      licenseUrl = licenseUrl.replace(
        /^http:\/\/creativecommons\.org\//,
        "https://creativecommons.org/",
      );
      if (
        !/^https:\/\/creativecommons\.org\/(licenses\/by\/|publicdomain\/(zero|mark)\/)/.test(
          licenseUrl,
        )
      )
        return [];
      const mediaUrl = info.thumburl ?? info.url;
      const width = info.thumburl ? info.thumbwidth : info.width;
      const height = info.thumburl ? info.thumbheight : info.height;
      if (
        !creator ||
        !metadata.LicenseShortName?.value ||
        !allowedMediaUrl(mediaUrl) ||
        !info.descriptionurl?.startsWith("https://commons.wikimedia.org/") ||
        !width ||
        !height ||
        Math.min(width, height) < 540
      )
        return [];
      return [
        {
          id: `commons:${page.pageid}`,
          title: plain(page.title.replace(/^File:/, "")).slice(0, 300),
          creator: creator.slice(0, 180),
          url: mediaUrl,
          sourceUrl: info.descriptionurl,
          license: plain(metadata.LicenseShortName.value),
          licenseUrl,
          provider: "wikimedia",
        },
      ];
    });
}

export async function searchStockPhotos(query: string): Promise<StockPhoto[]> {
  const results = await Promise.allSettled([
    searchOpenversePhotos(query),
    searchCommonsPhotos(query),
  ]);
  results.forEach((result, index) => {
    if (result.status === "rejected")
      console.warn("Free photo catalog unavailable", {
        catalog: index === 0 ? "openverse" : "wikimedia",
      });
  });
  if (results.every((r) => r.status === "rejected"))
    throw new Error(
      "Free photo sources are temporarily unavailable. Try again later; no upload is required.",
    );
  const sources = results.map((r) => (r.status === "fulfilled" ? r.value : []));
  // Mix both catalogs so a lower-quality first catalog cannot hide the fallback.
  const photos: StockPhoto[] = [],
    seen = new Set<string>();
  for (let i = 0; i < Math.max(...sources.map((s) => s.length)); i++)
    for (const source of sources) {
      const photo = source[i];
      if (photo && !seen.has(photo.sourceUrl)) {
        seen.add(photo.sourceUrl);
        photos.push(photo);
      }
    }
  return photos;
}
export async function downloadStockPhoto(photo: StockPhoto) {
  if (!allowedMediaUrl(photo.url)) throw new Error("Untrusted image host");
  const r = await fetch(photo.url, {
    headers: publicApiHeaders,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (
    !r.ok ||
    !r.body ||
    Number(r.headers.get("content-length") ?? 0) > 8000000
  )
    throw new Error("Source photo unavailable or too large");
  const reader = r.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8000000)
        throw new Error("Source photo exceeds download limit");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const image = sharp(Buffer.concat(chunks), { limitInputPixels: 25000000 });
  const info = await image.metadata();
  if (
    !["jpeg", "png", "webp"].includes(info.format ?? "") ||
    !info.width ||
    !info.height ||
    Math.min(info.width, info.height) < 540
  )
    throw new Error("Source photo does not meet image requirements");
  return image
    .rotate()
    .resize({
      width: 1400,
      height: 1800,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 90 })
    .toBuffer();
}
