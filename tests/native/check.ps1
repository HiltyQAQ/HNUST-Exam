# From the project root: ./tests/native/check.ps1 -Sdk <Android SDK> -Jdk <JDK 17>
# Only the test and its Java dependencies are compiled. No APK or network is needed.
param([string] $Sdk = $env:ANDROID_HOME, [string] $Jdk = $env:JAVA_HOME)
$ErrorActionPreference = 'Stop'
if (-not $Sdk) { $Sdk = $env:ANDROID_SDK_ROOT }
if (-not $Sdk) { throw 'Set ANDROID_HOME or pass -Sdk.' }
$Android = (Resolve-Path -LiteralPath (Join-Path $Sdk 'platforms/android-34/android.jar')).Path
$Java = if ($Jdk) { Join-Path $Jdk 'bin/java' } else { 'java' }
$Javac = if ($Jdk) { Join-Path $Jdk 'bin/javac' } else { 'javac' }
$Root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$Classes = Join-Path $Root '.work/native-build/checks'
New-Item -ItemType Directory -Path $Classes -Force | Out-Null
& $Javac -encoding UTF-8 -cp $Android -sourcepath (Join-Path $Root 'src') -d $Classes (Join-Path $PSScriptRoot 'UpdateChecks.java') (Join-Path $PSScriptRoot 'ReadingTimeChecks.java')
if ($LASTEXITCODE) { throw 'Test compilation failed.' }
& $Java -cp ($Classes + [IO.Path]::PathSeparator + $Android) cn.hnust.practice.offline.UpdateChecks $Classes
if ($LASTEXITCODE) { throw 'Offline update checks failed.' }
& $Java -cp ($Classes + [IO.Path]::PathSeparator + $Android) cn.hnust.practice.offline.ReadingTimeChecks
if ($LASTEXITCODE) { throw 'Notice countdown checks failed.' }
