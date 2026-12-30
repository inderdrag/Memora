# Memora 0.7.3

Готовые приложения находятся в [Releases](https://github.com/inderdrag/Memora/releases/tag/v0.7.3). Инструкция по чтению, тетрадям, урокам и синхронизации есть в [README](README.md).

## Установка

На Windows x64 запустите EXE из релиза и выберите родительскую папку. Внутри появится Memora с приложением и его зависимостями. Открывайте Memora.exe из этой папки. Установщик сверяет файлы существующей версии и отказывается перезаписывать другую сборку. Для нового компьютера нужны .NET Framework 4.8 и Microsoft Edge WebView2 Runtime. Данные пользователя хранятся отдельно в %LOCALAPPDATA%\Memora. Для некоторых функций, в том числе локальной обработки уроков и синхронизации, нужны отдельные компоненты Python и модели, перечисленные в README.

Для Android установите APK из того же релиза. Запомните, что новая подпись не позволяет обновить приложение поверх уже установленного. Храните исходный ключ подписи вне Git.

## Сборка из чистой копии

Понадобятся Windows x64, PowerShell 7, .NET Framework 4.8, Edge, Node.js 24 и npm. Для тестов интерфейса нужен Chrome. Сценарий сборки использует NuGet-пакет Microsoft.Web.WebView2 версии 1.0.2903.40 из пользовательского кэша. При наличии .NET SDK восстановить пакет можно во временном проекте.

```powershell
$helper = Join-Path $env:TEMP ("MemoraDeps-" + [guid]::NewGuid())
dotnet new classlib -o $helper
dotnet add $helper package Microsoft.Web.WebView2 --version 1.0.2903.40
npm ci
.\build.ps1 -Staging
.\packaging\release.ps1
```

Сценарий создаёт папку build с Memora.exe, папкой app, файлами загрузчика и установщиком Windows. Разворачивайте сборку отдельно от действующей установки. Проверка без запуска интерфейса поддерживает аргументы установщика `--verify "путь к папке Memora"` и `--extract "путь к новой папке"`. Для успешной проверки код возврата равен нулю.

Для Android установите JDK 21, Android SDK Platform 35 и Build Tools 36.0.0. Выполните `.\mobile\build.ps1 -UseStaging` после сборки Windows. В build появится Memora.apk. Ключ и защищённый Windows пароль хранятся в %LOCALAPPDATA%\MemoraSigning. Для обновлений используйте тот же профиль или безопасно перенесите ключ отдельно. При отсутствии ключа сценарий создаст новый.

## Проверки

```powershell
$env:MEMORA_UI = "$PWD\build\app\ui"
node tests/taskBoundaries.cjs
node tests/check.cjs
python tests/replica_test.py
```

Часть интеграционных тестов требует дополнительных данных. Скрипты exercises, textbook, allPages и diagnostics читают локальные примеры из базы в режиме чтения. Тесты распознавания используют тестовые материалы из tests/studio.ps1 и локальные модели. Эти файлы пользователей, кэши, ключи и результаты прогонов в Git не входят.

