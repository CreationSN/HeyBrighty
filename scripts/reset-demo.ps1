param(
  [switch]$ConfirmReset
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmReset) {
  throw 'This removes the isolated demo database only. Re-run with -ConfirmReset to proceed.'
}

$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
  $volumeName = 'heybrighty-dev_demo_data'
  $volumeJson = docker volume inspect $volumeName
  if ($LASTEXITCODE -ne 0) {
    throw "Expected demo volume '$volumeName' was not found."
  }
  $volume = ($volumeJson | ConvertFrom-Json)[0]
  if ($volume.Labels.'com.docker.compose.project' -ne 'heybrighty-dev' -or
      $volume.Labels.'com.docker.compose.volume' -ne 'demo_data') {
    throw "Volume '$volumeName' is not the expected Compose demo_data volume."
  }

  docker compose --profile demo stop demo-api demo-db
  if ($LASTEXITCODE -ne 0) { throw 'Could not stop the demo services.' }
  docker volume rm $volumeName
  if ($LASTEXITCODE -ne 0) { throw 'Could not remove the isolated demo volume.' }
  docker compose --profile demo up -d --build demo-db demo-api
  if ($LASTEXITCODE -ne 0) { throw 'Could not recreate the isolated demo services.' }
}
finally {
  Pop-Location
}
