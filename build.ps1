param([switch]$Staging)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$wv=Join-Path $env:USERPROFILE '.nuget\packages\microsoft.web.webview2\1.0.2903.40'
$lib=Join-Path $wv 'lib\net462'
if (!(Test-Path $lib)) {throw 'Install Microsoft.Web.WebView2 1.0.2903.40 (NuGet) before building.'}
$out=if($Staging){Join-Path $PSScriptRoot 'build'}else{$PSScriptRoot}
$env:MEMORA_UI=Join-Path $out 'app\ui'
New-Item -ItemType Directory -Force -Path "$out\app\ui","$out\app\licenses" | Out-Null
if($Staging){
    New-Item -ItemType Directory -Force -Path "$out\tests" | Out-Null
    Copy-Item 'tests\native.js','tests\organize.js','tests\phone.js' "$out\tests"
    Copy-Item 'Memora.exe.config' $out
}
node bundle.cjs
if($LASTEXITCODE){throw 'UI build failed'}
Copy-Item -LiteralPath 'src\index.html','src\lake.css','src\app.css','src\study.css','src\fresh.css','src\focus.css','src\phone.css' -Destination "$out\app\ui" -Force
Copy-Item 'native\lesson.py','native\excerpts.py','native\replica.py','native\phone.py' "$out\app"
Copy-Item 'node_modules\@zip.js\zip.js\LICENSE' "$out\app\licenses\zip-js.txt"
Copy-Item 'node_modules\tesseract.js-core\LICENSE' "$out\app\licenses\Tesseract-core.txt"
'Tesseract OCR, English and Russian tessdata (Apache License 2.0) https://github.com/tesseract-ocr/tessdata_fast' | Set-Content -Encoding UTF8 "$out\app\licenses\Tesseract-data.txt"
foreach($module in @('katex','highlight.js','lucide','perfect-freehand','fflate')){Copy-Item "node_modules\$module\LICENSE" "$out\app\licenses\$module.txt"}
Copy-Item "$wv\LICENSE.txt" "$out\app\licenses\WebView2.txt"
Copy-Item "$wv\NOTICE.txt" "$out\app\licenses\WebView2-notice.txt"
Copy-Item 'node_modules\@fontsource-variable\literata\LICENSE' "$out\app\licenses\Literata.txt"
Copy-Item 'node_modules\@fontsource-variable\manrope\LICENSE' "$out\app\licenses\Manrope.txt"
[IO.File]::WriteAllText("$out\app\ui\refine.css", [IO.File]::ReadAllText("$PWD\src\refine.css") + [Environment]::NewLine + [IO.File]::ReadAllText("$PWD\src\codeLab.css"), [Text.UTF8Encoding]::new($false))
Copy-Item 'node_modules\pdfjs-dist\LICENSE' "$out\app\licenses\pdfjs.txt"
Copy-Item 'node_modules\qrcode-generator\qrcode.js' "$out\app\licenses\qr-source.txt"
Copy-Item 'native\Memora.ico' "$out\app\Memora-Lake.ico"
Copy-Item 'native\Memora.ico' "$out\app\Memora-Wave.ico"
Copy-Item "$wv\runtimes\win-x64\native\WebView2Loader.dll" $out
Copy-Item "$lib\Microsoft.Web.WebView2.Core.dll","$lib\Microsoft.Web.WebView2.WinForms.dll" "$out\app"
$ocrRefs=@('Windows.Foundation','Windows.Storage','Windows.Graphics','Windows.Media','Windows.Globalization') | ForEach-Object {"/reference:$env:WINDIR\System32\WinMetadata\$_.winmd"}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @ocrRefs /reference:System.Runtime.dll /reference:System.Runtime.InteropServices.WindowsRuntime.dll /nologo /target:winexe /resource:mobile\res\raw\memora_timer.wav,Memora.Timer.wav /platform:x64 /optimize+ /codepage:65001 /win32manifest:native\app.manifest /win32icon:native\Memora.ico "/out:$out\Memora.exe" /reference:System.Web.Extensions.dll "/reference:$lib\Microsoft.Web.WebView2.Core.dll" "/reference:$lib\Microsoft.Web.WebView2.WinForms.dll" native\*.cs
if($LASTEXITCODE){throw 'Native build failed'}
