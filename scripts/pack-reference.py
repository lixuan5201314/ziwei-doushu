"""Pack verified v4.0-13d releases, one independently searchable shard per year.

python -m pip install zstandard==0.25.0
python scripts/pack-reference.py E:/ziwei-data
Outputs to ignored .data/reference; publish .zst files and version the manifest.
"""
import concurrent.futures
import datetime
import hashlib
import io
import json
from pathlib import Path
import struct
import sys

import zstandard as zstd

OUTPUT = Path(".data/reference")
DELIMITER = b"\\n\\n"  # escaped paragraph break inside a JSON string


def offsets(sizes):
    import itertools
    values = list(itertools.accumulate(sizes, initial=0))
    return struct.pack(f"<{len(values)}I", *values)


def pack(job):
    root, entry = job
    year = entry["year"]
    source = (root / "v4" / "tar" / f"year-{year}.jsonl.zst").read_bytes()
    if hashlib.sha256(source).hexdigest() != entry["sha256"]:
        raise ValueError(f"Bad source checksum: {year}")
    pieces, sizes, refs = {}, [], bytearray()
    start = datetime.date(year, 1, 1)
    # Preserve the entire JSON record, including all 13 topics. Only repeated
    # byte strings are shared. Each row is independently recoverable.
    stream = zstd.ZstdDecompressor(max_window_size=1 << 27).stream_reader(source)
    with io.BufferedReader(stream, buffer_size=1 << 20) as lines:
        for i, line in enumerate(lines):
            day = start + datetime.timedelta(days=i // 24)
            key = f"{day}-{i // 2 % 12}-{'female' if i % 2 else 'male'}"
            if not line.startswith(('{"k":"' + key + '",').encode()):
                raise ValueError(f"Unexpected ordering at {key}")
            ids = [pieces.setdefault(x, len(pieces)) for x in line.rstrip(b"\r\n").split(DELIMITER)]
            sizes.append(len(ids))
            refs.extend(struct.pack(f"<{len(ids)}I", *ids))
    count = len(sizes)
    if count != entry["charts"] or count != (datetime.date(year+1, 1, 1) - start).days * 24:
        raise ValueError(f"Missing records: {year}")
    # Little-endian header, row offsets in IDs, piece offsets in bytes, IDs, text.
    raw = b"".join([struct.pack("<4sIII", b"ZWV4", year, count, len(pieces)),
                    offsets(sizes), offsets(map(len, pieces)), refs, b"".join(pieces)])
    data = zstd.ZstdCompressor(level=9, write_checksum=True).compress(raw)
    if zstd.ZstdDecompressor().decompress(data) != raw:
        raise ValueError(f"Round trip failed: {year}")
    (OUTPUT / f"year-{year}.zw.zst").write_bytes(data)
    return year, {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


if __name__ == "__main__":
    root = Path(sys.argv[1])
    manifest = json.loads((root / "MANIFEST.json").read_bytes())
    files = manifest["files"]
    if manifest["releaseTag"] != "v4.0-13d" or [f["year"] for f in files] != list(range(1950, 2027)):
        raise ValueError("Expected v4.0-13d (1950–2026)")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    years = {}
    with concurrent.futures.ProcessPoolExecutor(max_workers=6) as pool:
        for year, meta in pool.map(pack, [(root, f) for f in files]):
            years[year] = meta
            print(year, meta["bytes"], flush=True)
    (OUTPUT / "manifest.json").write_text(json.dumps(years, indent=2) + "\n", encoding="utf-8")
    print(sum(f["charts"] for f in files), "records", sum(m["bytes"] for m in years.values()), "bytes")
