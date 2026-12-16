# Builds the Android app: dist\ZhongwenImmersion.apk
# Usage (PowerShell, from anywhere):  powershell -ExecutionPolicy Bypass -File android\build-apk.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here

# --- tools: JDK 17, Android SDK, Gradle 8.7 (downloaded into your user profile) ---
if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
  $jdk = Get-ChildItem "$env:USERPROFILE\.jdks" -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $jdk) { throw 'JDK 17 not found. Install it (e.g. Eclipse Temurin 17) or set JAVA_HOME.' }
  $env:JAVA_HOME = $jdk.FullName
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$gradle = Get-ChildItem "$env:USERPROFILE\.gradle-dist" -Directory -Filter 'gradle-8*' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $gradle) { throw 'Gradle 8 not found in ~\.gradle-dist (download gradle-8.7-bin.zip from gradle.org and unzip it there).' }
"sdk.dir=$($env:ANDROID_HOME -replace '\\','\\')" | Set-Content -Encoding ascii "$here\local.properties"

# --- signing key (created once; keep android\keystore safe: app updates must use the same key) ---
$ks = "$here\keystore"
if (-not (Test-Path "$ks\keystore.properties")) {
  New-Item -ItemType Directory -Force $ks | Out-Null
  $pw = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
  Remove-Item "$ks\zhongwen.jks" -ErrorAction SilentlyContinue
  cmd /c "`"$env:JAVA_HOME\bin\keytool.exe`" -genkeypair -keystore `"$ks\zhongwen.jks`" -alias zhongwen -keyalg RSA -keysize 2048 -validity 10000 -storepass $pw -keypass $pw -dname `"CN=Zhongwen Immersion`" >nul 2>&1"
  if ($LASTEXITCODE -ne 0) { throw 'keytool failed' }
  @("storeFile=keystore/zhongwen.jks", "storePassword=$pw", "keyAlias=zhongwen", "keyPassword=$pw") | Set-Content -Encoding ascii "$ks\keystore.properties"
  Write-Host 'Created signing key in android\keystore (back it up).'
}

# --- widget data, then build ---
Push-Location $root
node tools/build-widget-data.mjs
Pop-Location
Push-Location $here
cmd /c "`"$($gradle.FullName)\bin\gradle.bat`" assembleRelease --no-daemon --console=plain 2>&1"
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { throw "Gradle build failed ($code)" }

New-Item -ItemType Directory -Force "$root\dist" | Out-Null
Copy-Item "$here\app\build\outputs\apk\release\app-release.apk" "$root\dist\ZhongwenImmersion.apk" -Force
$mb = [math]::Round((Get-Item "$root\dist\ZhongwenImmersion.apk").Length / 1MB, 1)
Write-Host "Built dist\ZhongwenImmersion.apk ($mb MB)"
