import math
import struct

from gen_single import write


def read(path):
    data = open(path, "rb").read()
    return [v for (v,) in struct.iter_unpack("<d", data[:len(data) // 8 * 8])]


def sincospi(x):
    """Return (sin(pi*x), cos(pi*x)), accurate also for large x."""
    r = math.fmod(x, 2.0)                # exact
    q = round(r * 2.0)                   # nearest quadrant
    t = math.pi * (r - q * 0.5)
    s, c = math.sin(t), math.cos(t)
    s, c = [(s, c), (c, -s), (-s, -c), (-c, s)][q % 4]
    if x.is_integer():
        s = math.copysign(0.0, x)        # exact zero with the sign of x
    return s, c + 0.0                    # + 0.0 turns -0.0 into 0.0


if __name__ == "__main__":
    x = read("single_input.bin")
    write("ref_sin.bin", [sincospi(v)[0] for v in x])             # sin(pi*x)
    write("ref_cos.bin", [sincospi(v)[1] for v in x])             # cos(pi*x)
    write("ref_atan.bin", [math.atan(v) / math.pi for v in x])    # atan(x)/pi
    write("ref_sqrt.bin", [math.nan if v < 0 else math.sqrt(v) for v in x])
