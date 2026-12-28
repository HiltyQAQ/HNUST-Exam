# Run ./tests/native/check.ps1 with JDK 17 and Android SDK platform 34.
param([string] $Sdk = $env:ANDROID_HOME, [string] $Jdk = $env:JAVA_HOME)
$ErrorActionPreference = 'Stop'
if (-not $Sdk) { $Sdk = $env:ANDROID_SDK_ROOT }
if (-not $Sdk) { $Sdk = 'C:\dsh-android\sdk' }
$Android = (Resolve-Path -LiteralPath (Join-Path $Sdk 'platforms/android-34/android.jar')).Path
$Java = if ($Jdk) { Join-Path $Jdk 'bin/java' } else { 'java' }
$Javac = if ($Jdk) { Join-Path $Jdk 'bin/javac' } else { 'javac' }
$Root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$Classes = Join-Path $Root '.work/native-build/offline-checks'
New-Item -ItemType Directory -Path $Classes -Force | Out-Null
$Tests = @(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*Checks.java' -File)
& $Javac -encoding UTF-8 -cp $Android -sourcepath (Join-Path $Root 'src') -d $Classes $Tests.FullName
if ($LASTEXITCODE) { throw 'Test compilation failed.' }
foreach ($Test in $Tests) {
    & $Java -cp ($Classes + [IO.Path]::PathSeparator + $Android) "cn.hnust.practice.offline.$($Test.BaseName)" $Classes
    if ($LASTEXITCODE) { throw "$($Test.BaseName) failed." }
}
