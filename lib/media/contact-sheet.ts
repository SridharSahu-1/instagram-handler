import sharp from "sharp";

// Preserve each entire photo and number it outside the image. A single image
// lets the reviewer compare the same pixels without three separate image-token charges.
export async function photoContactSheet(photos: Buffer[]) {
  if (!photos.length || photos.length > 3)
    throw new Error("Use one to three photo candidates");
  const cell = 576,
    label = 52,
    columns = photos.length === 1 ? 1 : 2;
  const rows = Math.ceil(photos.length / columns);
  const panels = await Promise.all(
    photos.map(async (photo, index) => {
      const image = await sharp(photo)
        .resize(cell, cell, { fit: "contain", background: "#101827" })
        .jpeg({ quality: 88 })
        .toBuffer();
      const number = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${label}"><rect width="100%" height="100%" fill="#101827"/><text x="20" y="36" font-family="Arial" font-size="30" fill="#ffffff">CANDIDATE ${index}</text></svg>`,
      );
      return [
        {
          input: number,
          left: (index % columns) * cell,
          top: Math.floor(index / columns) * (cell + label),
        },
        {
          input: image,
          left: (index % columns) * cell,
          top: Math.floor(index / columns) * (cell + label) + label,
        },
      ];
    }),
  );
  const canvas = sharp({
    create: {
      width: columns * cell,
      height: rows * (cell + label),
      channels: 3,
      background: "#101827",
    },
  }).composite(panels.flat());
  let bytes = await canvas.jpeg({ quality: 82 }).toBuffer();
  if (bytes.length > 700000)
    bytes = await sharp(bytes)
      .resize({ width: 1024, withoutEnlargement: true })
      .jpeg({ quality: 65 })
      .toBuffer();
  if (bytes.length > 700000)
    bytes = await sharp(bytes)
      .resize({ width: 800, withoutEnlargement: true })
      .jpeg({ quality: 60 })
      .toBuffer();
  if (bytes.length > 700000)
    throw new Error("Photo comparison image exceeds review limits");
  return bytes;
}
