// Bytes and bits of a GoldSrc packet, for the client of a game server (spec 15). Little endian; bits run from the
// low end of each byte, as the engine writes them. Plain typed arrays: the page runs this too.

/** Grows as it is written. */
export class Writer {
  constructor(size = 256) {
    this.buf = new Uint8Array(size);
    this.length = 0;
    // The bits of the last byte that a bit write has used; 0 when the next write starts a byte.
    this.used = 0;
  }

  room(n) {
    if (this.length + n <= this.buf.length) return;
    const grown = new Uint8Array(Math.max(this.buf.length * 2, this.length + n));
    grown.set(this.buf.subarray(0, this.length));
    this.buf = grown;
  }

  u8(v) {
    this.room(1);
    this.used = 0;
    this.buf[this.length++] = v & 255;
    return this;
  }

  u16(v) { return this.u8(v).u8(v >> 8); }
  u32(v) { return this.u8(v).u8(v >> 8).u8(v >> 16).u8(v >>> 24); }

  bytes(bytes) {
    this.room(bytes.length);
    this.used = 0;
    this.buf.set(bytes, this.length);
    this.length += bytes.length;
    return this;
  }

  /** The characters of `s` as bytes below 256, then a zero. */
  string(s) {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i));
    return this.u8(0);
  }

  /** The low `n` bits of `v` (n up to 32), behind the bits before them. The next byte write starts a new byte. */
  bits(v, n) {
    let value = v >>> 0;
    let left = n;
    while (left > 0) {
      if (this.used === 0) {
        this.room(1);
        this.buf[this.length++] = 0;
      }
      const take = Math.min(8 - this.used, left);
      this.buf[this.length - 1] |= (value & ((1 << take) - 1)) << this.used;
      value = take === 32 ? 0 : value >>> take;
      this.used = (this.used + take) & 7;
      left -= take;
    }
    return this;
  }

  /** A sign bit, then the magnitude in the other n - 1 bits. */
  signed(v, n) {
    return this.bits(v < 0 ? 1 : 0, 1).bits(Math.abs(v), n - 1);
  }

  /** The next bit write starts a new byte. */
  align() {
    this.used = 0;
    return this;
  }

  done() {
    return this.buf.slice(0, this.length);
  }
}

export const u32At = (bytes, at) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;

export function putU32(bytes, at, v) {
  bytes[at] = v & 255;
  bytes[at + 1] = (v >>> 8) & 255;
  bytes[at + 2] = (v >>> 16) & 255;
  bytes[at + 3] = v >>> 24;
}

/** The characters of `bytes` as a string, one character a byte (ISO 8859-1), as `Buffer.toString('latin1')` gives. */
export function latin1(bytes) {
  let out = '';
  for (let at = 0; at < bytes.length; at += 4096) out += String.fromCharCode.apply(null, bytes.subarray(at, at + 4096));
  return out;
}

/**
 * Byte reads over one message block. `buf` is a Uint8Array or a Buffer of Node; the bytes and the strings that a
 * read gives are of the same kind (a part of `buf`, not a copy).
 */
export class Reader {
  constructor(buf, at = 0) {
    this.buf = buf;
    this.at = at;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  get done() { return this.at >= this.buf.length; }

  need(n) {
    // A negative count would move the place back: a loop with no end.
    if (!(n >= 0) || this.at + n > this.buf.length) throw new RangeError(`Read of ${n} bytes past the block end at ${this.at}.`);
  }

  u8() { this.need(1); return this.buf[this.at++]; }
  i8() { this.need(1); return this.view.getInt8(this.at++); }
  u16() { this.need(2); const v = this.view.getUint16(this.at, true); this.at += 2; return v; }
  i16() { this.need(2); const v = this.view.getInt16(this.at, true); this.at += 2; return v; }
  i32() { this.need(4); const v = this.view.getInt32(this.at, true); this.at += 4; return v; }
  u32() { this.need(4); const v = this.view.getUint32(this.at, true); this.at += 4; return v; }
  f32() { this.need(4); const v = this.view.getFloat32(this.at, true); this.at += 4; return v; }
  skip(n) { this.need(n); this.at += n; }
  bytes(n) { this.need(n); const v = this.buf.subarray(this.at, this.at + n); this.at += n; return v; }
  coord() { return this.i16() / 8; }

  string() {
    const end = this.buf.indexOf(0, this.at);
    if (end < 0) throw new RangeError(`Unterminated string at ${this.at}.`);
    const v = this.buf.subarray(this.at, end);
    this.at = end + 1;
    return v;
  }

  /** Bit reads from the current byte; `end()` moves to the next whole byte. */
  bits() { return new BitReader(this); }
}

export class BitReader {
  constructor(reader) {
    this.reader = reader;
    this.buf = reader.buf;
    this.pos = reader.at * 8;
  }

  read(n) {
    if (n === 0) return 0;
    if (this.pos + n > this.buf.length * 8) throw new RangeError(`Bit read of ${n} past the block end at bit ${this.pos}.`);
    let value = 0;
    let shift = 0;
    while (n > 0) {
      const byte = this.buf[this.pos >> 3];
      const offset = this.pos & 7;
      const take = Math.min(8 - offset, n);
      value += ((byte >> offset) & ((1 << take) - 1)) * 2 ** shift;
      shift += take;
      n -= take;
      this.pos += take;
    }
    return value;
  }

  bit() { return this.read(1); }

  /** A sign bit, then the magnitude in the other bits. */
  signed(n) {
    const sign = this.read(1);
    const v = this.read(n - 1);
    return sign ? -v : v;
  }

  string() {
    const out = [];
    for (;;) {
      const c = this.read(8);
      if (c === 0) break;
      out.push(c);
      if (out.length > 4096) throw new RangeError('Bit string too long.');
    }
    // Of the kind of the block: a Buffer of Node gives a Buffer.
    return this.buf.constructor.from(out);
  }

  coord() {
    const intFlag = this.read(1);
    const fracFlag = this.read(1);
    if (!intFlag && !fracFlag) return 0;
    const sign = this.read(1);
    const whole = intFlag ? this.read(12) : 0;
    const frac = fracFlag ? this.read(3) : 0;
    const v = whole + frac / 8;
    return sign ? -v : v;
  }

  vec3Coord() {
    const flags = [this.read(1), this.read(1), this.read(1)];
    return flags.map((f) => (f ? this.coord() : 0));
  }

  end() {
    this.reader.at = (this.pos + 7) >> 3;
  }
}
