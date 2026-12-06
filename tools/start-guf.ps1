$ErrorActionPreference = 'Stop'
try {
  [Net.ServicePointManager]::SecurityProtocol =
    [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

$Root = Split-Path -Parent $PSScriptRoot
$Server = Join-Path $Root 'server'
$Runtime = Join-Path $Root 'runtime'
$NodeVersion = 'v20.18.1'
$NodeExe = Join-Path $Runtime "node-$NodeVersion-win-x64\node.exe"

function Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host "ERROR: $text" -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
function PortOpen($port) {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', $port)
    $client.Close()
    return $true
  } catch {
    return $false
  }
}

Write-Host ''
Write-Host 'Game UI Forge - portable launcher' -ForegroundColor Green
Write-Host '--------------------------------' -ForegroundColor DarkGray

# 1. Find or download a portable Node runtime (no admin required).
if (-not (Test-Path -LiteralPath $NodeExe)) {
  $systemNode = Get-Command node -ErrorAction SilentlyContinue
  if ($systemNode) {
    $version = & $systemNode.Source -v
    $major = 0
    [void][int]::TryParse(($version -replace '^v','').Split('.')[0], [ref]$major)
    if ($major -ge 18) {
      $NodeExe = $systemNode.Source
      Step "Using system Node $version"
    }
  }
}

if (-not (Test-Path -LiteralPath $NodeExe)) {
  Step "Downloading portable Node $NodeVersion (one-time, about 30 MB)..."
  New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
  $zip = Join-Path $Runtime "node-$NodeVersion.zip"
  $urls = @(
    "https://npmmirror.com/mirrors/node/$NodeVersion/node-$NodeVersion-win-x64.zip",
    "https://nodejs.org/dist/$NodeVersion/node-$NodeVersion-win-x64.zip"
  )
  $downloaded = $false
  $lastError = ''
  foreach ($url in $urls) {
    try {
      Write-Host "    $url"
      Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
      $downloaded = $true
      break
    } catch {
      $lastError = $_.Exception.Message
    }
  }
  if (-not $downloaded) {
    Fail "Could not download Node. Install Node.js 18+ or put node.exe at runtime\node-$NodeVersion-win-x64\node.exe. Details: $lastError"
  }
  Expand-Archive -LiteralPath $zip -DestinationPath $Runtime -Force
  Remove-Item -LiteralPath $zip -Force
  if (-not (Test-Path -LiteralPath $NodeExe)) { Fail "Node runtime not found after extraction: $NodeExe" }
  Step "Portable Node ready"
}

# 2. API key lives only in server/.env.
$envFile = Join-Path $Server '.env'
$envExample = Join-Path $Root '.env.example'
if (-not (Test-Path -LiteralPath $envFile)) {
  Copy-Item -LiteralPath $envExample -Destination $envFile
}
$envText = Get-Content -LiteralPath $envFile -Raw -Encoding UTF8
if ($envText -notmatch 'API_KEY\s*=\s*\S+') {
  Write-Host ''
  Write-Host 'server\.env has no API_KEY yet.' -ForegroundColor Yellow
  Write-Host 'Notepad will open. Paste your Sansi API key after API_KEY=, save and close Notepad.' -ForegroundColor Yellow
  Start-Process notepad.exe -ArgumentList $envFile
  Read-Host 'After saving the key, press Enter here'
  $envText = Get-Content -LiteralPath $envFile -Raw -Encoding UTF8
  if ($envText -notmatch 'API_KEY\s*=\s*\S+') { Fail 'API_KEY is still empty in server\.env' }
}

$backend = Join-Path $Server 'gemini-web2api-go.exe'
if (-not (Test-Path -LiteralPath $backend)) { Fail "server\gemini-web2api-go.exe not found" }
New-Item -ItemType Directory -Force -Path (Join-Path $Server 'data') | Out-Null

# 3. Start backend + proxy; skip if already running.
if (-not (PortOpen 8083)) {
  Step 'Starting local Gemini backend on 8083...'
  Start-Process -FilePath $backend -ArgumentList @('--port','8083','--admin-token','guf-admin','--db',(Join-Path $Server 'data\gemini.db')) -WorkingDirectory $Server
} else {
  Step 'Port 8083 is already open; keep the existing backend'
}

if (-not (PortOpen 8084)) {
  Step 'Starting CORS proxy on 8084...'
  Start-Process -FilePath $NodeExe -ArgumentList @('cors-proxy.js') -WorkingDirectory $Server
} else {
  Step 'Port 8084 is already open; keep the existing proxy'
}

Start-Sleep -Seconds 2
Start-Process 'http://localhost:8083/admin'

Write-Host ''
Write-Host 'Game UI Forge is running:' -ForegroundColor Green
Write-Host '  Backend admin : http://localhost:8083/admin   token: guf-admin'
Write-Host '  Plugin proxy  : http://localhost:8084'
Write-Host ''
Write-Host 'Next: import plugin/manifest.json in Figma Desktop (Plugins > Development > Import plugin from manifest).'
Write-Host 'Logs: server\data\guf.log    Task: server\data\guf-task.json'
Write-Host 'Stop: run server\停止后端.bat or close the two server windows.'
Write-Host ''
Read-Host 'Press Enter to close this launcher (servers keep running)'
