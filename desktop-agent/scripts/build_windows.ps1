param(
    [switch]$SkipInstaller
)

$ErrorActionPreference = "Stop"
$AgentRoot = Split-Path -Parent $PSScriptRoot
Set-Location $AgentRoot

$VenvPython = Join-Path $AgentRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    throw "Desktop agent virtual environment not found at $VenvPython"
}

Write-Host "1. Generating Windows application icon..."
& $VenvPython ".\scripts\generate_icon.py"

Write-Host "2. Building Workforce360EmployeeTracker.exe via PyInstaller..."
& $VenvPython -m PyInstaller --clean --noconfirm ".\Workforce360EmployeeTracker.spec"
if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller build failed with exit code $LASTEXITCODE"
}

$ExePath = Join-Path $AgentRoot "dist\Workforce360EmployeeTracker.exe"
if (-not (Test-Path $ExePath)) {
    throw "Expected EXE not produced at $ExePath"
}
Write-Host "Built EXE: $ExePath"

if (-not $SkipInstaller) {
    $IsccCandidates = @(
        "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        "C:\Program Files\Inno Setup 6\ISCC.exe",
        "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
    )
    $Iscc = $IsccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $Iscc) {
        $Cmd = Get-Command ISCC.exe -ErrorAction SilentlyContinue
        if ($Cmd) { $Iscc = $Cmd.Source }
    }

    if ($Iscc) {
        Write-Host "3. Compiling Windows Installer via Inno Setup..."
        & $Iscc ".\installer\setup.iss"
        if ($LASTEXITCODE -ne 0) {
            throw "Inno Setup compilation failed with exit code $LASTEXITCODE"
        }
        Write-Host "Built Setup EXE: $(Join-Path $AgentRoot 'dist\installer\Workforce360EmployeeTrackerSetup.exe')"
    } else {
        Write-Warning "Inno Setup 6 (ISCC.exe) is not installed on this machine. Install Inno Setup 6 and run: ISCC.exe .\installer\setup.iss"
    }
}
