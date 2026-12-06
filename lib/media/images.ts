import sharp from "sharp";
import type { Brand } from "../content/brand";
import type { Concept } from "../content/concepts";
const escape = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function wrap(text: string, max: number) {
  const lines: string[] = [];
  for (const word of text.split(/\s+/u)) {
    const chunks = Array.from(word).reduce<string[]>((a, c, i) => {
      const group = Math.floor(i / max);
      a[group] = (a[group] ?? "") + c;
      return a;
    }, []);
    for (const chunk of chunks) {
      if (
        lines.length &&
        Array.from(lines.at(-1)!).length + chunk.length + 1 <= max
      )
        lines[lines.length - 1] += ` ${chunk}`;
      else lines.push(chunk);
    }
  }
  return lines;
}
function textLines(
  text: string,
  x: number,
  y: number,
  size: number,
  max: number,
  color: string,
  weight = 400,
) {
  const font = /\p{Script=Devanagari}/u.test(text)
    ? "Noto Sans Devanagari,Arial,sans-serif"
    : "Arial,Helvetica,sans-serif";
  return wrap(text, max)
    .map(
      (line, i) =>
        `<text x="${x}" y="${y + i * size * 1.25}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(line)}</text>`,
    )
    .join("");
}
export async function renderSlide(input: {
  brand: Brand;
  slide: Concept["slides"][number];
  index: number;
  total: number;
  art?: Buffer;
  portrait?: boolean;
  fixture?: boolean;
}) {
  const { brand, slide, index, total } = input;
  const height = input.portrait ? 1920 : 1350;
  const title = wrap(slide.title, 25);
  if (title.length > 4 || wrap(slide.body, 35).length > 8)
    throw new Error("Slide copy is too dense; shorten it before rendering");
  const base =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"><rect width="1080" height="${height}" fill="#f7f7f2"/>
    <rect x="66" y="${input.portrait ? 180 : 65}" width="52" height="8" rx="4" fill="${brand.color}"/>
    ${textLines(brand.niche.toUpperCase(), 138, input.portrait ? 194 : 80, 17, 65, "#62665d", 600)}
    ${textLines(slide.title, 66, input.portrait ? 340 : 220, 66, 25, "#242623", 600)}
    ${textLines(slide.body, 66, (input.portrait ? 340 : 220) + title.length * 83 + 45, 35, 35, "#666a60")}
    <rect x="66" y="${height - 108}" width="948" height="1" fill="#dcded2"/>
    ${textLines(input.fixture ? "LOCAL PREVIEW / FIXTURE CONTENT" : "AN ORIGINAL IDEA, MADE USEFUL", 66, height - 65, 15, 60, "#74766d")}
    <text x="960" y="${height - 65}" text-anchor="end" font-family="Arial" font-size="18" fill="#242623">${index + 1} / ${total}</text></svg>`);
  let canvas = sharp(base);
  if (input.art) {
    const art = await sharp(input.art, { limitInputPixels: 25000000 })
      .resize(948, input.portrait ? 550 : 310, { fit: "cover" })
      .jpeg()
      .toBuffer();
    canvas = canvas.composite([
      { input: art, left: 66, top: height - (input.portrait ? 750 : 450) },
    ]);
  } else {
    const decoration = Buffer.from(
      `<svg width="948" height="${input.portrait ? 550 : 310}" xmlns="http://www.w3.org/2000/svg"><rect width="948" height="550" rx="26" fill="#e8e5f5"/><circle cx="474" cy="200" r="150" fill="none" stroke="${brand.color}" stroke-width="3"/><path d="M340 200 L590 200 M540 150 L590 200 L540 250" fill="none" stroke="#242623" stroke-width="7"/></svg>`,
    );
    canvas = canvas.composite([
      {
        input: decoration,
        left: 66,
        top: height - (input.portrait ? 750 : 450),
      },
    ]);
  }
  return canvas.jpeg({ quality: 92 }).toBuffer();
}
export async function validateImage(bytes: Buffer) {
  const meta = await sharp(bytes, { limitInputPixels: 25000000 }).metadata();
  if (
    meta.format !== "jpeg" ||
    !meta.width ||
    !meta.height ||
    meta.width > 2500 ||
    meta.height > 2500 ||
    bytes.length > 8 * 1024 * 1024
  )
    throw new Error("Image dimensions, encoding, or size are not publishable");
  return { width: meta.width, height: meta.height, format: meta.format };
}

/** Full-frame photographic layout. Live production never substitutes decoration. */
export async function renderPhotographicPost(input: {
  brand: Brand;
  slide: Concept["slides"][number];
  art: Buffer;
  index: number;
  total: number;
  credit: string;
  generated: boolean;
  portrait?: boolean;
}) {
  const height = input.portrait ? 1920 : 1350;
  const title = wrap(input.slide.title, 24),
    body = wrap(input.slide.body, 40);
  if (title.length > 3 || body.length > 4)
    throw new Error(
      "Shorten the photographic headline to 70 characters and body to 160 characters before rendering",
    );
  const start = height - (title.length * 78 + body.length * 42 + 175);
  const overlay =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"><defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#020817" stop-opacity=".7"/><stop offset=".25" stop-color="#020817" stop-opacity=".05"/><stop offset=".45" stop-color="#020817" stop-opacity=".4"/><stop offset="1" stop-color="#020817" stop-opacity=".95"/></linearGradient></defs>
 <rect width="1080" height="${height}" fill="url(#shade)"/>
 ${textLines(input.brand.niche.toUpperCase(), 70, 80, 20, 65, "#fff6e8", 600)}
 <rect x="70" y="${start - 35}" width="45" height="6" rx="3" fill="${input.brand.color}"/>
 ${textLines(input.slide.title, 70, start + 25, 62, 24, "#fff9f0", 700)}
 ${textLines(input.slide.body, 70, start + title.length * 78 + 45, 32, 40, "#e0e8f0")}
 ${textLines(`${input.generated ? "AI-generated illustration" : "Image"} · ${input.credit}`.slice(0, 110), 70, height - 66, 17, 65, "#c1cfdf")}
 <text x="1010" y="${height - 30}" text-anchor="end" font-family="Arial" font-size="17" fill="#d8e4ef">${input.index + 1} / ${input.total}</text></svg>`);
  return sharp(input.art, { limitInputPixels: 25000000 })
    .rotate()
    .resize(1080, height, { fit: "cover" })
    .composite([{ input: overlay }])
    .jpeg({ quality: 92 })
    .toBuffer();
}
