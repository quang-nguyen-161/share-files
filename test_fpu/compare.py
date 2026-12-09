# Usage: python compare.py sqrt log.bin
# log.bin holds framed records sent by the device:
#   MAGIC (4 bytes) | index (uint32, little-endian) | value (double, little-endian)
# Records are matched to the reference by index, so lost or broken records
# show up as "missing" instead of shifting every following comparison.
# Cases where both result and reference are NaN are skipped (counted as a match).
import math
import statistics
import struct
import sys

from calc_single import read

MAGIC = b"\xA5\x5A\xC3\x3C"              # start-of-record marker, must match the firmware
VALUE_FMT = "d"                          # "d" = 8-byte double, use "f" if the device sends float
RECORD_SIZE = len(MAGIC) + struct.calcsize("<I" + VALUE_FMT)


def read_records(path):
    """Return ({index: value}, number of broken records) from a framed log."""
    with open(path, "rb") as f:
        data = f.read()
    values = {}
    broken = 0
    pos = data.find(MAGIC)
    while pos != -1:
        nxt = data.find(MAGIC, pos + len(MAGIC))
        end = len(data) if nxt == -1 else nxt
        if end - pos == RECORD_SIZE:     # exact length: record arrived intact
            index, value = struct.unpack_from("<I" + VALUE_FMT, data, pos + len(MAGIC))
            values[index] = value
        else:                            # bytes lost or extra inside this record
            broken += 1
        pos = nxt
    return values, broken


def bits(x):
    return struct.unpack("<Q", struct.pack("<d", x))[0]


def ordered(x):
    """Integer that increases with the value, so a difference is a ULP count."""
    magnitude = bits(x) & 0x7FFFFFFFFFFFFFFF
    return -magnitude if bits(x) >> 63 else magnitude


def ulp_note(got, ref):
    if math.isnan(got) or math.isnan(ref):
        return "only one is NaN"         # both-NaN cases never reach here
    if got == ref:
        return "0 (sign of zero differs)"
    return str(abs(ordered(got) - ordered(ref)))


op, log = sys.argv[1], sys.argv[2]
got, broken = read_records(log)
ref = read("ref_%s.bin" % op)

different = 0
nan_skipped = 0      # both NaN, ignored regardless of bit pattern
missing = []         # reference indexes with no valid record from the device
errors = []          # ULP distance of every compared number, 0 when exact
for i, r in enumerate(ref):
    if i not in got:
        missing.append(i)
        continue
    g = got[i]
    if math.isnan(g) and math.isnan(r):
        nan_skipped += 1
        continue                         # both NaN: treat as a match
    if not (math.isnan(g) or math.isnan(r)):
        errors.append(abs(ordered(g) - ordered(r)))
    if bits(g) != bits(r):
        different += 1
        print("case %d: expected %016X got %016X ULP %s" % (i, bits(r), bits(g), ulp_note(g, r)))

print("expected %d values, received %d valid records, %d broken records"
      % (len(ref), len(got), broken))
if missing:
    print("missing %d cases, first ones: %s" % (len(missing), missing[:20]))
print("errors: %d (%d both-NaN cases skipped)" % (different, nan_skipped))
if errors:
    print("ULP error over %d numeric results (NaN excluded):" % len(errors))
    print("  average   %.6g" % statistics.fmean(errors))
    print("  deviation %.6g" % statistics.pstdev(errors))
    print("  maximum   %d" % max(errors))
print("PASS" if not missing and not different else "FAIL")