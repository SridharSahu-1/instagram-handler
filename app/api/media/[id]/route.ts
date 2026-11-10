import { database } from "@/lib/db";
import { getAsset, assetBytes } from "@/lib/media/store";
import { streamObject } from "@/lib/media/object-storage";
// Only final export assets are stored here. UUID URLs are intentionally fetchable by Meta.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id))
    return new Response("Not found", { status: 404 });
  try {
    const asset = await getAsset(await database(), id);
    if (asset.metadata.privateOriginal === true)
      return new Response("Not found", { status: 404 });
    if (asset.metadata.storage === "s3") {
      const range = request.headers.get("range");
      if (range && !/^bytes=\d+-\d*$/.test(range))
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${asset.bytes}` },
        });
      const upstream = await streamObject(asset.object_key, range);
      const headers = new Headers({
        "Content-Type": asset.mime,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "Accept-Ranges": "bytes",
      });
      for (const name of ["content-length", "content-range"])
        if (upstream.headers.has(name))
          headers.set(name, upstream.headers.get(name)!);
      return new Response(upstream.status === 416 ? null : upstream.body, {
        status: upstream.status,
        headers,
      });
    }
    const bytes = await assetBytes(asset);
    const headers = {
      "Content-Type": asset.mime,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
    };
    const range = request.headers.get("range");
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${bytes.length}` },
        });
      const start = Number(match[1]),
        end = match[2]
          ? Math.min(Number(match[2]), bytes.length - 1)
          : bytes.length - 1;
      if (start > end || start >= bytes.length)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${bytes.length}` },
        });
      return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
        status: 206,
        headers: {
          ...headers,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${bytes.length}`,
        },
      });
    }
    return new Response(new Uint8Array(bytes), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
