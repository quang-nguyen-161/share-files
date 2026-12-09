# Usage: python compare.py sqrt log.bin
# log.bin holds 12-byte records sent by the device:
#   index (uint32, little-endian) | value (double, little-endian)
# Records are matched to the reference by index, so a lost record shows up
# as "missing" instead of shifting every following comparison.
# Cases where both result and reference are NaN are skipped (counted as a match).
import math
import statistics
import struct
import sys

from calc_single import read

VALUE_FMT = "d"                          # "d" = 8-byte double, use "f" if the device sends float
RECORD_FMT = "<I" + VALUE_FMT            # index uint32 + value, no padding
RECORD_SIZE = struct.calcsize(RECORD_FMT)


def read_records(path, count):
    """Return ({index: value}, number of records with an index outside 0..count-1)."""
    with open(path, "rb") as f:
        data = f.read()
    n = len(data) // RECORD_SIZE * RECORD_SIZE   # drop a trailing partial record
    values = {}
    invalid = 0
    for index, value in struct.iter_unpack(RECORD_FMT, data[:n]):
        if index < count:
            values[index] = value
        else:
            invalid += 1                         # garbage index: the stream is misaligned
    return values, invalid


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
ref = read("ref_%s.bin" % op)
got, invalid = read_records(log, len(ref))

different = 0
nan_skipped = 0      # both NaN, ignored regardless of bit pattern
missing = []         # reference indexes with no record from the device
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

print("expected %d values, received %d records, %d with invalid index"
      % (len(ref), len(got), invalid))
if missing:
    print("missing %d cases, first ones: %s" % (len(missing), missing[:20]))
print("errors: %d (%d both-NaN cases skipped)" % (different, nan_skipped))
if errors:
    print("ULP error over %d numeric results (NaN excluded):" % len(errors))
    print("  average   %.6g" % statistics.fmean(errors))
    print("  deviation %.6g" % statistics.pstdev(errors))
    print("  maximum   %d" % max(errors))
print("PASS" if not missing and not invalid and not different else "FAIL")