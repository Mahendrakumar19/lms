param(
  [Parameter(Mandatory)][ValidateSet('exam_stage')][string]$SourceDatabase,
  [Parameter(Mandatory)][string]$Archive,
  [string]$PostgresBin = '',
  [string]$DatabaseUser = 'exam_stage'
)

$ErrorActionPreference = 'Stop'
$connection = @('-h', '127.0.0.1', '-p', '55489', '-U', $DatabaseUser, '-w')
$target = 'restore_' + [guid]::NewGuid().ToString('N')
$Archive = [IO.Path]::GetFullPath($Archive)
if (Test-Path -LiteralPath $Archive) { throw 'Choose a new archive path.' }

function Invoke-Postgres([string]$Name, [string[]]$Arguments) {
  $command = if ($PostgresBin) { Join-Path $PostgresBin "$Name.exe" } else { $Name }
  & $command @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit code $LASTEXITCODE" }
}

function Get-TableCounts([string]$Database) {
  $sql = @'
SELECT format('SELECT %L || chr(9) || COUNT(*) FROM %I.%I;', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
\gexec
'@
  $command = if ($PostgresBin) { Join-Path $PostgresBin 'psql.exe' } else { 'psql' }
  $counts = $sql | & $command @connection -d $Database -X -Atq -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw 'Could not verify restored table counts.' }
  return $counts
}

$elapsed = [Diagnostics.Stopwatch]::StartNew()
$created = $false
try {
  $expected = @(Get-TableCounts $SourceDatabase)
  if (!$expected.Count) { throw 'The staging source has no public tables.' }
  Invoke-Postgres 'pg_dump' ($connection + @('-Fc', '-d', $SourceDatabase, '-f', $Archive))
  Invoke-Postgres 'createdb' ($connection + @($target))
  $created = $true
  Invoke-Postgres 'pg_restore' ($connection + @('--exit-on-error', '--single-transaction', '--no-owner', '--no-privileges', '-d', $target, $Archive))
  $actual = @(Get-TableCounts $target)
  if (Compare-Object $expected $actual) { throw 'Restored table counts differ from the source.' }
  [pscustomobject]@{
    VerifiedTables = $actual.Count
    ArchiveBytes = (Get-Item -LiteralPath $Archive).Length
    Seconds = [Math]::Round($elapsed.Elapsed.TotalSeconds, 2)
    Archive = $Archive
  }
} finally {
  if ($created) { Invoke-Postgres 'dropdb' ($connection + @($target)) }
}
