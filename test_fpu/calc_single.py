import math
import struct

from gen_single import write


def read(path):
    data = open(path, "rb").read()
    return [v for (v,) in struct.iter_unpack("<d", data[:len(data) // 8 * 8])]


def sincospi(x):
    """Return (sin(pi*x), cos(pi*x)) computed the plain way."""
    t = math.pi * x                      # one rounding here, error grows with |x|
    return math.sin(t), math.cos(t)


if __name__ == "__main__":
    x = read("single_input.bin")
    write("ref_sin.bin", [sincospi(v)[0] for v in x])             # sin(pi*x)
    write("ref_cos.bin", [sincospi(v)[1] for v in x])             # cos(pi*x)
    write("ref_atan.bin", [math.atan(v) / math.pi for v in x])    # atan(x)/pi
    write("ref_sqrt.bin", [math.nan if v < 0 else math.sqrt(v) for v in x])
