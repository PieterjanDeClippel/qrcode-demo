<?php
// Browser demo over the generated PHP output: renders the module matrix as
// SVG. Serve with `nx run qr-php:serve` (php -S built-in dev server).
require __DIR__ . '/../src/generated/qrcode.php';

$text = $_GET['text'] ?? 'Hello, Polyglot!';
$ecl = (int)($_GET['ecl'] ?? 1);
if ($ecl < 0 || $ecl > 3) {
    $ecl = 1;
}
$data = $text === '' ? [] : array_values(unpack('C*', $text));
$matrix = qrGenerate($data, $ecl);
$size = count($matrix);

$quiet = 4;
$rects = '';
foreach ($matrix as $r => $row) {
    foreach ($row as $c => $cell) {
        if ($cell === 1) {
            $rects .= '<rect x="' . ($c + $quiet) . '" y="' . ($r + $quiet) . '" width="1" height="1"/>';
        }
    }
}
$box = $size + 2 * $quiet;
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>QR Code Viewer — Polyglot demo (PHP)</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem; }
    label { display: block; margin: 0.75rem 0 0.25rem; }
    input, select, button { font: inherit; padding: 0.35rem; }
    input[name=text] { width: 100%; box-sizing: border-box; }
    .error { color: #b00020; }
    svg { margin-top: 1rem; width: 20rem; max-width: 100%; shape-rendering: crispEdges; }
  </style>
</head>
<body>
  <h1>QR Code Viewer</h1>
  <p>One <code>qrcode.pg</code> script, transpiled by MintPlayer.Polyglot — this page runs the PHP output.</p>
  <form method="get">
    <label for="text">Text</label>
    <input id="text" name="text" value="<?= htmlspecialchars($text) ?>">
    <label for="ecl">Error correction level</label>
    <select id="ecl" name="ecl">
      <option value="0"<?= $ecl === 0 ? ' selected' : '' ?>>L (low, ~7%)</option>
      <option value="1"<?= $ecl === 1 ? ' selected' : '' ?>>M (medium, ~15%)</option>
      <option value="2"<?= $ecl === 2 ? ' selected' : '' ?>>Q (quartile, ~25%)</option>
      <option value="3"<?= $ecl === 3 ? ' selected' : '' ?>>H (high, ~30%)</option>
    </select>
    <p><button type="submit">Generate</button></p>
  </form>
<?php if ($size === 0): ?>
  <p class="error">Payload does not fit in a QR code at this error correction level.</p>
<?php else: ?>
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 <?= $box ?> <?= $box ?>">
    <rect width="<?= $box ?>" height="<?= $box ?>" fill="#fff"/>
    <g fill="#000"><?= $rects ?></g>
  </svg>
<?php endif; ?>
</body>
</html>
