# Deploys this backend folder to the SplitOuting server, rebuilds the API container and checks
# that the live API answers. There is no local database: backend changes are checked here.
#
# Usage (Windows PowerShell 5.1):
#   & "d:\Project Apps\splitouting\backend\deploy\deploy.ps1"
#
# Needs the server SSH key in $HOME\.splitouting-deploy (id_ed25519 + known_hosts).
# The server keeps its own deploy/.env (secrets); it is never sent from here.
param(
    [string]$Server = 'ubuntu@130.210.78.104',
    [string]$Domain = '130-210-78-104.sslip.io',
    [string]$KeyDir = (Join-Path $HOME '.splitouting-deploy')
)

$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
$key = Join-Path $KeyDir 'id_ed25519'
$knownHosts = Join-Path $KeyDir 'known_hosts'
$archive = Join-Path $env:TEMP 'splitouting-backend.tgz'
$sshOpts = @('-i', $key, '-o', "UserKnownHostsFile=$knownHosts")
# Windows' own tools, so a Git Bash tar or ssh earlier on PATH is never picked up.
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'
$scp = Join-Path $env:SystemRoot 'System32\OpenSSH\scp.exe'
$ssh = Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe'

Write-Host 'Packing the backend (without deploy/.env)...'
& $tar --exclude=./deploy/.env --exclude=*.exe -czf $archive -C $backend .
if ($LASTEXITCODE -ne 0) { throw 'Packing the backend failed.' }

Write-Host "Sending to $Server..."
& $scp @sshOpts $archive "${Server}:/tmp/splitouting-backend.tgz"
if ($LASTEXITCODE -ne 0) { throw 'Copying to the server failed.' }

Write-Host 'Rebuilding the API container...'
$remote = 'set -e; cd ~/splitouting/backend; tar -xzf /tmp/splitouting-backend.tgz; ' +
    'rm /tmp/splitouting-backend.tgz; cd deploy; sudo docker compose up -d --build api'
& $ssh @sshOpts $Server $remote
if ($LASTEXITCODE -ne 0) { throw 'Rebuilding on the server failed.' }

Write-Host "Checking https://$Domain/healthz ..."
for ($try = 1; $try -le 10; $try++) {
    try {
        $res = Invoke-WebRequest -Uri "https://$Domain/healthz" -UseBasicParsing -TimeoutSec 10
        if ($res.StatusCode -eq 200 -and $res.Content -match '"ok"') {
            Write-Host "Deployed: the API is up ($($res.Content))."
            exit 0
        }
    } catch {
        Start-Sleep -Seconds 3
    }
}
throw 'The API did not answer healthy within 30 seconds. Check: ssh to the server, then sudo docker compose logs api'
