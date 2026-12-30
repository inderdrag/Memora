# End-to-end smoke test using generated fixtures. No device capture or actual user data.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$env:PYTHONUTF8=1
New-Item -ItemType Directory -Path .impeccable\voice,.impeccable\test -Force|Out-Null
@'
import pymupdf
from PIL import Image, ImageDraw, ImageFont
doc=pymupdf.open()
for pg in range(2):
    page=doc.new_page()
    for j in range(3):
        page.insert_text((45,80+j*255),f'{pg*3+j+1}.   Find x if 2x + 3 = {j*2+7}.',fontsize=18)
doc.save('.impeccable/tasks.pdf')
im=Image.new('RGB',(640,250),'white')
ImageDraw.Draw(im).text((25,35),'№ 7. Функция\ny = x² - 3', font=ImageFont.truetype('arial.ttf',50),fill='black')
im.save('.impeccable/math.png')
'@|python -
if($LASTEXITCODE){throw 'Fixture setup failed'}
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.SelectVoice('Microsoft Irina Desktop')
$voice.SetOutputToWaveFile("$PWD\.impeccable\voice.wav")
$voice.Speak("Сегодня разберём седьмое задание. Перед нами парабола. Её ветви направлены вверх, а вершина находится в точке с координатами ноль и минус три.")
$voice.Dispose()
ffmpeg -loglevel error -y -loop 1 -framerate 2 -i .impeccable\math.png -i .impeccable\voice.wav -c:v libvpx -c:a libopus -shortest .impeccable\voice\source.webm
if($LASTEXITCODE){throw 'Audio fixture setup failed'}
.\build.ps1 -Staging; if(!$?){throw 'build failed'}
$script=Get-Content tests/lessons.js -Encoding UTF8 -Raw
$script=$script.Replace("PDF_DATA",[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\.impeccable\tasks.pdf"))).Replace("VOICE_DATA",[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\.impeccable\voice\source.webm")))
Set-Content build/tests/native.js $script -Encoding utf8
$p=Start-Process -FilePath "$PWD\build\Memora.exe" -WindowStyle Hidden -ArgumentList '--self-test' -PassThru
if(!$p.WaitForExit(270000)){throw 'Memora timed out'}
$result=Get-Content "$env:LOCALAPPDATA\Memora-SelfTest\result.txt" -Raw
Write-Output $result
if($result -notmatch 'OK worksheet'){throw 'Native studio test failed'}
if($result -match 'purge ([a-f0-9-]{36})'){
  $sample=Join-Path "$env:LOCALAPPDATA\Memora-SelfTest\Lessons" $Matches[1]
  if((Test-Path -LiteralPath "$sample\source.webm") -or !(Test-Path -LiteralPath "$sample\transcript.json")){throw 'Wrong files after purge'}
  'Verified removal of test recording, transcript preserved'
}
Copy-Item -LiteralPath 'tests\native.js' -Destination 'build\tests\native.js' -Force
$env:MEMORA_UI="$PWD\build\app\ui"
node tests/capture.cjs
if($LASTEXITCODE){throw 'Capture test failed'}

