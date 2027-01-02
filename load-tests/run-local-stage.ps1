param(
  [ValidateRange(1, 30000)][int]$Candidates = 30000,
  [switch]$StartOnly,
  [switch]$SebHttps,
  [switch]$BrowserPilot,
  [ValidateRange(0, 25)][int]$PilotMinutes = 0,
  [ValidatePattern('^[a-zA-Z0-9-]+$')][string]$ReportName = 'readiness-rerun-results',
  [string]$PostgresBin = 'C:/Program Files/PostgreSQL/18/bin',
  [string]$RedisExe = 'C:/Program Files/Redis/redis-server.exe',
  [ValidateRange(1, 2048)][int]$Connections = 256,
  [ValidateRange(1, 56)][int]$DatabaseConnections = 24,
  [ValidateRange(1, 6)][int]$ApiProcesses = 1,
  [switch]$CompiledApi,
  [ValidateRange(0, 1024)][int]$ApiHeapMiB = 0,
  [ValidateRange(8, 32)][int]$ApiSemiSpaceMiB = 24,
  [ValidateRange(1, 64)][int]$TimingSampleEvery = 16,
  [switch]$IntakeDiagnostic,
  [switch]$CompareIntakeWindow,
  [switch]$TraceSocketReceive,
  [switch]$DistributedPilot,
  [switch]$PreseedDistributedAttempts
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stage = Join-Path $root '.local-exam-staging'
$pgctl = Join-Path $PostgresBin 'pg_ctl.exe'
$startedDatabase = $false
$redis = $null
$api = $null
$base = $null
$previousStartOnly = $env:EXAM_START_ONLY
$previousConnections = $env:EXAM_LOCAL_CONNECTIONS
$pilotCert = "$stage/seb-pilot-tls.pem"
$pilotKey = "$stage/seb-pilot-tls.key"
$pilotKeys = "$stage/seb-pilot-keys.json"
Push-Location $root
try {
  if (@($SebHttps, $BrowserPilot, $DistributedPilot).Where({ $_ }).Count -gt 1) { throw 'Choose one pilot mode.' }
  if ($PreseedDistributedAttempts -and !$DistributedPilot) { throw 'Attempt seeding requires a distributed fixture.' }
  if ($TraceSocketReceive -and !$DistributedPilot) { throw 'Socket receive tracing requires a distributed fixture.' }
  if ($ApiProcesses -gt 1 -and (!$DistributedPilot -or $Candidates -lt $ApiProcesses -or $DatabaseConnections -lt $ApiProcesses)) {
    throw 'Multiple APIs require a distributed fixture, one candidate and one database connection per API.'
  }
  if ($ApiHeapMiB -gt 0 -and $ApiHeapMiB -lt 128) { throw 'Use at least 128 MiB for the staging API heap.' }
  if (($IntakeDiagnostic -or $CompareIntakeWindow) -and (!$DistributedPilot -or $ApiProcesses -ne 4 -or !$ApiHeapMiB)) {
    throw 'Intake diagnostics require four distributed APIs and a capped heap.'
  }
  if ($IntakeDiagnostic -and $CompareIntakeWindow) {
    throw 'Choose either the heap comparison or the downstream limit comparison.'
  }
  if ($BrowserPilot) {
    $Candidates = 1
    if (!$PilotMinutes) { $PilotMinutes = 10 }
  }
  if ($DistributedPilot -and !$PilotMinutes) { $PilotMinutes = 25 }
  if ($SebHttps) {
    $Candidates = 1
    if (!(Test-Path -LiteralPath $pilotCert) -or !(Test-Path -LiteralPath $pilotKey)) {
      $opensslConfig = "$stage/seb-pilot-openssl.cnf"
      @'
[req]
distinguished_name = subject
[subject]
'@ | Set-Content -LiteralPath $opensslConfig -Encoding ascii
      openssl req -config $opensslConfig -x509 -newkey rsa:2048 -sha256 -nodes -days 7 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' -keyout $pilotKey -out $pilotCert 2>$null
      if ($LASTEXITCODE -ne 0) { throw 'Could not create the isolated loopback certificate.' }
      openssl x509 -in $pilotCert -outform der -out "$stage/seb-pilot-tls.cer"
      if ($LASTEXITCODE -ne 0) { throw 'Could not export the pilot certificate.' }
    }
    if (!(Test-Path -LiteralPath $pilotKeys)) {
      node -e "require('node:fs').writeFileSync(process.argv[1], JSON.stringify([require('node:crypto').randomBytes(32).toString('hex')]))" $pilotKeys
      if ($LASTEXITCODE -ne 0) { throw 'Could not generate a synthetic proof key.' }
    }
  }
  & $pgctl status -D "$stage/pgdata" | Out-Null
  if ($LASTEXITCODE -eq 0) { throw 'The isolated staging database is already running.' }
  $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 56389)
  try { $probe.Start() } finally { $probe.Stop() }
  & $pgctl start -D "$stage/pgdata" -l "$stage/postgres.log" -o '-h 127.0.0.1 -p 55489 -c max_connections=64 -c shared_buffers=128MB' -w -t 10
  if ($LASTEXITCODE -ne 0) { throw 'Could not start the isolated PostgreSQL cluster.' }
  $startedDatabase = $true
  $redis = Start-Process $RedisExe -ArgumentList "$stage/redis.conf" -WorkingDirectory $stage -WindowStyle Hidden -PassThru
  $started = [DateTime]::UtcNow
  $mode = if ($SebHttps) { 'seb-https' } elseif ($BrowserPilot) { 'browser-pilot' }
    elseif ($PreseedDistributedAttempts) { 'distributed-preseed' } elseif ($DistributedPilot) { 'distributed-pilot' } else { 'load' }
  $apiArgs = @()
  if ($ApiHeapMiB) {
    $semiSpace = if ($IntakeDiagnostic) { 8 } else { $ApiSemiSpaceMiB }
    $apiArgs += "--max-old-space-size=$ApiHeapMiB", "--max-semi-space-size=$semiSpace"
  }
  if (!$CompiledApi) { $apiArgs += '--require', 'ts-node/register/transpile-only' }
  $apiArgs += '../load-tests/local-stage.cjs', "$Candidates", $mode, "$DatabaseConnections", "$ApiProcesses"
  if ($CompiledApi) {
    if (!(Test-Path -LiteralPath "$root/backend/node_modules/.cache/ng-lms-stage/routes/exams.js")) {
      throw 'Compile the backend with tsc --outDir node_modules/.cache/ng-lms-stage before using -CompiledApi.'
    }
    $apiArgs += 'compiled'
  } else { $apiArgs += 'source' }
  $apiArgs += "$TimingSampleEvery"
  if ($IntakeDiagnostic) { $apiArgs += 'intake-diagnostic' }
  if ($CompareIntakeWindow) { $apiArgs += 'window-diagnostic' }
  if ($TraceSocketReceive) { $apiArgs += 'trace-socket-receive' }
  $api = Start-Process (Get-Command node).Source -ArgumentList $apiArgs -WorkingDirectory "$root/backend" -WindowStyle Hidden -PassThru -RedirectStandardOutput "$stage/readiness-api.log" -RedirectStandardError "$stage/readiness-api-error.log"
  $fixture = if ($SebHttps) { "$stage/seb-pilot-fixture.json" } elseif ($BrowserPilot) { "$stage/browser-pilot-fixture.json" }
    elseif ($DistributedPilot) { "$stage/distributed-pilot-fixture.json" } else { "$stage/fixture.json" }
  for ($i = 0; $i -lt 180; $i++) {
    if ((Test-Path -LiteralPath $fixture) -and (Get-Item -LiteralPath $fixture).LastWriteTimeUtc -gt $started) { break }
    if ($api.HasExited) { Get-Content "$stage/readiness-api-error.log"; throw 'Fixture API exited.' }
    Start-Sleep -Seconds 1
  }
  if (!(Test-Path -LiteralPath $fixture) -or (Get-Item -LiteralPath $fixture).LastWriteTimeUtc -le $started) { throw 'A fresh fixture was not created.' }
  $base = (Get-Content -LiteralPath $fixture -Raw | ConvertFrom-Json).base
  Get-Content "$stage/readiness-api.log" -Tail 3
  if ($BrowserPilot -or $DistributedPilot) {
    Write-Output $base
    $null = $api.WaitForExit($PilotMinutes * 60 * 1000)
    return
  }
  if ($SebHttps) {
    if ($PilotMinutes) {
      Write-Output "$base/seb-pilot"
      $null = $api.WaitForExit($PilotMinutes * 60 * 1000)
    } else {
      node "$PSScriptRoot/check-seb-https.cjs"
      if ($LASTEXITCODE -ne 0) { throw 'The HTTPS fixture verification failed.' }
    }
    return
  }
  go build -o "$stage/local-burst.exe" "$PSScriptRoot/local-burst.go"
  if ($LASTEXITCODE -ne 0) { throw 'Could not build the local load generator.' }
  $reportFile = if ($StartOnly) { "$stage/start-diagnostic-results.json" } else { "$stage/$ReportName.json" }
  $env:EXAM_START_ONLY = if ($StartOnly) { '1' } else { '0' }
  $env:EXAM_LOCAL_CONNECTIONS = $Connections.ToString()
  & "$stage/local-burst.exe" $fixture $reportFile
  if ($LASTEXITCODE -ne 0) { throw 'The local exam rehearsal failed.' }
  if ($StartOnly) { return }
  $report = Get-Content $reportFile -Raw | ConvertFrom-Json
  $failed = @($report.phases | Where-Object { $_.codes.'200' -ne $Candidates })
  if ($failed.Count) { throw "Some candidates failed. See $reportFile." }
  $counts = $report.reconciliation.counts
  if ($counts.started -ne $Candidates -or $counts.saved -ne $Candidates -or $counts.submitted -ne $Candidates -or
      $counts.grade_rows -ne $Candidates -or $counts.distinct_candidates -ne $Candidates -or $counts.deadline_fallback -ne 0) {
    throw "Database reconciliation did not match the candidate count. See $reportFile."
  }
} finally {
  if ($base -match '^http://127\.0\.0\.1:[0-9]+$') {
    try { Invoke-RestMethod -Method Post "$base/__stage/stop" -TimeoutSec 5 | Out-Null } catch {}
  }
  if ($base -eq 'https://127.0.0.1:55443') {
    curl.exe --silent --max-time 5 --cacert $pilotCert --request POST "$base/__stage/stop" | Out-Null
  }
  if ($api -and !$api.HasExited -and !$api.WaitForExit(4000)) { Stop-Process -Id $api.Id }
  if ($redis -and !$redis.HasExited) { Stop-Process -Id $redis.Id }
  if ($startedDatabase) { & $pgctl stop -D "$stage/pgdata" -m fast -w -t 10 }
  $env:EXAM_START_ONLY = $previousStartOnly
  $env:EXAM_LOCAL_CONNECTIONS = $previousConnections
  Pop-Location
}
