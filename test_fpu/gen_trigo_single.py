import math
import random

from calc_single import sincospi
from gen_single import write

# Quadrant boundaries and other exact points
EDGES = [0.0, -0.0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75,
         1.0, -1.0, 1.25, -1.25, 1.5, -1.5, 1.75, -1.75, 2.0, -2.0]

rng = random.Random(12347)
x = EDGES + [rng.uniform(-2.0, 2.0) for _ in range(10000 - len(EDGES))]

write("trigo_input.bin", x)
write("ref_sin_trigo.bin", [sincospi(v)[0] for v in x])             # sin(pi*x)
write("ref_cos_trigo.bin", [sincospi(v)[1] for v in x])             # cos(pi*x)
write("ref_atan_trigo.bin", [math.atan(v) / math.pi for v in x])    # atan(x)/pi
