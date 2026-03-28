const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.join(__dirname, "..", "icons");

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcBuf = Buffer.alloc(4);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crc, 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, y * stride + stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function setPixel(buf, size, x, y, r, g, b, a = 255) {
  if (x < 0 || x >= size || y < 0 || y >= size) {
    return;
  }
  const i = (y * size + x) * 4;
  buf[i] = r;
  buf[i + 1] = g;
  buf[i + 2] = b;
  buf[i + 3] = a;
}

function fillCircle(buf, size, cx, cy, radius, color) {
  const r2 = radius * radius;
  const [cr, cg, cb, ca] = color;

  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        setPixel(buf, size, x, y, cr, cg, cb, ca);
      }
    }
  }
}

function strokeCircle(buf, size, cx, cy, radius, thickness, color) {
  const inner = Math.max(0, radius - thickness / 2);
  const outer = radius + thickness / 2;
  const inner2 = inner * inner;
  const outer2 = outer * outer;
  const [cr, cg, cb, ca] = color;

  for (let y = Math.floor(cy - outer); y <= Math.ceil(cy + outer); y += 1) {
    for (let x = Math.floor(cx - outer); x <= Math.ceil(cx + outer); x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= inner2 && d2 <= outer2) {
        setPixel(buf, size, x, y, cr, cg, cb, ca);
      }
    }
  }
}

function drawLine(buf, size, x0, y0, x1, y1, thickness, color) {
  const [cr, cg, cb, ca] = color;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));

  if (steps === 0) {
    fillCircle(buf, size, x0, y0, thickness / 2, color);
    return;
  }

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    for (let oy = -thickness; oy <= thickness; oy += 1) {
      for (let ox = -thickness; ox <= thickness; ox += 1) {
        if (ox * ox + oy * oy <= thickness * thickness) {
          setPixel(buf, size, Math.round(x + ox), Math.round(y + oy), cr, cg, cb, ca);
        }
      }
    }
  }
}

function fillRoundedRect(buf, size, x, y, w, h, radius, color) {
  const [cr, cg, cb, ca] = color;

  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      const left = px - x;
      const right = x + w - 1 - px;
      const top = py - y;
      const bottom = y + h - 1 - py;

      const dx = Math.max(0, radius - Math.min(left, right));
      const dy = Math.max(0, radius - Math.min(top, bottom));

      if (dx * dx + dy * dy <= radius * radius) {
        setPixel(buf, size, px, py, cr, cg, cb, ca);
      }
    }
  }
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4, 0);

  const pad = Math.max(1, Math.round(size * 0.08));
  const radius = Math.max(2, Math.round(size * 0.2));
  const cardW = size - pad * 2;
  const cardH = size - pad * 2;

  fillRoundedRect(rgba, size, pad, pad, cardW, cardH, radius, [22, 83, 190, 255]);

  const cx = size / 2;
  const cy = size / 2;
  const faceR = Math.round(size * 0.28);

  fillCircle(rgba, size, cx, cy, faceR, [255, 255, 255, 255]);
  strokeCircle(rgba, size, cx, cy, faceR, Math.max(1, Math.round(size * 0.05)), [229, 231, 235, 255]);

  const handColor = [245, 158, 11, 255];
  const secondColor = [239, 68, 68, 255];

  drawLine(
    rgba,
    size,
    Math.round(cx),
    Math.round(cy),
    Math.round(cx),
    Math.round(cy - faceR * 0.55),
    Math.max(1, Math.round(size * 0.03)),
    handColor
  );

  drawLine(
    rgba,
    size,
    Math.round(cx),
    Math.round(cy),
    Math.round(cx + faceR * 0.45),
    Math.round(cy + faceR * 0.15),
    Math.max(1, Math.round(size * 0.03)),
    handColor
  );

  drawLine(
    rgba,
    size,
    Math.round(cx),
    Math.round(cy),
    Math.round(cx - faceR * 0.2),
    Math.round(cy + faceR * 0.6),
    Math.max(1, Math.round(size * 0.02)),
    secondColor
  );

  fillCircle(rgba, size, cx, cy, Math.max(1, Math.round(size * 0.04)), [31, 41, 55, 255]);

  return encodePng(size, size, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const size of SIZES) {
  const png = renderIcon(size);
  fs.writeFileSync(path.join(OUT_DIR, `icon${size}.png`), png);
}

console.log(`Generated icons in ${OUT_DIR}`);
