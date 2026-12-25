# Offline build on Windows. Only the Android SDK and JDK 17 are required.
[CmdletBinding()]
param(
    [string] $Sdk = $env:ANDROID_HOME,
    [string] $Jdk = $env:JAVA_HOME,
    [string] $BuildTools = '34.0.0',
    [string] $SigningDirectory = (Join-Path $env:LOCALAPPDATA 'HNUST-Android\signing')
)

$ErrorActionPreference = 'Stop'
if (-not $Sdk) { $Sdk = $env:ANDROID_SDK_ROOT }
if (-not $Sdk) { $Sdk = 'C:\dsh-android\sdk' }
if (-not $Jdk) { $Jdk = 'C:\dsh-android\jdk17' }
$Sdk = (Resolve-Path -LiteralPath $Sdk).Path
$Jdk = (Resolve-Path -LiteralPath $Jdk).Path
$Build = Join-Path $Sdk "build-tools\$BuildTools"
$Android = Join-Path $Sdk 'platforms\android-34\android.jar'
$SigningDirectory = [IO.Path]::GetFullPath($SigningDirectory)
$Keystore = Join-Path $SigningDirectory 'release.p12'
$Secret = Join-Path $SigningDirectory 'password.dpapi'
$OutputDirectory = Join-Path $PSScriptRoot 'dist'
$Output = Join-Path $OutputDirectory 'HNUST-Android.apk'
$TempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
$Work = Join-Path $TempRoot ("hnust-apk-" + [guid]::NewGuid().ToString('N'))

function Invoke-AndroidTool([string] $Program) {
    & $Program @args
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

function Test-PackagedAssets {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $Work 'signed.apk'))
    try {
        $root = (Resolve-Path -LiteralPath 'assets').Path
        $files = @(Get-ChildItem -LiteralPath $root -File -Recurse)
        foreach ($file in $files) {
            $entry = 'assets/' + $file.FullName.Substring($root.Length + 1).Replace('\','/')
            $item = $archive.GetEntry($entry)
            if ($null -eq $item -or $item.Length -ne $file.Length) {
                throw "Missing or incomplete APK asset: $entry"
            }
        }
        Write-Host "Checked $($files.Count) packaged assets."
    } finally {
        $archive.Dispose()
    }
}

function Initialize-LocalSignature {
    if ((Test-Path -LiteralPath $Keystore) -ne (Test-Path -LiteralPath $Secret)) {
        throw "Incomplete signing files in $SigningDirectory. Restore both release.p12 and password.dpapi."
    }
    if (Test-Path -LiteralPath $Keystore) {
        $encrypted = Get-Content -LiteralPath $Secret -Raw
        $secure = ConvertTo-SecureString -String $encrypted.Trim()
        $env:HNUST_BUILD_PASSWORD = [Net.NetworkCredential]::new('', $secure).Password
        return
    }

    # Keep credentials outside the workspace. DPAPI ties password access to this Windows user.
    [IO.Directory]::CreateDirectory($SigningDirectory) | Out-Null
    $bytes = [byte[]]::new(32)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $env:HNUST_BUILD_PASSWORD = [Convert]::ToBase64String($bytes)
    $secure = ConvertTo-SecureString -String $env:HNUST_BUILD_PASSWORD -AsPlainText -Force
    $wrapped = ConvertFrom-SecureString -SecureString $secure
    $newKey = Join-Path $Work 'new-release.p12'
    Invoke-AndroidTool "$Jdk\bin\keytool.exe" '-J-Duser.language=en' -genkeypair -noprompt -alias release -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Offline Practice Local Build' -storetype PKCS12 -keystore $newKey '-storepass:env' HNUST_BUILD_PASSWORD '-keypass:env' HNUST_BUILD_PASSWORD
    [IO.File]::Copy($newKey, $Keystore, $false)
    [IO.File]::WriteAllText($Secret, $wrapped, [Text.Encoding]::ASCII)
}

foreach ($inputPath in @($Android, "$Build\aapt2.exe", "$Build\d8.bat", "$Build\zipalign.exe",
        "$Build\apksigner.bat", "$Jdk\bin\javac.exe", "$Jdk\bin\jar.exe", "$Jdk\bin\keytool.exe",
        "$PSScriptRoot\AndroidManifest.xml", "$PSScriptRoot\web\index.html",
        "$PSScriptRoot\res\mipmap-xxxhdpi\ic_launcher.png",
        "$PSScriptRoot\res\mipmap-anydpi-v26\ic_launcher.xml",
        "$PSScriptRoot\res\mipmap-anydpi-v33\ic_launcher.xml")) {
    if (-not (Test-Path -LiteralPath $inputPath -PathType Leaf)) { throw "Missing input: $inputPath" }
}

$prevJava = $env:JAVA_HOME
$prevPassword = $env:HNUST_BUILD_PASSWORD
$env:JAVA_HOME = $Jdk
New-Item -ItemType Directory -Path $Work | Out-Null
Push-Location -LiteralPath $Work
try {
    # Stage only the source and assets, so local data extraction files can never enter the APK.
    foreach ($part in @('AndroidManifest.xml', 'src', 'res')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $part) -Destination $Work -Recurse
    }
    # On Windows aapt2 -A can emit backslashes in nested asset paths.
    # Use jar to add assets below, so all APK entries have Android-style separators.
    Copy-Item -LiteralPath "$PSScriptRoot\web" -Destination "$Work\assets" -Recurse
    New-Item -ItemType Directory -Path 'classes','dex' | Out-Null
    Invoke-AndroidTool "$Build\aapt2.exe" compile --dir res -o compiled.zip
    Invoke-AndroidTool "$Build\aapt2.exe" link -I $Android --manifest AndroidManifest.xml -o unsigned.apk compiled.zip
    $sources = @(Get-ChildItem -LiteralPath 'src' -Recurse -Filter '*.java' -File | ForEach-Object { $_.FullName })
    Invoke-AndroidTool "$Jdk\bin\javac.exe" '-J-Duser.language=en' -encoding UTF-8 -source 8 -target 8 -bootclasspath "$Android;$Build\core-lambda-stubs.jar" -d classes @sources
    Invoke-AndroidTool "$Jdk\bin\jar.exe" cf classes.jar -C classes .
    Invoke-AndroidTool "$Build\d8.bat" --release --min-api 26 --lib $Android --output dex classes.jar
    Invoke-AndroidTool "$Jdk\bin\jar.exe" uf unsigned.apk -C dex classes.dex assets
    Invoke-AndroidTool "$Build\zipalign.exe" -f 4 unsigned.apk aligned.apk
    Initialize-LocalSignature
    Invoke-AndroidTool "$Build\apksigner.bat" sign --ks $Keystore --ks-key-alias release --ks-pass env:HNUST_BUILD_PASSWORD --out signed.apk aligned.apk
    $env:HNUST_BUILD_PASSWORD = $prevPassword
    Invoke-AndroidTool "$Build\apksigner.bat" verify --verbose --print-certs signed.apk
    Invoke-AndroidTool "$Build\zipalign.exe" -c 4 signed.apk
    Test-PackagedAssets
    [IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
    Copy-Item -LiteralPath 'signed.apk' -Destination $Output -Force
    Write-Host "APK: $Output"
    Write-Host "SHA256: $((Get-FileHash -LiteralPath $Output -Algorithm SHA256).Hash)"
} finally {
    Pop-Location
    $env:JAVA_HOME = $prevJava
    $env:HNUST_BUILD_PASSWORD = $prevPassword
    $actual = (Resolve-Path -LiteralPath $Work).Path
    if ([IO.Path]::GetDirectoryName($actual) -eq $TempRoot -and [IO.Path]::GetFileName($actual) -match '^hnust-apk-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $actual -Recurse -Force
    }
}
