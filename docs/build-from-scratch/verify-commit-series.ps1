$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'verify-patch-safety.ps1')

$tutorialRoot = $PSScriptRoot
$patchRoot = Join-Path $tutorialRoot 'commits'
$seriesPath = Join-Path $tutorialRoot 'commit-series'
$temporaryBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$temporaryName = 'rental-record-commit-check-' + [Guid]::NewGuid().ToString('N')
$worktree = [IO.Path]::GetFullPath((Join-Path $temporaryBase $temporaryName))

if (-not $worktree.StartsWith($temporaryBase, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The verification directory did not resolve under the system temporary directory.'
}

New-Item -ItemType Directory -Path $worktree | Out-Null

try {
    $patchNames = Get-Content -LiteralPath $seriesPath | Where-Object { $_.Trim() }
    $readmePath = Join-Path $tutorialRoot 'README.md'
    $readme = Get-Content -LiteralPath $readmePath -Raw
    $linkedPatches = [regex]::Matches($readme, '\]\((commits/[^)]+\.patch)\)') |
        ForEach-Object { $_.Groups[1].Value }
    $expectedLinks = $patchNames | ForEach-Object { "commits/$_" }
    $missingLinks = $expectedLinks | Where-Object { $_ -notin $linkedPatches }
    $unexpectedLinks = $linkedPatches | Where-Object { $_ -notin $expectedLinks }
    if ($linkedPatches.Count -ne $patchNames.Count -or $missingLinks -or $unexpectedLinks) {
        throw 'README.md must link each recommended commit patch exactly once.'
    }

    git -C $worktree init --quiet
    if ($LASTEXITCODE -ne 0) { throw 'git init failed.' }
    git -C $worktree config user.name 'Commit Series Verification'
    git -C $worktree config user.email 'verification@example.invalid'
    git -C $worktree config core.autocrlf false

    foreach ($patchName in $patchNames) {
        $patchPath = Join-Path $patchRoot $patchName
        Assert-PatchSafe -PatchPath $patchPath
        git -C $worktree am --quiet $patchPath
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to apply $patchName"
        }
    }

    $manifestPath = Join-Path $tutorialRoot 'expected-tree.sha256'
    $failures = [Collections.Generic.List[string]]::new()
    $manifestPaths = [Collections.Generic.List[string]]::new()
    foreach ($line in Get-Content -LiteralPath $manifestPath) {
        if ($line -notmatch '^([0-9a-f]{64})  (.+)$') {
            $failures.Add("Invalid manifest line: $line")
            continue
        }
        $expected = $Matches[1]
        $manifestPaths.Add($Matches[2])
        $relativePath = $Matches[2].Replace('/', [IO.Path]::DirectorySeparatorChar)
        $filePath = Join-Path $worktree $relativePath
        if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
            $failures.Add("Missing: $relativePath")
            continue
        }
        $actual = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $expected) {
            $failures.Add("Hash mismatch: $relativePath")
        }
    }

    if ($failures.Count -gt 0) {
        throw ($failures -join [Environment]::NewLine)
    }

    Assert-TrackedFilesMatchExpectedTree -Worktree $worktree -ExpectedPaths $manifestPaths

    Write-Output "Verified $($patchNames.Count) README links, safe patch contents, realistic commits, and exact expected-tree parity."
}
finally {
    if (
        (Test-Path -LiteralPath $worktree) -and
        $worktree.StartsWith($temporaryBase, [StringComparison]::OrdinalIgnoreCase) -and
        ([IO.Path]::GetFileName($worktree)).StartsWith('rental-record-commit-check-')
    ) {
        Remove-Item -LiteralPath $worktree -Recurse -Force
    }
}
