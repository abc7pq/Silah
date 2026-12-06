# Copies the VPS's nightly database dumps (/var/lib/silah/backups/silah-YYYY-MM-DD.sql.gz) to this PC, so a copy exists
# off the server. Runs daily from the Windows scheduled task "Silah backup copy" (see app/docs/DEPLOY.md, "Backups").
# Uses Windows OpenSSH with the `silah` host alias from ~/.ssh/config (key-only login). Keeps $KeepDays days locally.
# Restore a file the same way as on the server: gunzip -c silah-YYYY-MM-DD.sql.gz | psql "$DIRECT_URL" (EMPTY database).
param(
  [string]$Dest = "$env:USERPROFILE\Silah-backups",
  [int]$KeepDays = 30
)
$ErrorActionPreference = 'Stop'
$log = Join-Path $Dest 'pull-backups.log'
function Write-Log([string]$m) { Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $m) -Encoding utf8 }

New-Item -ItemType Directory -Force -Path $Dest | Out-Null
try {
  # remote list: name and size of every dump (newest last)
  # -n: no stdin. Under Task Scheduler Windows OpenSSH otherwise waits on a console input that never closes (hung 2026-12-06)
  $remote = & ssh.exe -n -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=2 silah "cd /var/lib/silah/backups && stat -c '%n %s' silah-*.sql.gz"
  if ($LASTEXITCODE -ne 0 -or -not $remote) { throw "listing the server's backups failed (ssh exit $LASTEXITCODE)" }
  $copied = 0
  foreach ($line in $remote) {
    $name, $size = $line -split ' ', 2
    $target = Join-Path $Dest $name
    if ((Test-Path $target) -and (Get-Item $target).Length -eq [long]$size) { continue }
    $tmp = "$target.partial"
    & scp.exe -q -p -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=2 "silah:/var/lib/silah/backups/$name" $tmp
    if ($LASTEXITCODE -ne 0) { throw "scp of $name failed (exit $LASTEXITCODE)" }
    if ((Get-Item $tmp).Length -ne [long]$size) { Remove-Item $tmp -Force; throw "$name arrived with the wrong size" }
    Move-Item -Force $tmp $target
    $copied++
  }
  $old = Get-ChildItem $Dest -Filter 'silah-*.sql.gz' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) }
  $old | Remove-Item -Force
  $newest = Get-ChildItem $Dest -Filter 'silah-*.sql.gz' | Sort-Object Name | Select-Object -Last 1
  Write-Log ("ok: {0} new, {1} removed, newest {2} ({3} bytes)" -f $copied, @($old).Count, $newest.Name, $newest.Length)
}
catch {
  Write-Log ("FAILED: " + $_.Exception.Message)
  exit 1
}
