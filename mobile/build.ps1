param([switch]$UseStaging)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if(!$UseStaging){& .\build.ps1 -Staging}
function Invoke-AndroidTool($exe) {
    & $exe @args
    if($LASTEXITCODE){throw "$exe failed ($LASTEXITCODE)"}
}
$sdk=Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$bt=Join-Path $sdk 'build-tools\36.0.0'
$android=Join-Path $sdk 'platforms\android-35\android.jar'
$jar="$PWD\.impeccable\android\deps\zxing.jar"
if(!(Test-Path -LiteralPath $jar)){
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $jar) | Out-Null
    Invoke-WebRequest 'https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar' -OutFile $jar
}
if((Get-FileHash -LiteralPath $jar).Hash -ne '8D8064C1636FDAEF7189DD9055C7D59950A8940A12F2293956446EC3C109FD82'){throw 'ZXing dependency mismatch'}
$out="$PWD\.impeccable\android\out"
New-Item -ItemType Directory -Force -Path "$out\classes","$out\dex","$out\assets" | Out-Null
Copy-Item -LiteralPath "build\app\ui","build\app\licenses" -Destination "$out\assets" -Recurse -Force
foreach($file in 'pdf','pdf.worker'){
    Copy-Item -LiteralPath "node_modules\pdfjs-dist\legacy\build\$file.min.mjs" -Destination "$out\assets\ui\$file.js" -Force
}
'ZXing core 3.5.3 - Copyright ZXing authors. Apache License 2.0. See pdfjs.txt for the license text.' | Set-Content -Encoding UTF8 "$out\assets\licenses\zxing.txt"
Invoke-AndroidTool "$bt\aapt2.exe" compile --dir mobile\res -o "$out\res.zip"
Invoke-AndroidTool "$bt\aapt2.exe" link -I $android --manifest mobile\AndroidManifest.xml -o "$out\resources.apk" "$out\res.zip"
$src=(Get-ChildItem mobile\src -Recurse -Filter *.java).FullName
Invoke-AndroidTool javac -encoding UTF-8 --release 8 -cp "$android;$jar" -d "$out\classes" @src
Invoke-AndroidTool jar cf "$out\classes.jar" -C "$out\classes" .
Invoke-AndroidTool "$bt\d8.bat" --lib $android --min-api 29 --output "$out\dex" "$out\classes.jar" $jar
Invoke-AndroidTool jar uf "$out\resources.apk" -C "$out\dex" classes.dex -C "$out" assets
Invoke-AndroidTool "$bt\zipalign.exe" -f 4 "$out\resources.apk" "$out\aligned.apk"
$keyDir=Join-Path $env:LOCALAPPDATA 'MemoraSigning'
New-Item -ItemType Directory -Force -Path $keyDir | Out-Null
$passfile=Join-Path $keyDir 'password.dpapi'
$ks=Join-Path $keyDir 'memora.p12'
if(!(Test-Path -LiteralPath $passfile)){
    if(Test-Path -LiteralPath $ks){throw 'Missing password for existing key'}
    $buf=New-Object byte[] 36
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
    ConvertFrom-SecureString (ConvertTo-SecureString ([Convert]::ToBase64String($buf)) -AsPlainText -Force) | Set-Content -LiteralPath $passfile
}
$secret=ConvertTo-SecureString (Get-Content -LiteralPath $passfile)
$env:MEMORA_SIGN_SECRET=([pscredential]::new('memora',$secret)).GetNetworkCredential().Password
try{
    if(!(Test-Path -LiteralPath $ks)){
        Invoke-AndroidTool keytool -genkeypair -keystore $ks -storetype PKCS12 '-storepass:env' MEMORA_SIGN_SECRET '-keypass:env' MEMORA_SIGN_SECRET -alias memora -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Memora'
    }
    Invoke-AndroidTool "$bt\apksigner.bat" sign --ks $ks --ks-pass env:MEMORA_SIGN_SECRET --ks-key-alias memora --v4-signing-enabled false --out "$PWD\build\Memora.apk" "$out\aligned.apk"
}finally{Remove-Item Env:\MEMORA_SIGN_SECRET}
Invoke-AndroidTool "$bt\apksigner.bat" verify --verbose "$PWD\build\Memora.apk"
Get-Item -LiteralPath build\Memora.apk | Select-Object Name,Length

