param([string]$Runtime, [string]$Destination)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if(!$Runtime){$Runtime=Join-Path $root 'build'}
if(!$Destination){$Destination=Join-Path $root 'build'}
$Runtime=(Resolve-Path -LiteralPath $Runtime).Path
$Destination=(New-Item -ItemType Directory -Force -Path $Destination).FullName
$zipfile=Join-Path $Destination 'Memora-payload.zip'
$version=(Get-Content -LiteralPath "$root\package.json" -Raw|ConvertFrom-Json).version
$setup=Join-Path $Destination "Memora-$version-Windows-x64.exe"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[IO.Compression.ZipFile]::Open($zipfile,'Create')
try{
    $files=@('Memora.exe','Memora.exe.config','WebView2Loader.dll')
    $files+=Get-ChildItem -LiteralPath "$Runtime\app" -File -Recurse|Where-Object {$_.FullName -notmatch '[\\/]__pycache__[\\/]' }|ForEach-Object {$_.FullName.Substring($Runtime.Length+1)}
    foreach($name in $files){
        if($name -match '\.(db|log|pyc|p12|pdf|key|dpapi)$'){throw "Unexpected file: $name"}
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $Runtime $name),$name.Replace('\','/'))|Out-Null
    }
}finally{$archive.Dispose()}
try{
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 /platform:x64 /optimize+ /reference:System.IO.Compression.dll "/win32icon:$root\native\Memora.ico" "/resource:$zipfile,Memora.zip" "/out:$setup" "$PSScriptRoot\Setup.cs"
    if($LASTEXITCODE){throw 'Installer compilation failed'}
}finally{Remove-Item -LiteralPath $zipfile}
Get-FileHash -LiteralPath $setup

