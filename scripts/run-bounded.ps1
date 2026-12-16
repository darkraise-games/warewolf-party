param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [string[]]$Arguments = @(),
    [int]$TimeoutSeconds = 120,
    [string]$WorkingDirectory = (Get-Location).Path
)

$ErrorActionPreference = 'Stop'
if ($TimeoutSeconds -lt 1) { throw 'TimeoutSeconds must be positive.' }
$taskProcess = [System.Diagnostics.Process]::new()
$taskProcess.StartInfo.FileName = $FilePath
$taskProcess.StartInfo.WorkingDirectory = $WorkingDirectory
$taskProcess.StartInfo.UseShellExecute = $false
$taskProcess.StartInfo.CreateNoWindow = $true
$taskProcess.StartInfo.RedirectStandardOutput = $true
$taskProcess.StartInfo.RedirectStandardError = $true
$taskStarted = $false
foreach ($taskArgument in $Arguments) {
    $taskProcess.StartInfo.ArgumentList.Add($taskArgument)
}

try {
    if (-not $taskProcess.Start()) { throw 'The command did not start.' }
    $taskStarted = $true
    $taskOutput = $taskProcess.StandardOutput.ReadToEndAsync()
    $taskErrors = $taskProcess.StandardError.ReadToEndAsync()
    Write-Output "Started PID $($taskProcess.Id); timeout $TimeoutSeconds seconds"
    $taskTimedOut = $false
    if (-not $taskProcess.WaitForExit($TimeoutSeconds * 1000)) {
        $taskProcess.Kill($true)
        $taskProcess.WaitForExit()
        $taskTimedOut = $true
    }
    Write-Output $taskOutput.GetAwaiter().GetResult()
    Write-Output $taskErrors.GetAwaiter().GetResult()
    if ($taskTimedOut) { Write-Output "Command exceeded $TimeoutSeconds seconds; process tree terminated."; exit 124 }
    exit $taskProcess.ExitCode
}
finally {
    if ($taskStarted -and -not $taskProcess.HasExited) {
        $taskProcess.Kill($true)
        $taskProcess.WaitForExit()
    }
    $taskProcess.Dispose()
}
