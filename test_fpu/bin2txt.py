# Usage: python bin2txt.py   (converts every .bin file in the current folder)
import glob

from calc_single import read

for path in glob.glob("*.bin"):
    with open(path[:-4] + "_double.txt", "w") as f:
        for v in read(path):
            f.write("%r\n" % v)
    print(path)
