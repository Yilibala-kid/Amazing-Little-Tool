param([string[]]$Tasks = @('assembleDebug', 'testDebugUnitTest', 'lintDebug'))
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path $PSScriptRoot -Parent
$toolsRoot = Join-Path $repoRoot '.build-cache\android-tools'
if (-not (Test-Path -LiteralPath $toolsRoot)) {
    $toolsRoot = Join-Path (Split-Path $repoRoot -Parent) '.build-cache\android-tools'
}
if (-not (Test-Path -LiteralPath (Join-Path $toolsRoot 'sdk'))) {
    throw '未找到便携 Android SDK。请按 README.md 配置本机 SDK 并使用 gradlew.bat。'
}
$jdk = Get-ChildItem -LiteralPath (Join-Path $toolsRoot 'jdk') -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
if (-not $env:JAVA_HOME) { throw '请安装 JDK 17 并设置 JAVA_HOME，或使用 VibeCode 内的便携工具。' }
$env:GRADLE_USER_HOME = Join-Path $toolsRoot 'gradle-cache'
$env:ANDROID_USER_HOME = Join-Path $toolsRoot 'android-user'
$env:ANDROID_HOME = Join-Path $toolsRoot 'sdk'
$buildTemp = Join-Path $toolsRoot 'tmp'
New-Item -ItemType Directory -Force -Path $buildTemp | Out-Null
$env:TEMP = $buildTemp
$env:TMP = $buildTemp
$env:JAVA_TOOL_OPTIONS = "-Duser.home=$toolsRoot\java-home -Djava.io.tmpdir=$buildTemp"
$gradleArgs = @('--no-daemon', '--console=plain', '-Pkotlin.compiler.execution.strategy=in-process')
if ($env:HTTPS_PROXY) {
    $proxyUri = [Uri]$env:HTTPS_PROXY
    $gradleArgs += @("-Dhttps.proxyHost=$($proxyUri.Host)", "-Dhttps.proxyPort=$($proxyUri.Port)",
        "-Dhttp.proxyHost=$($proxyUri.Host)", "-Dhttp.proxyPort=$($proxyUri.Port)")
}
$runner = Join-Path $toolsRoot 'gradle-8.11.1\bin\gradle.bat'
if (-not (Test-Path -LiteralPath $runner)) { $runner = Join-Path $PSScriptRoot 'gradlew.bat' }
Push-Location $PSScriptRoot
try {
    & $runner @gradleArgs @Tasks
    if ($LASTEXITCODE -ne 0) { throw "构建失败，退出码 $LASTEXITCODE" }
    if ($Tasks -contains 'assembleDebug') {
        $distPath = Join-Path $PSScriptRoot 'dist'
        New-Item -ItemType Directory -Force -Path $distPath | Out-Null
        $apkPath = Join-Path $distPath 'NovelSee-debug.apk'
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'app\build\outputs\apk\debug\app-debug.apk') -Destination $apkPath -Force
        $checksum = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLowerInvariant()
        Set-Content -LiteralPath (Join-Path $distPath 'NovelSee-debug.apk.sha256') -Value "$checksum  NovelSee-debug.apk" -Encoding ascii
        Write-Output "安装包已输出到 $apkPath"
    }
}
finally { Pop-Location }
