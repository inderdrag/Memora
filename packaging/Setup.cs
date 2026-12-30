using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Windows.Forms;
[assembly: AssemblyTitle("Установка Memora для Windows")]
[assembly: AssemblyVersion("0.7.3.0")]

static class Setup {
    static string Hash(Stream stream) {
        using (var sha=SHA256.Create()) return Convert.ToBase64String(sha.ComputeHash(stream));
    }
    static string Destination(string folder, ZipArchiveEntry entry) {
        var path=Path.GetFullPath(Path.Combine(folder,entry.FullName));
        if(!path.StartsWith(folder+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Недопустимый путь к файлу.");
        for (string check=path;check.Length>=folder.Length;check=Path.GetDirectoryName(check))
            if((File.Exists(check)||Directory.Exists(check))&&(File.GetAttributes(check)&FileAttributes.ReparsePoint)!=0&&
               (File.GetAttributes(check)&FileAttributes.Offline)!=0)
                throw new IOException("Сначала скачайте файлы папки на этот компьютер.");
        return path;
    }
    static bool Matches(ZipArchive zip,string dir) {
        foreach(var f in zip.Entries) {
            var path=Destination(dir,f);
            if(!File.Exists(path)||new FileInfo(path).Length!=f.Length)return false;
            using(var a=f.Open())using(var b=File.OpenRead(path))if(Hash(a)!=Hash(b))return false;
        }
        return true;
    }
    static void Unpack(ZipArchive zip,string dir) {
        if(Directory.Exists(dir)) {
            if(Matches(zip,dir))return;
            throw new IOException("В папке Memora есть файлы другой версии. Для установки выберите другую папку. Ваши данные сохранены.");
        }
        var tmp=Directory.CreateDirectory(dir+".install-"+Guid.NewGuid().ToString("N")).FullName;
        try {
            foreach(var entry in zip.Entries) {
                var path=Destination(tmp,entry);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using(var data=entry.Open())using(var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write))data.CopyTo(file);
            }
            if(!Matches(zip,tmp))throw new IOException("Не удалось проверить файлы.");
            Directory.Move(tmp,dir);
        } finally { if(Directory.Exists(tmp))Directory.Delete(tmp,true); }
    }
    [STAThread] static int Main(string[] args) {
        Application.EnableVisualStyles();
        bool check=args.Length==2&&args[0]=="--verify";
        bool extract=args.Length==2&&args[0]=="--extract";
        try {
            using(var resource=Assembly.GetExecutingAssembly().GetManifestResourceStream("Memora.zip"))
            using(var zip=new ZipArchive(resource,ZipArchiveMode.Read)) {
                if(check)return Matches(zip,Path.GetFullPath(args[1]))?0:2;
                if(extract){Unpack(zip,Path.GetFullPath(args[1]));return 0;}
                using(var dlg=new FolderBrowserDialog()){
                    dlg.Description="Выберите место для папки Memora. Данные и настройки хранятся отдельно в профиле Windows.";
                    dlg.SelectedPath=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                    if(dlg.ShowDialog()!=DialogResult.OK)return 0;
                    var target=Path.Combine(dlg.SelectedPath,"Memora");
                    Unpack(zip,target);
                    if(MessageBox.Show("Memora готова к работе.\n"+target+"\n\nОткрыть приложение?","Memora",MessageBoxButtons.YesNo,MessageBoxIcon.Information)==DialogResult.Yes)
                        Process.Start(Path.Combine(target,"Memora.exe"));
                }
            }
            return 0;
        }catch(Exception e){
            if(!check&&!extract)MessageBox.Show(e.Message,"Установка Memora",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
