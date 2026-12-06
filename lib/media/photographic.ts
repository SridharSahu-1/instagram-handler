import type { SkySubject } from "./storyboard";

export type PhotographicPlate = {
  image: Buffer;
  mime: "image/jpeg" | "image/png";
  framing: "earth" | "landscape" | "sunlight";
  origin: "photograph" | "generated";
  credit: string;
  subject?: SkySubject;
  diagram?: boolean;
};

/** A photographic plate with camera motion and restrained illustrative light VFX. */
export function photographicVisuals(
  plate: PhotographicPlate,
  phase: number,
  time: number,
  progress: number,
) {
  if (!plate.image.length || plate.image.length > 12 * 1024 * 1024)
    throw new Error("Photographic plate exceeds the size limit");
  if (plate.mime !== "image/jpeg" && plate.mime !== "image/png")
    throw new Error("Use JPEG or PNG photographic plates");
  const jpeg =
    plate.image[0] === 255 && plate.image[1] === 216 && plate.image[2] === 255;
  const png = plate.image
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (
    (plate.mime === "image/jpeg" && !jpeg) ||
    (plate.mime === "image/png" && !png)
  )
    throw new Error("Photographic plate signature does not match its format");
  const href = `data:${plate.mime};base64,${plate.image.toString("base64")}`;
  if (plate.diagram)
    return `<rect width="1080" height="1920" fill="#081321"/><image href="${href}" x="90" y="620" width="900" height="900" preserveAspectRatio="xMidYMid meet"/>`;
  let s = `<rect width="1080" height="1920" fill="${plate.framing === "earth" ? "#000000" : "#020710"}"/>`;
  if (plate.framing === "earth") {
    const size = 1640 + progress * 160;
    s += `<image href="${href}" x="${540 - size / 2 - progress * 50}" y="${390 - progress * 90}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`;
  } else {
    const width = 1180 + progress * 65,
      height = (width * 16) / 9;
    s += `<image href="${href}" x="${-50 - progress * 45}" y="${-30 - progress * 22}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>`;
  }
  if (phase === 1) {
    // Illustrative overlay on a photographic sky, not footage of actual photons.
    const colors = ["#ecf8ff", "#bfe5ff", "#73bfff"];
    for (let i = 0; i < 7; i++) {
      const angle = -1.2 + i * 0.4;
      let path = "";
      for (let j = 0; j <= 380; j += 12) {
        const wave = Math.sin(j / 21 - time * 4 + i) * 10;
        const x = 580 + Math.cos(angle) * j - Math.sin(angle) * wave;
        const y = 930 + Math.sin(angle) * j + Math.cos(angle) * wave;
        path += `${j === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)} `;
      }
      s += `<path d="${path}" fill="none" stroke="${colors[i % 3]}" stroke-width="3" opacity=".6"/>`;
      const p = (time * 0.45 + i / 7) % 1;
      s += `<circle cx="${580 + Math.cos(angle) * 380 * p}" cy="${930 + Math.sin(angle) * 380 * p}" r="4" fill="#d7f4ff" opacity="${1 - p}"/>`;
    }
    s +=
      '<path d="M -20 930 H 580" fill="none" stroke="#fff7db" stroke-width="4" opacity=".65"/>';
  }
  return s;
}
