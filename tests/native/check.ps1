# Run ./tests/native/check.ps1 with JDK 17. -Sdk is retained for existing test scripts.
param([string] $Sdk = $env:ANDROID_HOME, [string] $Jdk = $env:JAVA_HOME)
$ErrorActionPreference = 'Stop'
$Java = if ($Jdk) { Join-Path $Jdk 'bin/java' } else { 'java' }
$Javac = if ($Jdk) { Join-Path $Jdk 'bin/javac' } else { 'javac' }
$Root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$Classes = Join-Path $Root '.work/native-build/offline-checks'
New-Item -ItemType Directory -Path $Classes -Force | Out-Null
$Tests = @(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*Checks.java' -File)
& $Javac -encoding UTF-8 -sourcepath (Join-Path $Root 'src') -d $Classes $Tests.FullName
if ($LASTEXITCODE) { throw 'Test compilation failed.' }
foreach ($Test in $Tests) {
    & $Java -cp $Classes "cn.hnust.practice.offline.$($Test.BaseName)"
    if ($LASTEXITCODE) { throw "$($Test.BaseName) failed." }
}
