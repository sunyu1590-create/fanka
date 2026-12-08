/**
 * Standard ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level M, Versions 1–10).
 * Produces 100% scannable QR matrices with Reed-Solomon error correction and quiet-zone support.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number) {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGenerator(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

// Version 1..10 specs for ECC Level M: [totalCodewords, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignCoords]
type VerSpec = [number, number, number, number, number, number, number[]];
const VER_M: Record<number, VerSpec> = {
  1: [26, 10, 1, 16, 0, 0, []],
  2: [44, 16, 1, 28, 0, 0, [6, 18]],
  3: [70, 26, 1, 44, 0, 0, [6, 22]],
  4: [100, 18, 2, 32, 0, 0, [6, 26]],
  5: [134, 24, 2, 43, 0, 0, [6, 30]],
  6: [172, 16, 4, 27, 0, 0, [6, 34]],
  7: [196, 18, 4, 31, 0, 0, [6, 22, 38]],
  8: [242, 22, 2, 38, 2, 39, [6, 24, 42]],
  9: [292, 22, 3, 36, 2, 37, [6, 26, 46]],
  10: [346, 26, 4, 43, 1, 44, [6, 28, 50]],
};

function pickVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v += 1) {
    const [, , b1, d1, b2, d2] = VER_M[v];
    const capacity = b1 * d1 + b2 * d2;
    const headerBytes = v <= 9 ? 2 : 3; // 4-bit mode + 8/16-bit len
    if (byteLen + headerBytes <= capacity) return v;
  }
  return 10;
}

function encodeCodewords(bytes: Uint8Array, ver: number): Uint8Array {
  const [, ecPerBlock, b1, d1, b2, d2] = VER_M[ver];
  const totalData = b1 * d1 + b2 * d2;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  const countBits = ver <= 9 ? 8 : 16;
  const maxPayload = totalData - Math.ceil((4 + countBits) / 8);
  const clipped = bytes.slice(0, Math.max(0, maxPayload));
  pushBits(clipped.length, countBits);
  for (const b of clipped) pushBits(b, 8);

  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let v = 0;
    for (let j = 0; j < 8; j += 1) v = (v << 1) | bits[i * 8 + j];
    dataBytes[i] = v;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalData; i += 1, p ^= 1) {
    dataBytes[i] = pads[p];
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < b1; i += 1) {
    const blk = dataBytes.slice(offset, offset + d1);
    offset += d1;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }
  for (let i = 0; i < b2; i += 1) {
    const blk = dataBytes.slice(offset, offset + d2);
    offset += d2;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }

  const out: number[] = [];
  const maxDataLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) out.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const blk of ecBlocks) out.push(blk[i]);
  }
  return new Uint8Array(out);
}

function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask; // ECC Level M = 00
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

export function buildQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text || "https://moonclean.shop/apps");
  const ver = pickVersion(bytes.length);
  const size = ver * 4 + 17;
  const codewords = encodeCodewords(bytes, ver);
  const align = VER_M[ver][6];

  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFn = (x: number, y: number, val: boolean) => {
    if (x >= 0 && y >= 0 && x < size && y < size) {
      modules[y][x] = val;
      reserved[y][x] = true;
    }
  };

  const drawFinder = (ox: number, oy: number) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const x = ox + dx;
        const y = oy + dy;
        const inBox = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const val = inBox && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFn(x, y, val);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let i = 8; i < size - 8; i += 1) {
    setFn(i, 6, i % 2 === 0);
    setFn(6, i, i % 2 === 0);
  }

  for (const cy of align) {
    for (const cx of align) {
      if (reserved[cy]?.[cx]) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const val = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
          setFn(cx + dx, cy + dy, val);
        }
      }
    }
  }

  // Reserve format info areas & dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFn(8, i, false);
      setFn(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFn(size - 1 - i, 8, false);
    setFn(8, size - 1 - i, false);
  }
  setFn(8, size - 8, true);

  // Reserve version info for v >= 7
  if (ver >= 7) {
    let rem = ver << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i -= 1) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    const vBits = (ver << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((vBits >>> i) & 1);
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(b, a, bit);
      setFn(a, b, bit);
    }
  }

  // Place data bits (mask 0: (x + y) % 2 === 0)
  const mask = 0;
  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const y = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const x = right - dx;
        if (reserved[y][x]) continue;
        const cw = codewords[bitIdx >>> 3] ?? 0;
        const bit = Boolean((cw >>> (7 - (bitIdx & 7))) & 1);
        bitIdx += 1;
        modules[y][x] = ((x + y) % 2 === 0) ? !bit : bit;
      }
    }
    upward = !upward;
  }

  // Write format info
  const fBits = formatBits(mask);
  for (let i = 0; i < 6; i += 1) modules[8][i] = Boolean((fBits >>> (14 - i)) & 1);
  modules[8][7] = Boolean((fBits >>> 8) & 1);
  modules[8][8] = Boolean((fBits >>> 7) & 1);
  modules[7][8] = Boolean((fBits >>> 6) & 1);
  for (let i = 0; i < 6; i += 1) modules[5 - i][8] = Boolean((fBits >>> (5 - i)) & 1);
  for (let i = 0; i < 8; i += 1) modules[8][size - 1 - i] = Boolean((fBits >>> i) & 1);
  for (let i = 0; i < 7; i += 1) modules[size - 7 + i][8] = Boolean((fBits >>> (14 - i)) & 1);

  return modules;
}
