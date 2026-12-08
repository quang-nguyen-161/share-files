import math

from calc_single import read
from gen_single import write


def div(a, b):
    if b != 0:
        return a / b
    if a == 0:
        return math.nan
    return math.copysign(math.inf, a) * math.copysign(1.0, b)


ab = read("double_input.bin")
pairs = list(zip(ab[0::2], ab[1::2]))
write("ref_add.bin", [a + b for a, b in pairs])
write("ref_sub.bin", [a - b for a, b in pairs])
write("ref_mul.bin", [a * b for a, b in pairs])
write("ref_div.bin", [div(a, b) for a, b in pairs])
