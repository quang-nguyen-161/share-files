import random
import struct

EDGES = [0.0, -0.0, 1.0, -1.0, 0.5, -0.5, 2.0, -2.0,
         1.7976931348623157e308, -1.7976931348623157e308,
         2.2250738585072014e-308, -2.2250738585072014e-308]


def write(path, values):
    open(path, "wb").write(struct.pack("<%dd" % len(values), *values))


def generate(path, count, seed):
    rng = random.Random(seed)
    values = []
    for _ in range(count):
        if rng.random() < 0.02:          # 2% special values
            values.append(rng.choice(EDGES))
            continue
        sign = rng.getrandbits(1)
        mant = rng.getrandbits(52)
        exp = rng.randint(1, 2046)       # normal numbers only
        raw = struct.pack("<Q", (sign << 63) | (exp << 52) | mant)
        values.append(struct.unpack("<d", raw)[0])
    write(path, values)


if __name__ == "__main__":
    generate("single_input.bin", 10000, 12345)
