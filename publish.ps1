#requires -Version 7.0
# 默认只在本地构建。-Bump 只改版本并验证，提交源码后单独运行 -Publish。
[CmdletBinding(DefaultParameterSetName = 'Local')]
param(
    [Parameter(ParameterSetName = 'Local')] [switch] $DryRun,
    [Parameter(ParameterSetName = 'Local')] [switch] $SkipBuild,
    [Parameter(ParameterSetName = 'Local')] [ValidateSet('patch','minor')] [string] $Bump,
    [Parameter(ParameterSetName = 'Remote')] [switch] $Publish,
    [string] $Sdk = $env:ANDROID_HOME,
    [string] $Jdk = $env:JAVA_HOME,
    [string] $BuildTools = '34.0.0',
    [string] $SigningDirectory = (Join-Path $env:LOCALAPPDATA 'HNUST-Android\signing')
)

$ErrorActionPreference = 'Stop'
$packageId = 'cn.hnust.practice.offline'
$certificate = '17cb9d0ade2434524cb4125e3e490ee60d14676b9796dd995055fd660ab7e1ae'
$versionPattern = '^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}$'
if ($SkipBuild -and $Bump) { throw '升级版本号需要重新构建，请移除 -SkipBuild。' }
if (-not $Sdk) { $Sdk = $env:ANDROID_SDK_ROOT }
if (-not $Sdk) { $Sdk = 'C:\dsh-android\sdk' }
if (-not $Jdk) { $Jdk = 'C:\dsh-android\jdk17' }
$Sdk = (Resolve-Path -LiteralPath $Sdk).Path
$Jdk = (Resolve-Path -LiteralPath $Jdk).Path
$tools = Join-Path $Sdk "build-tools\$BuildTools"

function Invoke-ReleaseTool([string] $Program) {
    & $Program @args
    if ($LASTEXITCODE -ne 0) { throw "$Program 执行失败，退出码 $LASTEXITCODE。" }
}

function Get-ReleaseHead {
    if ((Invoke-ReleaseTool git rev-parse --show-prefix) -or
        (Invoke-ReleaseTool git branch --show-current) -cne 'main') {
        throw '请在项目独立 Git 仓库的 main 分支发布。'
    }
    $pattern = '^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)' + [regex]::Escape($repo) + '(\.git)?$'
    $fetchUrls = @(Invoke-ReleaseTool git remote get-url --all origin)
    $pushUrls = @(Invoke-ReleaseTool git remote get-url --push --all origin)
    if ($fetchUrls.Count -ne 1 -or $fetchUrls[0] -notmatch $pattern -or
        $pushUrls.Count -ne 1 -or $pushUrls[0] -notmatch $pattern) {
        throw "origin 的读取和推送地址必须各自唯一，并指向 github.com/$repo。"
    }
    if ((Invoke-ReleaseTool git --no-optional-locks status --porcelain --untracked-files=all) -or
        (Invoke-ReleaseTool git ls-files --others --ignored --exclude-standard '--' src res web)) {
        throw '请先检查并提交修改，清理 src、res、web 内未跟踪的文件。'
    }
    Invoke-ReleaseTool git ls-files --error-unmatch '--' AndroidManifest.xml web/app.js web/update-source.txt RELEASE_NOTES.md build.ps1 publish.ps1 .github/workflows/release.yml | Out-Null
    if (Invoke-ReleaseTool git ls-files '--' dist) { throw '请勿在 main 分支跟踪 dist 下的构建产物。' }
    return (Invoke-ReleaseTool git rev-parse --verify HEAD)
}

function Assert-ReleaseUpgrade {
    # --refs 排除带注释标签的解引用结果。查询失败时禁止继续推送。
    $refs = @(Invoke-ReleaseTool git ls-remote --refs --tags origin 'refs/tags/v*')
    foreach ($ref in $refs) {
        if ($ref -cmatch '^[0-9a-f]+\s+refs/tags/v([0-9]+\.[0-9]+\.[0-9]+)$') {
            $previous = $Matches[1]
            if ([version]$previous -ge [version]$versionName) {
                throw "$tag 必须高于远程已有的版本标签 v$previous。"
            }
        }
    }
}

function New-ReleaseCommit {
    # 用独立索引创建 main 的子提交，附件仅出现在该版本标签中。
    $work = [IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot '.work'))
    $index = Join-Path $work.FullName ('release-' + [guid]::NewGuid().ToString('N') + '.index')
    $savedIndex = $env:GIT_INDEX_FILE
    try {
        $env:GIT_INDEX_FILE = $index
        Invoke-ReleaseTool git read-tree $head
        Invoke-ReleaseTool git add -f '--' $apk $json
        $tree = Invoke-ReleaseTool git write-tree
        $files = @(Invoke-ReleaseTool git diff-tree --no-commit-id --name-only -r $head $tree)
        if ($files.Count -ne 2 -or $files -cnotcontains $apk -or $files -cnotcontains $json) {
            throw '版本提交必须只新增本次校验的 APK 和 update.json。'
        }
        foreach ($file in $files) {
            if ((Invoke-ReleaseTool git rev-parse "$($tree):$file") -cne (Invoke-ReleaseTool git hash-object --no-filters $file)) {
                throw "Git 改变了 $file 的内容，请检查文件属性。"
            }
        }
        return (Invoke-ReleaseTool git commit-tree $tree '-p' $head -m "Release $tag")
    } finally {
        $env:GIT_INDEX_FILE = $savedIndex
        if (Test-Path -LiteralPath $index -PathType Leaf) { Remove-Item -LiteralPath $index }
    }
}

function Assert-ReleaseApk([string] $Apk) {
    $badging = @(Invoke-ReleaseTool "$tools\aapt2.exe" dump badging $Apk)
    $expected = "package: name='$packageId' versionCode='$versionCode' versionName='$versionName'"
    if (-not $badging[0].StartsWith($expected, [StringComparison]::Ordinal)) {
        throw 'APK 包名或版本号不符，请重新构建。'
    }
    $signers = @(Invoke-ReleaseTool "$tools\apksigner.bat" verify --print-certs $Apk |
        Where-Object { $_ -match '^Signer #\d+ certificate SHA-256 digest:' })
    if ($signers.Count -ne 1 -or $signers[0] -ne "Signer #1 certificate SHA-256 digest: $certificate") {
        throw 'APK 与已安装版本签名不一致，请恢复原始签名文件后重新构建。'
    }
    $archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Apk).Path)
    try {
        $reader = [IO.StreamReader]::new($archive.GetEntry('assets/update-source.txt').Open())
        try {
            if ($reader.ReadToEnd().Trim() -cne $repo) { throw 'APK 中的更新仓库与当前配置不一致。' }
        } finally { $reader.Dispose() }
    } finally { $archive.Dispose() }
}

$oldJava = $env:JAVA_HOME
$oldIndex = $env:GIT_INDEX_FILE
Push-Location -LiteralPath $PSScriptRoot
try {
    $env:JAVA_HOME = $Jdk
    $repo = ([string](Get-Content -LiteralPath web/update-source.txt -Raw)).Trim()
    if ($repo -cnotmatch '^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100}$' -or $repo -match '/\.\.?$') {
        throw '请在 web/update-source.txt 中填写一行 GitHub 仓库名 owner/repo。'
    }
    $notes = ([string](Get-Content -LiteralPath RELEASE_NOTES.md -Raw)).Trim()
    if (-not $notes -or $notes.Length -gt 4096) { throw 'RELEASE_NOTES.md 需要 1 至 4096 个字符的更新说明。' }
    $xmlText = Get-Content -LiteralPath AndroidManifest.xml -Raw
    $manifest = ([xml]$xmlText).manifest
    $versionCode = [int]$manifest.versionCode
    $versionName = [string]$manifest.versionName
    if ($manifest.package -cne $packageId -or $versionName -notmatch $versionPattern) {
        throw '请检查 AndroidManifest.xml 中的包名和三段式版本号。'
    }
    $app = Get-Content -LiteralPath web/app.js -Raw
    # 保留题库来源的版本号，即使将来应用也发布到 1.2.5。
    $versionText = [regex]::new('(?<!HNUST 仿真平台 )(?<![\d.])' + [regex]::Escape($versionName) + '(?![\d.])')
    if (-not $versionText.IsMatch($app)) { throw 'web/app.js 中的应用版本与 AndroidManifest.xml 不一致。' }
    if (-not $SkipBuild) {
        $SigningDirectory = (Resolve-Path -LiteralPath $SigningDirectory).Path
        foreach ($file in 'release.p12','password.dpapi') {
            if (-not (Test-Path -LiteralPath (Join-Path $SigningDirectory $file) -PathType Leaf)) {
                throw "缺少原签名文件 $file，已停止构建。"
            }
        }
    }
    if ($Bump) {
        $old = [version]$versionName
        $next = if ($Bump -eq 'minor') { "$($old.Major).$($old.Minor + 1).0" }
                else { "$($old.Major).$($old.Minor).$($old.Build + 1)" }
        $nextCode = [int]($versionCode + 1)
        if ($next -notmatch $versionPattern) { throw '新版本号超出允许范围。' }
        $xmlText = $xmlText.Replace('android:versionName="' + $versionName + '"', 'android:versionName="' + $next + '"')
        $xmlText = $xmlText.Replace('android:versionCode="' + $versionCode + '"', 'android:versionCode="' + $nextCode + '"')
        $updated = ([xml]$xmlText).manifest
        if ($updated.versionName -ne $next -or [int]$updated.versionCode -ne $nextCode) { throw '无法自动替换版本号。' }
        Set-Content -LiteralPath AndroidManifest.xml -Value $xmlText -NoNewline -Encoding utf8NoBOM
        Set-Content -LiteralPath web/app.js -Value $versionText.Replace($app, $next) -NoNewline -Encoding utf8NoBOM
        $versionName = $next
        $versionCode = $nextCode
        Write-Host "已修改本地版本号为 $versionName ($versionCode)。重试构建时请省略 -Bump。"
    }
    if ($versionCode -lt 4 -or [version]$versionName -lt [version]'1.2.0') {
        throw '禁止发布低于首个支持在线更新的版本 1.2.0 (4) 的安装包。'
    }
    $tag = "v$versionName"
    if ($Publish) {
        # 检查仓库默认索引，退出时恢复调用者的自定义索引环境。
        $env:GIT_INDEX_FILE = $null
        $head = Get-ReleaseHead
        Assert-ReleaseUpgrade
    }
    if (-not $SkipBuild) {
        & "$PSScriptRoot\build.ps1" -Sdk $Sdk -Jdk $Jdk -BuildTools $BuildTools -SigningDirectory $SigningDirectory
    }
    $apkName = "HNUST-Exam-$versionName.apk"
    $apk = "dist/$apkName"
    $json = 'dist/update.json'
    Assert-ReleaseApk 'dist/HNUST-Android.apk'
    Copy-Item -LiteralPath dist/HNUST-Android.apk -Destination $apk
    $size = (Get-Item -LiteralPath $apk).Length
    if ($size -lt 1 -or $size -gt 100MB) { throw '安装包大小超出客户端允许范围。' }
    $update = [ordered]@{
        versionCode = $versionCode
        versionName = $versionName
        notes       = $notes
        sha256      = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
        size        = $size
        apkUrl      = "https://github.com/$repo/releases/download/$tag/$apkName"
    }
    # 仓库统一使用 LF，保证磁盘和版本提交中的清单字节一致。
    $content = ($update | ConvertTo-Json).Replace([Environment]::NewLine, [string][char]10) + [char]10
    Set-Content -LiteralPath $json -Value $content -Encoding utf8NoBOM -NoNewline
    Write-Host "已验证 $apk 和 $json，SHA-256 $($update.sha256)"
    if (-not $Publish) {
        Write-Host '本地检查完成，未联网发布。正式发布前请检查更新说明，并将代码和版本号提交到 main。'
        return
    }

    if ((Get-ReleaseHead) -cne $head) { throw '构建期间 HEAD 已变更，请重新构建。' }
    $commit = New-ReleaseCommit
    Invoke-ReleaseTool git -c push.followTags=false -c remote.origin.mirror=false push --atomic origin "$($head):refs/heads/main" "$($commit):refs/tags/$tag"
    Write-Host "已推送 main 提交 $head 和 $tag 对应的版本提交 $commit。"
    Write-Host "请查看 GitHub Actions 的校验和发布结果 https://github.com/$repo/actions/workflows/release.yml"
} finally {
    Pop-Location
    $env:JAVA_HOME = $oldJava
    if ($Publish) { $env:GIT_INDEX_FILE = $oldIndex }
}
