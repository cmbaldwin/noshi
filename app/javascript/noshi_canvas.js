// Draws a noshi. The preview, download, print sheet and saved thumbnails all go
// through render(), so what you see is what you print.
//
// Layout is always computed in 300 dpi paper pixels and scaled at the end.

export const PAPERS = {
  B5: { width: 3035, height: 2150, mm: [257, 182] },
  A4: { width: 3508, height: 2480, mm: [297, 210] },
  縦B5: { width: 2150, height: 3035, mm: [182, 257] },
  縦A4: { width: 2480, height: 3508, mm: [210, 297] },
};

const DPI = 300;
const PX_PER_PT = 1 / 0.75; // how font sizes have always been stored
const INK = "#111";
const ASCENT = 0.88; // TakaoPMincho: baseline position inside the em box
const LEADING = 1.08; // vertical distance between characters, in ems
const NAME_SPACING = 1.25; // distance between name columns, in ems

// Portrait paper carries three copies side by side, matching the artwork.
const COLUMNS = { landscape: [0.5], portrait: [0.1707, 0.504, 0.8374] };

// Space above and below the cord, as fractions of the paper height.
const OMOTEGAKI_ZONE = [0.05, 0.43];
const NAMES_ZONE = [0.6, 0.94];

// Noshi Vertical holds the vertical forms of ー, small kana, brackets and so on.
// Characters in neither font fall back to the system's mincho.
const FONT_STACK =
  '"Noshi Vertical", "Noshi Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif';

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
const characters = (text) =>
  Array.from(segmenter.segment(text.trim()), ({ segment }) => segment);

const advance = (character) => (character === " " ? 0.5 : LEADING);
const lengthInEms = (chars) => chars.reduce((sum, c) => sum + advance(c), 0);

export const isPortrait = (paperSize) => paperSize.startsWith("縦");

// Fonts are split by unicode-range, so ask for exactly the text being drawn.
export async function loadFonts(...texts) {
  const text = texts.join("") || "熨";
  await Promise.all(
    ["Noshi Vertical", "Noshi Mincho"].map((family) =>
      document.fonts.load(`20px "${family}"`, text)
    )
  ).catch(() => {}); // offline or blocked: the system mincho still works
}

const images = new Map();
export function loadImage(url) {
  if (!images.has(url)) {
    const image = new Image();
    image.src = url;
    const ready = image.decode().then(() => image);
    ready.catch(() => images.delete(url)); // allow a retry
    images.set(url, ready);
  }
  return images.get(url);
}

function placeBlock({ lines, size, zone, top, height, columnWidth }) {
  const longest = Math.max(...lines.map(lengthInEms));
  const available = (zone[1] - zone[0]) * height;
  const spacing = lines.length > 1 ? NAME_SPACING : 1;
  // Long text shrinks to stay clear of the cord and the neighbouring column.
  const fontSize = Math.min(
    size * PX_PER_PT,
    available / longest,
    columnWidth / (lines.length * spacing)
  );
  const blockHeight = longest * fontSize;
  const y = Math.min(
    top ?? zone[0] * height + (available - blockHeight) / 2,
    height - blockHeight
  );
  return { lines, fontSize, spacing: spacing * fontSize, y, height: blockHeight };
}

// Where each text block goes, in paper pixels. A block is null when empty.
export function layout(state) {
  const { width, height } = PAPERS[state.paperSize];
  const columns = COLUMNS[isPortrait(state.paperSize) ? "portrait" : "landscape"];
  const strips = columns.length > 1;
  const columnWidth = (width / columns.length) * (strips ? 0.92 : 0.6);
  // On strips the folded ornament sits right beside the occasion.
  const omotegakiWidth = strips ? width * 0.09 : columnWidth;
  const toPx = (position) => (position == null ? null : (position / 1000) * height);

  const omotegaki = state.preprinted ? [] : characters(state.omotegaki);
  const names = state.names.map(characters).filter((name) => name.length > 0);
  const common = { height, columnWidth };

  return {
    width,
    height,
    columns: columns.map((c) => c * width),
    omotegaki:
      omotegaki.length > 0
        ? placeBlock({
            ...common,
            columnWidth: omotegakiWidth,
            lines: [omotegaki],
            size: state.omotegakiSize,
            zone: OMOTEGAKI_ZONE,
            top: toPx(state.omotegakiY),
          })
        : null,
    names:
      names.length > 0
        ? placeBlock({
            ...common,
            lines: names,
            size: state.fontSize,
            zone: NAMES_ZONE,
            // Names hang from the top of their space rather than centring in it.
            top: toPx(state.namesY) ?? NAMES_ZONE[0] * height,
          })
        : null,
  };
}

function drawBlock(context, block, centre) {
  context.font = `${block.fontSize}px ${FONT_STACK}`;
  block.lines.forEach((chars, i) => {
    // The first name is the most senior and goes on the right.
    const x = centre + ((block.lines.length - 1) / 2 - i) * block.spacing;
    let y = block.y;
    chars.forEach((character) => {
      const box = advance(character) * block.fontSize;
      context.fillText(character, x, y + (box - block.fontSize) / 2 + ASCENT * block.fontSize);
      y += box;
    });
  });
}

export function render(canvas, state, image, pixelWidth) {
  const placed = layout(state);
  const scale = pixelWidth / placed.width;
  canvas.width = Math.round(pixelWidth);
  canvas.height = Math.round(placed.height * scale);

  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(scale, scale);
  context.imageSmoothingQuality = "high";

  if (image) {
    const cover = Math.max(placed.width / image.naturalWidth, placed.height / image.naturalHeight);
    const w = image.naturalWidth * cover;
    const h = image.naturalHeight * cover;
    context.drawImage(image, (placed.width - w) / 2, (placed.height - h) / 2, w, h);
  }

  context.fillStyle = INK;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  for (const block of [placed.omotegaki, placed.names]) {
    if (block) placed.columns.forEach((centre) => drawBlock(context, block, centre));
  }
  return placed;
}

// Canvas JPEGs carry no print resolution. Set it in the JFIF header so the file
// opens at its real paper size.
async function withPrintResolution(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (String.fromCharCode(...bytes.slice(6, 10)) !== "JFIF") return blob;
  bytes.set([1, DPI >> 8, DPI & 255, DPI >> 8, DPI & 255], 13);
  return new Blob([bytes], { type: "image/jpeg" });
}

// The finished noshi at exact paper size, 300 dpi, whatever the screen.
export async function toJPEG(state, imageUrl) {
  const [image] = await Promise.all([
    loadImage(imageUrl),
    loadFonts(state.omotegaki, ...state.names),
  ]);
  const canvas = document.createElement("canvas");
  render(canvas, state, image, PAPERS[state.paperSize].width);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
  if (!blob) throw new Error("The browser could not create the image");
  return withPrintResolution(blob);
}
