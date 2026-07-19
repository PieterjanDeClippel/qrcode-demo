<?php
// CLI over the generated PHP output. Used by tools/consistency/compare.mjs.
require __DIR__ . '/generated/qrcode.php';

$text = 'Hello, Polyglot!';
$ecl = 1;
$matrixMode = false;
$eclByLetter = ['L' => 0, 'M' => 1, 'Q' => 2, 'H' => 3];
for ($i = 1; $i < $argc; $i++) {
    if ($argv[$i] === '--text' && $i + 1 < $argc) {
        $text = $argv[++$i];
    } elseif ($argv[$i] === '--ecl' && $i + 1 < $argc) {
        $ecl = $eclByLetter[strtoupper(substr($argv[++$i], 0, 1))] ?? 1;
    } elseif ($argv[$i] === '--matrix') {
        $matrixMode = true;
    }
}

$data = $text === '' ? [] : array_values(unpack('C*', $text));
$matrix = qrGenerate($data, $ecl);
if (count($matrix) === 0) {
    fwrite(STDERR, 'error: payload does not fit in a QR code at error correction level ' . 'LMQH'[$ecl] . "\n");
    exit(1);
}

$out = '';
if ($matrixMode) {
    foreach ($matrix as $row) {
        foreach ($row as $cell) {
            $out .= $cell;
        }
        $out .= "\n";
    }
} else {
    $size = count($matrix);
    for ($r = -4; $r < $size + 4; $r++) {
        for ($c = -4; $c < $size + 4; $c++) {
            $dark = $r >= 0 && $r < $size && $c >= 0 && $c < $size && $matrix[$r][$c] === 1;
            $out .= $dark ? '██' : '  ';
        }
        $out .= "\n";
    }
}
echo $out;
