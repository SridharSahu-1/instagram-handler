import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { ffmpeg } from "./video";

export const catSceneSchema = z
  .object({
    location: z.enum(["station", "waiting room", "street", "garden", "home"]),
    action: z.enum([
      "walk",
      "run",
      "jump",
      "crouch",
      "sleep",
      "sniff",
      "carry",
      "drop",
      "look",
    ]),
    prop: z.enum(["none", "red mitten", "ball", "leaf"]),
    rain: z.boolean(),
  })
  .refine(
    (scene) =>
      !["carry", "drop"].includes(scene.action) || scene.prop !== "none",
    {
      message: "Carrying or dropping requires a visible prop",
    },
  );
export type CatScene = z.infer<typeof catSceneSchema>;

const sets: Record<
  CatScene["location"],
  { sky: string; floor: string; set: string }
> = {
  station: {
    sky: "#182942",
    floor: "#3e4050",
    set: '<path d="M0 120H540V178H0ZM45 165h20v467H45zm419 0h20v467h-20z" fill="#121b2e"/><path d="M300 480h212v20H300zm-13 26h218v30H287zm16 30h13v79h-13zm174 0h13v79h-13z" fill="#bf7e58"/><circle cx="110" cy="232" r="55" fill="url(#glow)"/><circle cx="110" cy="232" r="13" fill="#ffd494"/>',
  },
  "waiting room": {
    sky: "#5c394b",
    floor: "#6f4848",
    set: '<rect x="39" y="160" width="232" height="320" rx="30" fill="#273852" stroke="#b88170" stroke-width="14"/><path d="M155 163v317M42 320h226" stroke="#b88170" stroke-width="8"/><path d="M297 483h220v49H297zm-10 49h230v23H287zm16 23h13v66h-13zm186 0h13v66h-13z" fill="#bf7e58"/><circle cx="402" cy="270" r="130" fill="url(#glow)"/><circle cx="402" cy="270" r="17" fill="#ffd494"/>',
  },
  street: {
    sky: "#26384f",
    floor: "#48566b",
    set: '<path d="M0 585V355h135v230zm145 0V273h158v312zm173 0V378h222v207z" fill="#17253c"/><path d="M28 401h46v60H28zm154-65h70v80h-70zm188 87h55v58h-55z" fill="#e9ad73"/><path d="M0 615h540v26H0Z" fill="#9e7f80"/>',
  },
  garden: {
    sky: "#4b7e8b",
    floor: "#365761",
    set: '<circle cx="415" cy="225" r="63" fill="#ffe2a1"/><path d="M0 570Q110 370 238 561Q375 396 540 552V659H0z" fill="#466f72"/><path d="M0 595q75-124 157 12q105-93 186 15q110-100 197-18v69H0z" fill="#244b4b"/>',
  },
  home: {
    sky: "#614454",
    floor: "#745352",
    set: '<rect x="51" y="160" width="170" height="280" rx="75" fill="#405676" stroke="#c3957d" stroke-width="12"/><path d="M136 166v272M60 293h150" stroke="#c3957d" stroke-width="8"/><path d="M290 562q0-85 49-85h143q45 0 45 85v57H290z" fill="#8b677f"/><ellipse cx="202" cy="671" rx="202" ry="42" fill="#a86a65"/>',
  },
};

export function catAnimationSvg(input: CatScene, seconds: number) {
  const scene = catSceneSchema.parse(input);
  const bg = sets[scene.location];
  const traveling = ["walk", "run", "jump", "carry", "drop"].includes(
    scene.action,
  );
  const travelTime =
    scene.action === "jump" ? 1.75 : scene.action === "run" ? 2.6 : 4;
  const progress = Math.max(0, Math.min(1, (seconds - 0.25) / travelTime));
  const eased = progress * progress * (3 - 2 * progress);
  const x = traveling ? 108 + eased * 275 : 270;
  const sprint = scene.action === "run" || scene.action === "jump";
  const step =
    Math.sin(seconds * (sprint ? 19 : 11)) *
    (sprint ? 28 : 17) *
    (traveling && progress < 1 ? 1 : 0);
  const jump =
    scene.action === "jump"
      ? 132 * Math.max(0, Math.sin(progress * Math.PI))
      : 0;
  const resting = scene.action === "sleep" || scene.action === "crouch";
  const dropping = scene.action === "drop" && progress >= 0.82;
  const holds =
    (scene.action === "carry" || scene.action === "drop") && !dropping;
  const nod = ["sniff", "drop", "crouch"].includes(scene.action)
    ? Math.sin(seconds * 3) * 7 + 14
    : Math.sin(seconds * 1.9) * 4;
  const blink = seconds % 3.1 > 2.96 || scene.action === "sleep";
  const prop = (cx: number, cy: number) => {
    if (scene.prop === "red mitten")
      return `<g transform="translate(${cx} ${cy})"><path d="M-9 7q-20-7-12-17q6-4 11 3v-18q0-13 13-12q13 0 13 13v31q0 9-12 9H-8Z" fill="#c55055"/><path d="M-11 3h28v5h-28z" fill="#f6d0b1"/></g>`;
    if (scene.prop === "ball")
      return `<circle cx="${cx}" cy="${cy}" r="15" fill="#e8a25f" stroke="#6e5163" stroke-width="3"/>`;
    if (scene.prop === "leaf")
      return `<path d="M${cx - 18} ${cy}q13-31 36-17q-4 31-36 17" fill="#a5be79"/>`;
    return "";
  };
  const rain =
    scene.rain && ["station", "street", "garden"].includes(scene.location)
      ? Array.from({ length: 30 }, (_, i) => {
          const rx = ((i * 103 + seconds * 24) % 570) - 15;
          const ry = (i * 157 + seconds * (172 + (i % 4) * 20)) % 960;
          return `<path d="M${rx.toFixed(1)} ${ry.toFixed(1)}l-12 34" stroke="#bad7e6" opacity=".23" stroke-width="2"/>`;
        }).join("")
      : "";
  const legs = resting
    ? '<ellipse cx="22" cy="30" rx="56" ry="12" fill="#e8a068"/>'
    : [-44, -28, 29, 48]
        .map(
          (leg, index) =>
            `<path d="M0 0v30q0 10 10 10h8" transform="translate(${leg} 19) rotate(${index % 2 ? step : -step})" stroke="${index % 2 ? "#e8a068" : "#b86751"}" stroke-width="14" fill="none" stroke-linecap="round"/>`,
        )
        .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960">
    <defs><radialGradient id="glow"><stop stop-color="#ffc993" stop-opacity=".67"/><stop offset="1" stop-color="#ffc993" stop-opacity="0"/></radialGradient></defs>
    <rect width="540" height="960" fill="${bg.sky}"/>
    ${bg.set}<path d="M0 630H540V960H0Z" fill="${bg.floor}"/>
    <path d="M0 709H540M0 805H540" stroke="#a28883" stroke-width="2" opacity=".24"/>
    <ellipse cx="${x}" cy="653" rx="${Math.max(36, 75 - jump / 4)}" ry="11" fill="#111928" opacity=".35"/>
    ${!holds ? prop(scene.action === "drop" ? 464 : 375, 624) : ""}
    <g transform="translate(${x} ${(resting ? 617 : 591) - jump + (step ? Math.abs(step) / 5 : 0)})">
      <path d="M-60 1q-48 6-54-35q-8-40-35 ${-34 + Math.sin(seconds * (resting ? 1.2 : 4)) * (resting ? 4 : 16)}" fill="none" stroke="#be6d53" stroke-width="15" stroke-linecap="round"/>
      ${legs}<ellipse cx="-12" cy="0" rx="67" ry="${resting ? 30 : 34 + Math.sin(seconds * 3) * 2}" fill="#df955f"/>
      <path d="M-43-28q2 15 14 20m11-23q3 13 11 20M6-32q2 14 12 20" fill="none" stroke="#b76550" stroke-width="7" stroke-linecap="round"/>
      <g transform="translate(53 ${resting || scene.action === "sniff" ? 1 : -23}) rotate(${nod})">
        <path d="M-29-11l-4-45q16 0 28 21m26 6q9-19 25-24l-4 46" fill="#da895a"/>
        <path d="M-29-35l-2-15 15 14m53-1 6-11-2 16" fill="#f3a192"/>
        <ellipse cx="3" cy="0" rx="40" ry="31" fill="#e8a068"/>
        <path d="M-6-28l6 15m9-16 6 14" stroke="#b76550" stroke-width="4" stroke-linecap="round"/>
        ${blink ? '<path d="M9 0q5 5 11 0" stroke="#4d3544" stroke-width="3" fill="none"/>' : '<ellipse cx="16" cy="0" rx="5" ry="7" fill="#3c594e"/>'}
        <ellipse cx="29" cy="13" rx="15" ry="10" fill="#ffe2b6"/><path d="M33 7h9l-5 5Z" fill="#5e4050"/>
        ${holds ? prop(54, 31) : ""}
      </g>
    </g>${rain}
    <text x="270" y="93" text-anchor="middle" fill="#fff2dc" opacity=".88" font-size="19" font-family="sans-serif" letter-spacing="4">ORIGINAL ANIMATED STORY</text>
  </svg>`;
}

export async function catAnimationFrames(scene: CatScene) {
  return Promise.all(
    [0.55, 2.15, 4.95].map((time) =>
      sharp(Buffer.from(catAnimationSvg(scene, time)))
        .jpeg({ quality: 80 })
        .toBuffer(),
    ),
  );
}

export async function renderCatAnimation(scene: CatScene) {
  const dir = await mkdtemp(join(tmpdir(), "ih-cat-animation-"));
  const fps = 15;
  try {
    for (let frame = 0; frame < 10 * fps; frame++) {
      const file = join(dir, `frame-${String(frame).padStart(4, "0")}.jpg`);
      await writeFile(
        file,
        await sharp(Buffer.from(catAnimationSvg(scene, frame / fps)))
          .jpeg({ quality: 82 })
          .toBuffer(),
      );
    }
    await ffmpeg(
      [
        "-y",
        "-framerate",
        String(fps),
        "-i",
        "frame-%04d.jpg",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "clip.mp4",
      ],
      dir,
    );
    return await readFile(join(dir, "clip.mp4"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
