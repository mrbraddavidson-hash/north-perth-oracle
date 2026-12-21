param(
  [Parameter(Mandatory = $true)]
  [string]$KeyName,
  [string]$EnvFile = (Join-Path (Split-Path $PSScriptRoot -Parent) ".env.local")
)

$ErrorActionPreference = "Stop"

# Ensure .gitignore protects .env.local
$gitignore = Join-Path (Split-Path $EnvFile -Parent) ".gitignore"
if (Test-Path $gitignore) {
  $gi = Get-Content $gitignore -Raw
  if ($gi -notmatch "\.env\.local|\*\.local") {
    Add-Content -Path $gitignore -Value "`n.env.local"
    Write-Host "Added .env.local to .gitignore" -ForegroundColor Yellow
  }
}

$sec = Read-Host -Prompt "Paste $KeyName (input hidden)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try {
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  if ([string]::IsNullOrWhiteSpace($plain)) {
    Write-Host "Nothing entered — cancelled." -ForegroundColor Yellow
    exit 1
  }

  $line = "$KeyName=$($plain.Trim())"
  if (Test-Path $EnvFile) {
    $lines = @(Get-Content $EnvFile)
    $replaced = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
      if ($lines[$i] -match "^$([regex]::Escape($KeyName))=") {
        $lines[$i] = $line
        $replaced = $true
        break
      }
    }
    if (-not $replaced) { $lines += $line }
    Set-Content -Path $EnvFile -Value $lines -Encoding UTF8
  } else {
    Set-Content -Path $EnvFile -Value $line -Encoding UTF8
  }
  Write-Host "Saved $KeyName to $EnvFile (never logged or echoed)." -ForegroundColor Green
} finally {
  if ($bstr -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
  Remove-Variable plain, line, sec -ErrorAction SilentlyContinue
}
