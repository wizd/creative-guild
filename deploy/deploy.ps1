# Deploys the committed HEAD of this repository. Run from Windows PowerShell:
#   powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1
param([string]$Server = 'wizard@192.168.7.32')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

function Invoke-Checked([scriptblock]$Command) {
  # ssh and docker report progress on stderr, which Windows PowerShell would otherwise treat as an error.
  $ErrorActionPreference = 'Continue'
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "Failed with exit code ${LASTEXITCODE}: $Command" }
}

if (git status --porcelain) { Write-Warning 'Uncommitted changes are not part of this deploy.' }
$sha = git rev-parse --short HEAD
$name = "creative-guild-$sha.tar.gz"
$archive = Join-Path ([IO.Path]::GetTempPath()) $name

try {
  Invoke-Checked { git archive --format=tar.gz -o $archive HEAD }
  Invoke-Checked { scp -q -o BatchMode=yes $archive "${Server}:/tmp/$name" }
  $remote = "d=`$(mktemp -d) && tar -xzf /tmp/$name -C `$d deploy/remote.sh && bash `$d/deploy/remote.sh /tmp/$name; code=`$?; rm -rf `$d /tmp/$name; exit `$code"
  Invoke-Checked { ssh -o BatchMode=yes $Server $remote }
} finally {
  Remove-Item $archive -ErrorAction SilentlyContinue
}
Write-Host "Deployed $sha to https://guild.vcorp.ai"
