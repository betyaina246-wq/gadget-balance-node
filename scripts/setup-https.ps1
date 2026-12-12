param(
  [Parameter(Mandatory = $true)][string]$OutputDir,
  [string]$DnsCsv = 'localhost',
  [string]$IpsCsv = '',
  [string]$PfxPassword = 'gadget-balance-local',
  [switch]$Trust,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$pfxPath = Join-Path $OutputDir 'server.pfx'
$cerPath = Join-Path $OutputDir 'server.cer'
$infoPath = Join-Path $OutputDir 'cert-info.json'

function Install-TrustedCert([string]$Path) {
  try {
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 $Path
    $existing = Get-ChildItem Cert:\CurrentUser\Root | Where-Object { $_.Thumbprint -eq $cert.Thumbprint }
    if (-not $existing) {
      $output = certutil -user -addstore Root $Path 2>&1
      if ($LASTEXITCODE -ne 0) { throw ($output -join ' ') }
    }
    Write-Output 'TRUSTED'
  } catch {
    Write-Output ('TRUST-FAILED ' + $_.Exception.Message)
  }
}

if ((Test-Path $pfxPath) -and (Test-Path $cerPath) -and -not $Force) {
  if ($Trust) { Install-TrustedCert $cerPath | Out-Null }
  Write-Output 'EXISTS'
  exit 0
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$sanParts = New-Object System.Collections.Generic.List[string]
foreach ($name in ($DnsCsv -split ',')) {
  $name = $name.Trim()
  if ($name) { $sanParts.Add("DNS=$name") }
}
foreach ($ip in ($IpsCsv -split ',')) {
  $ip = $ip.Trim()
  if ($ip) { $sanParts.Add("IPAddress=$ip") }
}
if ($sanParts.Count -eq 0) { $sanParts.Add('DNS=localhost') }
$san = '2.5.29.17={text}' + ($sanParts -join '&')

$cert = New-SelfSignedCertificate `
  -Subject 'CN=Gadget Balance' `
  -Type SSLServerAuthentication `
  -FriendlyName 'Gadget Balance (local HTTPS)' `
  -CertStoreLocation Cert:\CurrentUser\My `
  -NotAfter (Get-Date).AddYears(2) `
  -KeyAlgorithm RSA `
  -KeyLength 2048 `
  -HashAlgorithm SHA256 `
  -KeyExportPolicy Exportable `
  -TextExtension @($san)

$secure = ConvertTo-SecureString -String $PfxPassword -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $secure | Out-Null
Export-Certificate -Cert $cert -FilePath $cerPath | Out-Null

if ($Trust) { Install-TrustedCert $cerPath | Out-Null }

$info = [ordered]@{
  thumbprint = $cert.Thumbprint
  subject    = $cert.Subject
  notAfter   = $cert.NotAfter.ToString('o')
  dns        = @(($DnsCsv -split ',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  ips        = @(($IpsCsv -split ',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  trusted    = [bool]$Trust
}
$json = $info | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($infoPath, $json, (New-Object System.Text.UTF8Encoding($false)))

Write-Output ('CREATED ' + $cert.Thumbprint)
