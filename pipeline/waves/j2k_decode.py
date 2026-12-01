"""JPEG2000 helper for build-waves.mjs. GFS-Wave GRIB2 files pack their data as JPEG2000 (GRIB2 template 5.40),
which the pure-JS reader in ../lib/grib2.mjs cannot read. This process reads length-prefixed JPEG2000 codestreams on stdin
and answers with the decoded samples. It stays alive for the whole build, so Python and Pillow start once.
  request : u32 length (big endian) + the codestream
  reply   : u32 byte count (big endian) + u8 bits per sample in the answer (8 or 16; 0 = this codestream failed) + u8 precision of the codestream + the samples (little endian)
Pillow (HPND license, wheels include OpenJPEG, BSD-2) is the only dependency:  pip install pillow"""
import io
import struct
import sys

from PIL import Image

inp, out = sys.stdin.buffer, sys.stdout.buffer


def read_exact(n):
    buf = b""
    while len(buf) < n:
        chunk = inp.read(n - len(buf))
        if not chunk:
            return None
        buf += chunk
    return buf


while True:
    head = read_exact(4)
    if head is None:
        break
    (n,) = struct.unpack(">I", head)
    data = read_exact(n)
    if data is None:
        break
    # SIZ marker: SOC (2) FF51 (2) Lsiz (2) Rsiz (2) 8 x u32 (32) Csiz (2) then Ssiz of component 0: precision - 1 in the low 7 bits
    try:
        prec = (data[42] & 0x7F) + 1
        im = Image.open(io.BytesIO(data))
        raw = im.tobytes()
        bits = 16 if im.mode in ("I;16", "I;16L") else 8
        out.write(struct.pack(">IBB", len(raw), bits, prec) + raw)
    except Exception as e:  # answer with an empty reply (bits 0) so the caller can retry
        sys.stderr.write("j2k_decode: %r" % (e,) + chr(10))
        out.write(struct.pack(">IBB", 0, 0, 0))
    out.flush()
