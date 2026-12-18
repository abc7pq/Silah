# Copies the VPS's nightly database dumps (/var/lib/silah/backups/silah-YYYY-MM-DD.sql.gz) to this PC, so a copy exists
# off the server. Runs from the Windows scheduled task "Silah backup copy" (see app/docs/DEPLOY.md, "Backups"): 5 min
# after log on and every 3 hours from 10:00, so a PC that is off at 10:00 still copies (it missed Dec 15-18 2026).
# Each good run touches /var/lib/silah/backups/.pc-copy on the server; the watchdog alerts if that is 3 days old.
# Uses Windows OpenSSH with the `silah` host alias from ~/.ssh/config (key-only login). Keeps $KeepDays days locally.
# Every file is checked against the server's SHA-256 (not only its size); a local copy that differs is fetched again.
# Exit codes: 0 ok, 1 failed, 2 copied fine but the server's newest dump is older than $StaleDays (the nightly dump stopped).
# Restore a file the same way as on the server: gunzip -c silah-YYYY-MM-DD.sql.gz | psql "$DIRECT_URL" (EMPTY database).
param(
  [string]$Dest = "$env:USERPROFILE\Silah-backups",
  [int]$KeepDays = 30,
  [int]$StaleDays = 2
)
$ErrorActionPreference = 'Stop'
$log = Join-Path $Dest 'pull-backups.log'
$utf8 = New-Object System.Text.UTF8Encoding($false) # no BOM
function Write-Log([string]$m) { [IO.File]::AppendAllText($log, ("{0:yyyy-MM-dd HH:mm:ss}  {1}`r`n" -f (Get-Date), $m), $utf8) }
function Get-Sha256([string]$p) { (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLowerInvariant() }
$sshOpts = @('-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2')

New-Item -ItemType Directory -Force -Path $Dest | Out-Null
try {
  # remote list: "<sha256>  <name>" for every dump, oldest first (names sort by date)
  # -n: no stdin. Under Task Scheduler Windows OpenSSH otherwise waits on a console input that never closes (hung 2026-12-06)
  $remote = & ssh.exe -n @sshOpts silah "cd /var/lib/silah/backups && sha256sum silah-*.sql.gz"
  if ($LASTEXITCODE -ne 0 -or -not $remote) { throw "listing the server's backups failed (ssh exit $LASTEXITCODE)" }
  $copied = 0
  $newestRemote = $null
  foreach ($line in @($remote)) {
    if ($line -notmatch '^([0-9a-f]{64})\s+\*?(silah-(\d{4}-\d{2}-\d{2})\.sql\.gz)$') { throw "unexpected line from the server: $line" }
    $hash, $name, $day = $Matches[1], $Matches[2], $Matches[3]
    $newestRemote = $day
    $target = Join-Path $Dest $name
    if ((Test-Path -LiteralPath $target) -and (Get-Sha256 $target) -eq $hash) { continue }
    $tmp = "$target.partial"
    & scp.exe -q -p @sshOpts "silah:/var/lib/silah/backups/$name" $tmp
    if ($LASTEXITCODE -ne 0) { throw "scp of $name failed (exit $LASTEXITCODE)" }
    if ((Get-Sha256 $tmp) -ne $hash) { Remove-Item -LiteralPath $tmp -Force; throw "$name arrived with a different SHA-256 than the server's" }
    Move-Item -Force -LiteralPath $tmp -Destination $target
    $copied++
  }
  $old = Get-ChildItem $Dest -Filter 'silah-*.sql.gz' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) }
  $old | Remove-Item -Force
  $newest = Get-ChildItem $Dest -Filter 'silah-*.sql.gz' | Sort-Object Name | Select-Object -Last 1
  Write-Log ("ok: {0} new, {1} removed, newest {2} ({3} bytes, SHA-256 checked)" -f $copied, @($old).Count, $newest.Name, $newest.Length)
  # tell the server this PC has a current copy: the watchdog (deploy/silah-watch.sh) alerts when this is 3 days old
  & ssh.exe -n @sshOpts silah "touch /var/lib/silah/backups/.pc-copy"
  if ($LASTEXITCODE -ne 0) { Write-Log "warning: could not mark the copy on the server (ssh exit $LASTEXITCODE)" }
  $age = ((Get-Date).Date - [datetime]::ParseExact($newestRemote, 'yyyy-MM-dd', $null)).Days
  if ($age -gt $StaleDays) {
    Write-Log ("STALE: the server's newest dump is from {0} ({1} days old) - check silah-backup.timer on the VPS" -f $newestRemote, $age)
    exit 2
  }
}
catch {
  Write-Log ("FAILED: " + $_.Exception.Message)
  exit 1
}
