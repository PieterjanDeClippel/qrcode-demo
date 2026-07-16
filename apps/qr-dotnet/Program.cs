using System.Text;

var text = "Hello, Polyglot!";
var ecl = 1;
var matrixMode = false;
for (var i = 0; i < args.Length; i++)
{
    if (args[i] == "--text" && i + 1 < args.Length) text = args[++i];
    else if (args[i] == "--ecl" && i + 1 < args.Length) ecl = ParseEcl(args[++i]);
    else if (args[i] == "--matrix") matrixMode = true;
}

var data = Encoding.UTF8.GetBytes(text).Select(b => (int)b).ToArray();
var matrix = PolyglotProgram.qrGenerate(data, ecl);
if (matrix.Count == 0)
{
    Console.Error.WriteLine($"error: payload does not fit in a QR code at error correction level {"LMQH"[ecl]}");
    return 1;
}

Console.OutputEncoding = Encoding.UTF8;
var sb = new StringBuilder();
if (matrixMode)
{
    foreach (var row in matrix)
    {
        foreach (var cell in row) sb.Append(cell == 1 ? '1' : '0');
        sb.Append('\n');
    }
}
else
{
    // Quiet zone: 4 light modules on every side (required for scanning).
    var size = matrix.Count;
    for (var r = -4; r < size + 4; r++)
    {
        for (var c = -4; c < size + 4; c++)
        {
            var dark = r >= 0 && r < size && c >= 0 && c < size && matrix[r][c] == 1;
            sb.Append(dark ? "██" : "  ");
        }
        sb.Append('\n');
    }
}
Console.Out.Write(sb);
return 0;

static int ParseEcl(string s) => s.Length > 0 ? char.ToUpperInvariant(s[0]) switch
{
    'L' => 0, 'M' => 1, 'Q' => 2, 'H' => 3, _ => 1
} : 1;
