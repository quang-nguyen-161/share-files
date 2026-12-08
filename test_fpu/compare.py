# Usage: python compare.py sqrt log.bin
# Every result whose 64-bit pattern differs from the reference is listed.
import math
import statistics
import struct
import sys

from calc_single import read


def bits(x):
    return struct.unpack("<Q", struct.pack("<d", x))[0]


def ordered(x):
    """Integer that increases with the value, so a difference is a ULP count."""
    magnitude = bits(x) & 0x7FFFFFFFFFFFFFFF
    return -magnitude if bits(x) >> 63 else magnitude


def ulp_note(got, ref):
    if math.isnan(got) or math.isnan(ref):
        both = math.isnan(got) and math.isnan(ref)
        return "both NaN" if both else "only one is NaN"
    if got == ref:
        return "0 (sign of zero differs)"
    return str(abs(ordered(got) - ordered(ref)))


op, log = sys.argv[1], sys.argv[2]
got = read(log)
ref = read("ref_%s.bin" % op)

different = 0
nan_pattern = 0      # both NaN, only the bit pattern differs
errors = []          # ULP distance of every compared number, 0 when exact
for i, (g, r) in enumerate(zip(got, ref)):
    if not (math.isnan(g) or math.isnan(r)):
        errors.append(abs(ordered(g) - ordered(r)))
    if bits(g) != bits(r):
        different += 1
        nan_pattern += math.isnan(g) and math.isnan(r)
        print("case %d: expected %016X got %016X ULP %s" % (i, bits(r), bits(g), ulp_note(g, r)))

print("expected %d values, got %d" % (len(ref), len(got)))
print("errors: %d (%d of them are NaN pattern only)" % (different, nan_pattern))
if errors:
    print("ULP error over %d numeric results (NaN excluded):" % len(errors))
    print("  average   %.6g" % statistics.fmean(errors))
    print("  deviation %.6g" % statistics.pstdev(errors))
    print("  maximum   %d" % max(errors))
print("PASS" if len(got) == len(ref) and not different else "FAIL")
