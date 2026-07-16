"""CLI over the generated Python output. Used by tools/consistency/compare.mjs."""
import sys

from generated.qrcode import qrGenerate

ECL_BY_LETTER = {"L": 0, "M": 1, "Q": 2, "H": 3}


def main(argv):
    text = "Hello, Polyglot!"
    ecl = 1
    matrix_mode = False
    i = 0
    while i < len(argv):
        if argv[i] == "--text" and i + 1 < len(argv):
            i += 1
            text = argv[i]
        elif argv[i] == "--ecl" and i + 1 < len(argv):
            i += 1
            ecl = ECL_BY_LETTER.get(argv[i][:1].upper(), 1)
        elif argv[i] == "--matrix":
            matrix_mode = True
        i += 1

    data = list(text.encode("utf-8"))
    matrix = qrGenerate(data, ecl)
    if len(matrix) == 0:
        print(
            f"error: payload does not fit in a QR code at error correction level {'LMQH'[ecl]}",
            file=sys.stderr,
        )
        return 1

    sys.stdout.reconfigure(encoding="utf-8")
    lines = []
    if matrix_mode:
        for row in matrix:
            lines.append("".join(str(cell) for cell in row))
    else:
        size = len(matrix)
        for r in range(-4, size + 4):
            line = ""
            for c in range(-4, size + 4):
                dark = 0 <= r < size and 0 <= c < size and matrix[r][c] == 1
                line += "██" if dark else "  "
            lines.append(line)
    sys.stdout.write("\n".join(lines) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
