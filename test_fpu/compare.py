# Usage: python compare.py sqrt log.bin
# A result counts as an error only when its ULP distance from the reference
# is greater than ULP_LIMIT, or when exactly one of the two values is NaN.
# Exceptions (never an error, no ULP computed):
#   - NaN vs NaN, whatever the sign or payload bits.
#   - Both values have a zero exponent field (+/- zero or subnormal),
#     i.e. the pattern starts with 000 or 800, whatever the mantissa.

import math
import statistics
import struct
import sys
from calc_single import read

ULP_LIMIT = 5                      # ULP distance above this is an error
EXP_MASK = 0x7FF0000000000000      # 11-bit exponent field of a double


def bits(x):
    return struct.unpack("<Q", struct.pack("<d", x))[0]


def ordered(x):
    """Integer that increases with the value, so a difference is a ULP count."""
    magnitude = bits(x) & 0x7FFFFFFFFFFFFFFF
    return -magnitude if bits(x) >> 63 else magnitude


def is_tiny(x):
    """True when the exponent field is 0: +/- zero or a subnormal."""
    return (bits(x) & EXP_MASK) == 0


op, log = sys.argv[1], sys.argv[2]
got = read(log)
ref = read("ref_%s.bin" % op)

different = 0
nan_match = 0        # both NaN, counted as correct
tiny_skip = 0        # both tiny, counted as correct, no ULP

errors = []          # ULP distance of every compared number, 0 when exact
worst = None         # (ulp, case, got, ref) of the largest ULP error
for i, (g, r) in enumerate(zip(got, ref)):
    g_nan, r_nan = math.isnan(g), math.isnan(r)
    if g_nan and r_nan:
        nan_match += 1                   # any NaN matches any NaN
        continue
    if g_nan or r_nan:
        different += 1                   # only one is NaN: always an error
        print("case %d: expected %016X got %016X ULP - (only one is NaN)"
              % (i, bits(r), bits(g)))
        continue
    if is_tiny(g) and is_tiny(r):
        tiny_skip += 1                   # both exponent 0: skip the ULP check
        continue

    ulp = abs(ordered(g) - ordered(r))
    errors.append(ulp)
    if worst is None or ulp > worst[0]:
        worst = (ulp, i, g, r)           # keep the first case on a tie
    if ulp > ULP_LIMIT:
        different += 1
        print("case %d: expected %016X got %016X ULP %d"
              % (i, bits(r), bits(g), ulp))

print("expected %d values, got %d" % (len(ref), len(got)))
print("errors (ULP > %d): %d" % (ULP_LIMIT, different))
print("  %d NaN results matched" % nan_match)
print("  %d zero/subnormal pairs skipped (exponent 0)" % tiny_skip)
if errors:
    print("ULP error over %d numeric results (NaN and exponent-0 excluded):" % len(errors))
    print("  average   %.6g" % statistics.fmean(errors))
    print("  deviation %.6g" % statistics.pstdev(errors))
    print("  maximum   %d" % max(errors))
    ulp, i, g, r = worst
    print("  worst case %d:" % i)
    print("    ref   %.17g (%016X)" % (r, bits(r)))
    print("    value %.17g (%016X)" % (g, bits(g)))
print("PASS" if len(got) == len(ref) and not different else "FAIL")