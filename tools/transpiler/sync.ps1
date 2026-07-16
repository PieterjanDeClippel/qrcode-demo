# Copies the prebuilt MintPlayer.Polyglot CLI (Debug build: it ships all target
# plugins; Release only has csharp+php) plus its plugin manifests next to this
# script. The exe is gitignored; run this once per machine or after rebuilding
# the transpiler.
$src = 'C:\Repos\MintPlayer.Polyglot\x64\Debug'
$dst = $PSScriptRoot
Copy-Item "$src\MintPlayer.Polyglot.Cli.exe" $dst -Force
Copy-Item "$src\plugins" $dst -Recurse -Force
Write-Host "Transpiler synced to $dst"
