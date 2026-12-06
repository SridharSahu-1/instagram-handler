import sharp from "sharp";
import { z } from "zod";
import { wrap } from "./images";
import type { Brand } from "../content/brand";

export const diagramVersion = "explanatory-diagram-v2";
export const diagramSchema = z
  .object({
    title: z.string().trim().min(3).max(54),
    steps: z
      .array(
        z.object({
          label: z.string().trim().min(2).max(24),
          detail: z.string().trim().max(54),
        }),
      )
      .min(2)
      .max(3),
    links: z
      .array(
        z.object({
          label: z.string().trim().min(2).max(24),
          style: z.enum(["arrow", "blocked"]),
        }),
      )
      .min(1)
      .max(2),
    supportingQuote: z.string().trim().min(5).max(300),
  })
  .refine(
    (d) => d.links.length === d.steps.length - 1,
    "Each adjacent step needs one explicit relationship",
  );
export type Diagram = z.infer<typeof diagramSchema>;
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
const text = (
  value: string,
  x: number,
  y: number,
  size: number,
  width: number,
  color = "#e8efff",
) =>
  wrap(value, width)
    .map(
      (line, index) =>
        `<text x="${x}" y="${y + index * size * 1.25}" fill="${color}" font-size="${size}">${escape(line)}</text>`,
    )
    .join("");

// Only trusted shapes and escaped text: model output cannot supply SVG, code or URLs.
export function diagramSvg(
  input: Diagram,
  accent = "#7ccfff",
  animation?: { time: number; duration: number; heading?: boolean },
) {
  const diagram = diagramSchema.parse(input);
  const color = /^#[a-f0-9]{6}$/i.test(accent) ? accent : "#7ccfff";
  const start = diagram.steps.length === 2 ? 180 : 155;
  const gap = diagram.steps.length === 2 ? 470 : 275;
  const elapsed = animation?.time ?? 100;
  const stepDelay = animation
    ? Math.min(0.8, animation.duration / (diagram.steps.length + 2))
    : 0;
  const appear = (index: number) =>
    Math.max(0, Math.min(1, (elapsed - index * stepDelay) / 0.45));
  const boxes = diagram.steps
    .map((step, index) => {
      const y = start + index * gap;
      const opacity = appear(index),
        shift = (1 - opacity) * 32;
      const active =
        !animation ||
        index ===
          Math.min(
            diagram.steps.length - 1,
            Math.floor(Math.max(0, elapsed) / Math.max(stepDelay, 0.1)),
          );
      return `<g opacity="${opacity.toFixed(3)}" transform="translate(0 ${shift.toFixed(2)})">
      <rect x="110" y="${y}" width="860" height="185" rx="28" fill="#11243a" stroke="${active ? color : "#29445f"}" stroke-width="${active ? 3 : 1}"/>
      <rect x="110" y="${y}" width="8" height="185" rx="4" fill="${color}" opacity=".85"/>
      <circle cx="162" cy="${y + 53}" r="23" fill="${color}"/>
      <text x="162" y="${y + 61}" text-anchor="middle" fill="#081321" font-size="23" font-weight="700">${index + 1}</text>
      <text x="205" y="${y + 66}" fill="#f1f6ff" font-size="42" font-weight="700">${escape(step.label)}</text>
      ${text(step.detail, 205, y + 117, 30, 36, "#b8cadd")}
      </g>`;
    })
    .join("");
  const links = diagram.links
    .map((link, index) => {
      const y1 = start + index * gap + 185,
        y2 = start + (index + 1) * gap;
      const blocked = link.style === "blocked",
        stroke = blocked ? "#ff9a9e" : color;
      const opacity = appear(index + 0.65),
        length = Math.max(0, y2 - y1 - 24);
      const middle = (y1 + y2) / 2;
      return `<g opacity="${opacity.toFixed(3)}"><path d="M 540 ${y1 + 10} L 540 ${y2 - 14}" stroke="${stroke}" stroke-width="5" stroke-dasharray="${length}" stroke-dashoffset="${(length * (1 - opacity)).toFixed(2)}" fill="none"/>
      ${blocked ? `<circle cx="540" cy="${middle}" r="22" fill="#081321"/><path d="M 526 ${middle - 14} L 554 ${middle + 14} M 554 ${middle - 14} L 526 ${middle + 14}" stroke="${stroke}" stroke-width="6"/>` : `<path d="M 525 ${y2 - 30} L 540 ${y2 - 14} L 555 ${y2 - 30}" stroke="${stroke}" stroke-width="5" fill="none"/>`}
      <rect x="585" y="${middle - 25}" width="330" height="55" rx="15" fill="#11243a"/>
      ${text(link.label, 605, middle + 12, 29, 24, stroke)}</g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><defs><radialGradient id="diagramGlow"><stop stop-color="${color}" stop-opacity=".1"/><stop offset="1" stop-color="#081321" stop-opacity="0"/></radialGradient></defs><rect width="1080" height="1080" fill="#081321"/><ellipse cx="540" cy="500" rx="520" ry="480" fill="url(#diagramGlow)"/>
    <g font-family="Arial,Helvetica,Noto Sans Devanagari,sans-serif">${animation?.heading === false ? "" : text(diagram.title, 110, 65, 40, 34)}${links}${boxes}
    <text x="110" y="1030" fill="#b9c8db" font-size="22">GENERATED EXPLANATORY DIAGRAM · ILLUSTRATIVE</text></g></svg>`;
}
export const renderDiagram = (diagram: Diagram, accent: string) =>
  sharp(Buffer.from(diagramSvg(diagram, accent)))
    .jpeg({ quality: 94 })
    .toBuffer();

export async function renderDiagramPost(input: {
  brand: Brand;
  title: string;
  body: string;
  art: Buffer;
  index: number;
  total: number;
  portrait?: boolean;
}) {
  const height = input.portrait ? 1920 : 1350;
  const panel = input.portrait ? 920 : 720;
  const top = input.portrait ? 420 : 280;
  const art = await sharp(input.art)
    .resize(panel, panel, { fit: "contain" })
    .toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"><rect width="1080" height="${height}" fill="#081321"/><g font-family="Arial,Helvetica,Noto Sans Devanagari,sans-serif">
    ${text(input.brand.niche.toUpperCase(), 70, 75, 20, 65)}${text(input.title, 70, 150, 48, 30)}
    ${text(input.body, 70, top + panel + 55, 30, 48)}
    <text x="70" y="${height - 55}" fill="#b9c8db" font-size="19">GENERATED EXPLANATORY DIAGRAM · ${input.index + 1}/${input.total}</text></g></svg>`;
  return sharp(Buffer.from(svg))
    .composite([{ input: art, left: (1080 - panel) / 2, top }])
    .jpeg({ quality: 92 })
    .toBuffer();
}
