import sharp from "sharp";
import { wrap } from "./images";
import { diagramSvg, type Diagram } from "./diagrams";
import { cinematicDefs, cinematicVisuals } from "./cinematic";
import { photographicVisuals, type PhotographicPlate } from "./photographic";
import { skySubjectPhase, type SkySubject } from "./storyboard";

export const motionVersion = "motion-v5";
export const motionFps = 24;
export type MotionScene = {
  title: string;
  label: string;
  accent: string;
  index: number;
  total: number;
  kind: "kinetic" | "scattering";
  fixture: boolean;
  plate?: PhotographicPlate;
  subject?: SkySubject;
  diagram?: Diagram;
};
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
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};
/** Time-dependent vector artwork. No external media or provider calls. */
export function motionSvg(scene: MotionScene, time: number, duration: number) {
  if (
    scene.subject &&
    scene.plate &&
    (scene.plate.framing === "earth" || scene.plate.subject !== scene.subject)
  )
    throw new Error(
      "Photographic plate does not match the narrated visual subject; review this shot",
    );
  const accent = /^#[a-f\d]{6}$/i.test(scene.accent) ? scene.accent : "#ffae73";
  const entrance = smooth(time / 0.35),
    exit = smooth((duration - time) / 0.25);
  const opacity = entrance * exit;
  const progress = clamp(time / duration);
  const phase = scene.subject
    ? skySubjectPhase[scene.subject]
    : Math.min(2, Math.floor((scene.index / Math.max(1, scene.total)) * 3));
  const heading = scene.diagram?.title ?? scene.title;
  const title = wrap(heading.slice(0, 130), scene.diagram ? 29 : 25).slice(
    0,
    3,
  );
  const titleSize = scene.diagram ? 64 : title.length > 2 ? 68 : 82;
  const titleSvg = title
    .map((line, i) => {
      const reveal = smooth((time - i * 0.07) / 0.4);
      return `<text x="86" y="${255 + i * (titleSize + 12) + (1 - reveal) * 28}" fill="${i === title.length - 1 && phase === 0 ? "#84d8ff" : "#fff9ef"}" opacity="${reveal}" font-size="${titleSize}" font-weight="700" letter-spacing="-3">${escape(line)}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 1080 1920">
  <defs>${cinematicDefs}</defs>
  <rect width="1080" height="1920" fill="#030914"/>
  <g opacity="${opacity}">${scene.diagram && scene.plate?.diagram ? diagramSvg(scene.diagram, accent, { time, duration, heading: false }).replace('width="1080" height="1080"', 'x="45" y="500" width="990" height="990" viewBox="0 0 1080 1080"') : scene.plate ? photographicVisuals(scene.plate, scene.subject === "scattering" ? 1 : -1, time, progress) : cinematicVisuals(scene.kind, phase, time, progress, accent)}</g>
  <rect width="1080" height="450" fill="url(#topVeil)"/>
  <rect y="1420" width="1080" height="500" fill="url(#veil)"/>
  <g font-family="Arial,Helvetica,Noto Sans Devanagari,sans-serif" opacity="${opacity}">
  <rect x="86" y="115" width="32" height="7" rx="3" fill="${accent}"/>
  <text x="139" y="128" fill="#d3e2f0" font-size="23" letter-spacing="4">${escape(scene.label.slice(0, 24).toUpperCase())}</text>
  ${titleSvg}
  <rect x="86" y="${scene.diagram ? 455 : 540}" width="58" height="5" rx="2" fill="${accent}"/>
  <text x="160" y="${scene.diagram ? 465 : 550}" fill="#93abc3" font-size="20" letter-spacing="3">${scene.index === 0 ? "THE QUESTION" : scene.index === scene.total - 1 ? "THE TAKEAWAY" : "HOW IT WORKS"}</text>
  <text x="86" y="1750" fill="#a3b8ce" font-size="18" letter-spacing="1">${scene.plate ? escape(`${scene.plate.origin === "generated" ? "AI-generated plate" : "Source image"} · ${scene.plate.credit}`.slice(0, 90)) : scene.kind === "scattering" ? "ILLUSTRATIVE ANIMATION · NOT TO SCALE" : "ILLUSTRATIVE MOTION GRAPHICS"}</text>
  ${scene.fixture ? '<text x="86" y="1710" fill="#ffbd82" font-size="23">LOCAL FIXTURE · NOT FOR PUBLICATION</text>' : ""}
  <text x="86" y="1802" fill="#c6d9eb" font-size="22" letter-spacing="3">${String(scene.index + 1).padStart(2, "0")} / ${String(scene.total).padStart(2, "0")}</text>
  <rect x="86" y="1830" width="820" height="4" rx="2" fill="#59728d" opacity=".4"/>
  <rect x="86" y="1830" width="${820 * ((scene.index + progress) / Math.max(1, scene.total))}" height="4" rx="2" fill="${accent}"/>
  </g></svg>`;
}
export async function renderMotionFrame(
  scene: MotionScene,
  time: number,
  duration: number,
) {
  return sharp(Buffer.from(motionSvg(scene, time, duration)))
    .jpeg({ quality: 85 })
    .toBuffer();
}
