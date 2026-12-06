// Original procedural artwork: depth, lighting and parallax without remote assets.
export const cinematicDefs = `
<radialGradient id="space"><stop stop-color="#123c65"/><stop offset="1" stop-color="#020813"/></radialGradient>
<radialGradient id="ocean" cx=".27" cy=".22" r=".9"><stop stop-color="#5ac4ee"/><stop offset=".3" stop-color="#176aa9"/><stop offset=".7" stop-color="#082c62"/><stop offset="1" stop-color="#010a20"/></radialGradient>
<radialGradient id="shadow" cx=".18" cy=".23" r=".9"><stop offset=".38" stop-color="#030818" stop-opacity="0"/><stop offset="1" stop-color="#01030b" stop-opacity=".95"/></radialGradient>
<radialGradient id="pearl" cx=".27" cy=".2"><stop stop-color="#effaff"/><stop offset=".2" stop-color="#9cd7f8"/><stop offset=".65" stop-color="#285580"/><stop offset="1" stop-color="#081a36"/></radialGradient>
<radialGradient id="bluePearl" cx=".25" cy=".23"><stop stop-color="#e7ffff"/><stop offset=".2" stop-color="#65dcff"/><stop offset=".6" stop-color="#147bd6"/><stop offset="1" stop-color="#062e72"/></radialGradient>
<radialGradient id="sun"><stop stop-color="#fffde5"/><stop offset=".5" stop-color="#ffe8a8"/><stop offset="1" stop-color="#ffb457" stop-opacity="0"/></radialGradient>
<linearGradient id="day" x2="0" y2="1"><stop stop-color="#04256c"/><stop offset=".45" stop-color="#168bcc"/><stop offset=".8" stop-color="#8fe2ed"/><stop offset="1" stop-color="#fff1d6"/></linearGradient>
<linearGradient id="veil" x2="0" y2="1"><stop stop-color="#030914" stop-opacity="0"/><stop offset="1" stop-color="#030914" stop-opacity=".96"/></linearGradient>
<linearGradient id="topVeil" x2="0" y2="1"><stop stop-color="#020817" stop-opacity=".8"/><stop offset="1" stop-color="#020817" stop-opacity="0"/></linearGradient>
<linearGradient id="ray"><stop stop-color="#fff7d2" stop-opacity="0"/><stop offset=".5" stop-color="#fff7d2" stop-opacity=".9"/><stop offset="1" stop-color="#fff7d2" stop-opacity="0"/></linearGradient>`;
const point = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;
const dot = (x: number, y: number, r: number, color: string, opacity = 1) =>
  `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" fill="${color}" opacity="${opacity.toFixed(3)}"/>`;

function stars(time: number) {
  let s = "";
  for (let i = 0; i < 95; i++) {
    const x = (i * 173.37 + Math.sin(time * 0.07) * (i % 9)) % 1080;
    const y = (i * 97.13) % 1920;
    s += dot(
      x,
      y,
      i % 7 === 0 ? 2 : 1,
      "#d3e8ff",
      0.25 + (0.35 * (1 + Math.sin(i + time * 0.6))) / 2,
    );
  }
  return s;
}
function sunlight(time: number, progress: number) {
  let svg = '<rect width="1080" height="1920" fill="url(#day)"/>';
  const x = 770 - progress * 35,
    y = 820 - progress * 20;
  svg += dot(x, y, 230, "url(#sun)") + dot(x, y, 45, "#fff8dc");
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + time * 0.025;
    svg += `<path d="M ${x + Math.cos(a) * 80} ${y + Math.sin(a) * 80} L ${x + Math.cos(a) * 800} ${y + Math.sin(a) * 800}" fill="none" stroke="#fff4ce" stroke-opacity=".12" stroke-width="${3 + (i % 3)}"/>`;
  }
  return svg;
}
function wave(
  x: number,
  y: number,
  length: number,
  time: number,
  color: string,
  period: number,
  amplitude: number,
) {
  let path = "";
  for (let i = 0; i <= length; i += 10)
    path += `${i === 0 ? "M" : "L"} ${point(x + i, y + Math.sin(i / period - time * 5) * amplitude)} `;
  return `<path d="${path}" fill="none" stroke="${color}" stroke-width="22" opacity=".06"/><path d="${path}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" opacity=".85"/>`;
}
function molecules(time: number, progress: number) {
  const yaw = time * 0.13;
  const objects = Array.from({ length: 24 }, (_, i) => {
    const a = i * 2.39996 + yaw,
      z = Math.sin(a) * 280;
    const perspective = 850 / (850 + z);
    return {
      x: 540 + Math.cos(a) * (210 + (i % 5) * 90) * perspective,
      y: 940 + (((i * 113) % 780) - 390) * perspective,
      z,
      r: (18 + (i % 4) * 7) * perspective,
    };
  }).sort((a, b) => b.z - a.z);
  let s = "";
  for (const m of objects) {
    const opacity = Math.max(0.2, 1 - (m.z + 280) / 900);
    s += `<g opacity="${opacity}"><path d="M ${m.x - m.r * 0.5} ${m.y} l ${m.r * 1.7} ${m.r * 0.6}" stroke="#9ad7f0" stroke-width="${m.r * 0.38}"/>`;
    s +=
      dot(m.x, m.y, m.r, "url(#pearl)") +
      dot(m.x + m.r * 1.1, m.y + m.r * 0.4, m.r * 0.72, "url(#bluePearl)") +
      "</g>";
  }
  const impact = { x: 565 + Math.sin(time * 0.35) * 25, y: 935 };
  s += wave(-100, 935, 650, time, "#fff7dc", 70, 5);
  s += dot(impact.x, impact.y, 110 + Math.sin(time * 5) * 15, "#54bfff", 0.04);
  for (let i = 0; i < 9; i++) {
    const angle = (i * Math.PI * 2) / 9 + 0.2;
    const len = 240 + (i % 3) * 70;
    s += `<g transform="translate(${impact.x} ${impact.y}) rotate(${(angle * 180) / Math.PI})">${wave(0, 0, len, time + i, "#64caff", 21, 12)}</g>`;
    const t = (time * 0.7 + i / 9) % 1;
    s += dot(
      impact.x + Math.cos(angle) * len * t,
      impact.y + Math.sin(angle) * len * t,
      9,
      "#b5f4ff",
      1 - t * 0.6,
    );
  }
  s += `<text x="90" y="1330" fill="#7fd6ff" font-size="36" font-weight="700" letter-spacing="3">BLUE SCATTERS MORE</text>
  <text x="90" y="1380" fill="#8ba4bd" font-size="24">Schematic molecules · not to scale</text>`;
  s += `<g transform="translate(${progress * -20} 0)">${wave(impact.x, 1140, 560, time, "#ff9b86", 90, 9)}</g>`;
  return s;
}
function landscape(time: number, progress: number) {
  let s = `<rect width="1080" height="1920" fill="url(#day)"/>
  <ellipse cx="890" cy="755" rx="230" ry="230" fill="url(#sun)"/>
  <circle cx="890" cy="755" r="45" fill="#fff7db"/>
  <path d="M -150 1440 L 140 1030 L 320 1270 L 600 960 L 810 1260 L 1090 990 L 1250 1460 Z" fill="#86b6c7"/>
  <path d="M 460 1125 L 600 960 L 710 1115 L 630 1085 L 597 1040 L 560 1090 Z" fill="#d6eef0" opacity=".7"/>`;
  for (let layer = 0; layer < 3; layer++) {
    const speed = 8 + layer * 9;
    for (let i = 0; i < 4; i++) {
      const x = ((i * 380 + time * speed + layer * 110) % 1550) - 250,
        y = 830 + layer * 150 + (i % 2) * 40;
      s += `<g opacity="${0.35 + layer * 0.12}">`;
      for (let k = 0; k < 5; k++)
        s += `<ellipse cx="${x + k * 40}" cy="${y - Math.sin(k) * 13}" rx="${55 + layer * 8}" ry="${20 + (k % 2) * 12}" fill="#e8f8fb"/>`;
      s += "</g>";
    }
  }
  s += `<g transform="translate(${-progress * 45} 0)"><path d="M -100 1580 Q 260 1180 560 1410 T 1200 1320 L 1200 1920 L -100 1920 Z" fill="#256a7a"/>
  <path d="M -100 1720 Q 140 1440 510 1640 T 1200 1490 L 1200 1920 L -100 1920 Z" fill="#0c3b4d"/>
  <path d="M -100 1860 Q 260 1560 700 1760 T 1250 1690 L 1250 1920 L -100 1920 Z" fill="#082c3e"/></g>`;
  for (let i = 0; i < 7; i++) {
    const x = ((i * 177 + time * (15 + i * 2)) % 1300) - 100,
      y = 1040 + Math.sin(time * 0.8 + i) * 30 + (i % 3) * 50;
    s += `<path d="M ${x - 12} ${y + 3} q 6 -8 12 -3 q 6 -5 12 3" fill="none" stroke="#1e526e" stroke-width="3" opacity=".6"/>`;
  }
  return s;
}
export function cinematicVisuals(
  kind: "kinetic" | "scattering",
  phase: number,
  time: number,
  progress: number,
  accent: string,
) {
  if (kind === "scattering" && phase === 2) return landscape(time, progress);
  const background = `<rect width="1080" height="1920" fill="url(#space)"/>${stars(time)}`;
  if (kind === "scattering")
    return (
      background +
      (phase === 0 ? sunlight(time, progress) : molecules(time, progress))
    );
  let s = background;
  // Generic topics retain explicitly illustrative abstract motion, never invented footage.
  for (let i = 0; i < 18; i++) {
    const a = time * 0.18 + i * 0.7,
      r = 180 + i * 15,
      x = 540 + Math.cos(a) * r,
      y = 1030 + Math.sin(a) * r * 0.6;
    s += `<ellipse cx="540" cy="1030" rx="${r}" ry="${r * 0.6}" transform="rotate(${i * 10} 540 1030)" fill="none" stroke="${accent}" stroke-opacity=".1" stroke-width="2"/>`;
    s += dot(
      x,
      y,
      15 + (i % 3) * 10,
      i % 3 === 0 ? "url(#bluePearl)" : "url(#pearl)",
      0.75,
    );
  }
  return s;
}
