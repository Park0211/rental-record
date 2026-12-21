$ErrorActionPreference = 'Stop'

function Assert-PatchSafe {
    param(
        [Parameter(Mandatory)]
        [string]$PatchPath
    )

    $content = Get-Content -LiteralPath $PatchPath -Raw
    $patchName = Split-Path -Leaf $PatchPath
    $pathMatches = [regex]::Matches(
        $content,
        '(?m)^diff --git a/(.+?) b/(.+?)\r?$'
    )
    $forbiddenDirectories = @(
        '.data',
        'coverage',
        'dist',
        'evidence',
        'node_modules',
        'playwright-report',
        'test-results'
    )

    foreach ($match in $pathMatches) {
        $relativePath = $match.Groups[2].Value.Replace('\', '/')
        $segments = $relativePath -split '/'
        if ($segments | Where-Object { $_ -in $forbiddenDirectories }) {
            throw "$patchName contains a generated or local-only path: $relativePath"
        }

        $fileName = $segments[-1]
        if (
            ($fileName -match '^\.env(?:\..+)?$' -and $fileName -ne '.env.example') -or
            $fileName -match '(?i)(?:\.log|\.tmp|\.bak|\.swp|~)$' -or
            $fileName -in @('.DS_Store', 'Thumbs.db')
        ) {
            throw "$patchName contains a local-only file: $relativePath"
        }
    }

    $addedText = (($content -split '\r?\n') |
        Where-Object { $_.StartsWith('+') -and -not $_.StartsWith('+++') } |
        ForEach-Object { $_.Substring(1) }) -join [Environment]::NewLine

    $sensitivePatterns = [ordered]@{
        'private key material' = '-----BEGIN [A-Z ]*PRIVATE KEY-----'
        'AWS access key' = '\bAKIA[0-9A-Z]{16}\b'
        'GitHub token' = '\bgh[pousr]_[A-Za-z0-9]{30,}\b'
        'OpenAI secret key' = '\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b'
        'Slack token' = '\bxox[baprs]-[A-Za-z0-9-]{10,}\b'
        'JWT-like secret' = '\beyJhbGciOiJ[A-Za-z0-9_-]{40,}\b'
        'personal absolute path' = '(?i)(?:[A-Z]:\\Users\\[^\\\s]+|/Users/[^/\s]+|/home/[^/\s]+)'
    }

    foreach ($entry in $sensitivePatterns.GetEnumerator()) {
        if ($addedText -match $entry.Value) {
            throw "$patchName contains $($entry.Key)."
        }
    }
}

function Assert-TrackedFilesMatchExpectedTree {
    param(
        [Parameter(Mandatory)]
        [string]$Worktree,
        [Parameter(Mandatory)]
        [string[]]$ExpectedPaths
    )

    $expected = @($ExpectedPaths)
    $tracked = @(git -C $Worktree ls-files)
    if ($LASTEXITCODE -ne 0) {
        throw 'git ls-files failed.'
    }

    $unexpected = $tracked | Where-Object { $_ -notin $expected }
    $untrackedByManifest = $expected | Where-Object { $_ -notin $tracked }
    if ($unexpected -or $untrackedByManifest) {
        $messages = [Collections.Generic.List[string]]::new()
        foreach ($path in $unexpected) {
            $messages.Add("Tracked but absent from expected-tree.sha256: $path")
        }
        foreach ($path in $untrackedByManifest) {
            $messages.Add("Listed by expected-tree.sha256 but not tracked: $path")
        }
        throw ($messages -join [Environment]::NewLine)
    }
}
