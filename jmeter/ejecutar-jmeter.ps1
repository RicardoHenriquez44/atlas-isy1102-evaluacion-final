param(
  [ValidateSet("Smoke", "Full")]
  [string]$Profile = "Smoke"
)

$ErrorActionPreference = "Stop"
$jmeter = $env:JMETER_HOME
if (-not $jmeter) {
  $jmeter = Join-Path $env:LOCALAPPDATA "Programs\JMeter"
}

$jmeterCommand = Join-Path $jmeter "bin\jmeter.bat"
if (-not (Test-Path $jmeterCommand)) {
  throw "No se encontró JMeter en '$jmeterCommand'. Configure JMETER_HOME."
}

$apiUrl = if ($env:ATLAS_API_URL) { $env:ATLAS_API_URL.TrimEnd("/") } else { "http://localhost:4000" }
$username = if ($env:ATLAS_TEST_USERNAME) { $env:ATLAS_TEST_USERNAME } else { "admin" }
$password = $env:ATLAS_TEST_PASSWORD
if (-not $password) {
  $securePassword = Read-Host "Contraseña para $username" -AsSecureString
  $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  }
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$reportDir = Join-Path $repoRoot "reports\jmeter\run-$timestamp"
$null = New-Item -ItemType Directory -Force $reportDir
$tokenProperties = Join-Path $env:TEMP "atlas-jmeter-$timestamp.properties"
$jtl = Join-Path $reportDir "results.jtl"
$dashboard = Join-Path $reportDir "dashboard"
$arguments = @(
  "-n",
  "-t", (Join-Path $PSScriptRoot "atlas-load.jmx"),
  "-l", $jtl,
  "-e",
  "-o", $dashboard,
  "-q", $tokenProperties
)

if ($Profile -eq "Smoke") {
  $arguments += @(
    "-Jsteady.threads=2", "-Jsteady.ramp=1", "-Jsteady.duration=5", "-Jsteady.delay=0",
    "-Jstress.threads=2", "-Jstress.ramp=1", "-Jstress.duration=5", "-Jstress.delay=0",
    "-Jspike.threads=2", "-Jspike.ramp=1", "-Jspike.duration=5", "-Jspike.delay=0"
  )
}

try {
  $loginBody = @{ nombre_usuario = $username; password = $password } | ConvertTo-Json
  $login = Invoke-RestMethod -Uri "$apiUrl/autenticacion/login" -Method Post -ContentType "application/json" -Body $loginBody
  if (-not $login.token) {
    throw "El login no devolvió un token."
  }

  Set-Content -Path $tokenProperties -Value "token=$($login.token)" -Encoding ASCII
  & $jmeterCommand @arguments
  if ($LASTEXITCODE -ne 0) {
    throw "JMeter terminó con código $LASTEXITCODE."
  }

  $samples = @(Import-Csv -Path $jtl)
  $errors = @($samples | Where-Object { $_.success -ne "true" })
  $elapsed = @($samples | ForEach-Object { [int]$_.elapsed } | Sort-Object)
  $elapsedMilliseconds = ($elapsed | Measure-Object -Average).Average
  $p95Index = [Math]::Max(0, [Math]::Ceiling($elapsed.Count * 0.95) - 1)
  $durationSeconds = if ($samples.Count -gt 1) {
    ([double]$samples[-1].timeStamp - [double]$samples[0].timeStamp) / 1000
  } else { 0 }

  $summary = [pscustomobject]@{
    profile = $Profile
    samples = $samples.Count
    errors = $errors.Count
    errorPercent = if ($samples.Count) { [Math]::Round(100 * $errors.Count / $samples.Count, 2) } else { 0 }
    averageLatencyMs = [Math]::Round($elapsedMilliseconds, 2)
    p95LatencyMs = if ($elapsed.Count) { $elapsed[$p95Index] } else { 0 }
    throughputSamplesPerSecond = if ($durationSeconds -gt 0) { [Math]::Round($samples.Count / $durationSeconds, 2) } else { 0 }
    resultsFile = $jtl
    dashboard = $dashboard
  }
  $summary | ConvertTo-Json | Set-Content -Path (Join-Path $reportDir "summary.json") -Encoding UTF8
  $summary | Format-List
  if ($errors.Count) {
    throw "Hay respuestas fallidas; revise results.jtl antes de ejecutar el perfil Full."
  }
} finally {
  if (Test-Path $tokenProperties) {
    Remove-Item -LiteralPath $tokenProperties
  }
  $password = $null
}
