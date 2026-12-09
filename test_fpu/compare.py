# Usage: python compare.py sqrt log.bin
# Every result whose 64-bit pattern differs from the reference is listed.
# Exception: NaN vs NaN is a match, whatever the sign or payload bits.
 
 
 
 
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
        return "only one is NaN"     # NaN vs NaN never reaches here
    if got == ref:
        return "0 (sign of zero differs)"
    return str(abs(ordered(got) - ordered(ref)))
op, log = sys.argv[1], sys.argv[2]
got = read(log)
ref = read("ref_%s.bin" % op)
 
different = 0
nan_match = 0        # both NaN, counted as correct
 
errors = []          # ULP distance of every compared number, 0 when exact
worst = None         # (ulp, case, got, ref) of the largest ULP error
for i, (g, r) in enumerate(zip(got, ref)):
    if not (math.isnan(g) or math.isnan(r)):
        ulp = abs(ordered(g) - ordered(r))
        errors.append(ulp)
        if worst is None or ulp > worst[0]:
            worst = (ulp, i, g, r)       # keep the first case on a tie
    if math.isnan(g) and math.isnan(r):
        nan_match += 1       # any NaN matches any NaN
    elif bits(g) != bits(r):
        different += 1
        print("case %d: expected %016X got %016X ULP %s" % (i, bits(r), bits(g), ulp_note(g, r)))
print("expected %d values, got %d" % (len(ref), len(got)))
print("errors: %d (%d NaN results matched)" % (different, nan_match))
if errors:
    print("ULP error over %d numeric results (NaN excluded):" % len(errors))
    print("  average   %.6g" % statistics.fmean(errors))
    print("  deviation %.6g" % statistics.pstdev(errors))
    print("  maximum   %d" % max(errors))
    ulp, i, g, r = worst
    print("  worst case %d:" % i)
    print("    ref   %.17g (%016X)" % (r, bits(r)))
    print("    value %.17g (%016X)" % (g, bits(g)))
print("PASS" if len(got) == len(ref) and not different else "FAIL")