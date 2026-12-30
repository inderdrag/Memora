using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

sealed class Lessons {
    readonly string root;
    string folder;
    public Lessons(string dir){
        root=Directory.CreateDirectory(Path.Combine(dir,"Lessons")).FullName;
    }
    public void Connect(CoreWebView2 web) {
        web.SetVirtualHostNameToFolderMapping("lessons.memora.local",root,CoreWebView2HostResourceAccessKind.DenyCors);
    }
    public bool Remove(string key,bool recordingOnly=false){
        string path=Path.Combine(root,Guid.ParseExact(key,"D").ToString("D"));
        if(!Directory.Exists(path))return true;
        try{
            if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)return false;
            if(Running(FileText(Path.Combine(path,"status.json"))))return false;
            foreach(string f in Directory.GetFiles(path)){
                if(recordingOnly&&!Path.GetFileName(f).StartsWith("source.",StringComparison.Ordinal))continue;
                // Never delete files the user added to the folder themselves.
                if(Regex.IsMatch(Path.GetFileName(f),@"^(phone\.txt|source\.(webm|mp3|wav|mp4|m4a|ogg|mkv|mov|opus|flac)|(photo|page|frame)\d+\.jpg(\.txt)?|(input|status|partial|result|pictures|transcript)\.(json|tmp))\z"))
                    File.Delete(f);
            }
            if(!Directory.EnumerateFileSystemEntries(path).Any())Directory.Delete(path,false);
            return true;
        }catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }
    public bool Choose(IWin32Window owner) {
        using(var picker=new FolderBrowserDialog {Description="Куда сохранить решения? Memora создаст новую папку.",ShowNewFolderButton=true}){
            if(picker.ShowDialog(owner)!=DialogResult.OK)return false;
            return Begin(picker.SelectedPath);
        }
    }
    public bool Begin(string target) {
        folder=Directory.CreateDirectory(Path.Combine(target,"Решения "+DateTime.Now.ToString("yyyy-MM-dd HH-mm-ss")+" "+Guid.NewGuid().ToString("N").Substring(0,4))).FullName;
        return true;
    }
    public void Show() {
        if(folder!=null)Process.Start("explorer.exe","\""+folder+"\"");
    }
    static string FileText(string path) {
        if(!File.Exists(path))return null;
        return File.ReadAllText(path,Encoding.UTF8);
    }
    static bool Running(string status) {
        if(status==null)return false;
        var d=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(status);
        if((string)d["state"]!="busy")return false;
        try{using(var p=Process.GetProcessById((int)d["pid"]))return !p.HasExited;}
        catch(ArgumentException){return false;}
    }
    static ProcessStartInfo Worker(string args, string dir){
        var python=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Python\Python312\python.exe");
        var script=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","lesson.py");
        return new ProcessStartInfo(File.Exists(python)?python:"python.exe","-I -X utf8 \""+script+"\" "+args){
            WorkingDirectory=dir,CreateNoWindow=true,UseShellExecute=false
        };
    }
    // Keep the picture and the OCR draft in memory, outside the user's library.
    public string PhotoCards(string config){
        var json=new JavaScriptSerializer{MaxJsonLength=Int32.MaxValue};
        var cfg=json.Deserialize<Dictionary<string,object>>(config);
        string image=(string)cfg["image"];
        if(!String.IsNullOrEmpty(image)){
            try{
                cfg["printed"]=Printed.Read(Convert.FromBase64String(image));
                config=json.Serialize(cfg);
            }catch(Exception){ /* Optional Windows language pack or decoder unavailable. */ }
        }
        var info=Worker("--cards \""+root+"\"",root);
        info.RedirectStandardInput=true;
        info.RedirectStandardOutput=true;
        using(var p=Process.Start(info)){
            using(var input=p.StandardInput.BaseStream){
                var bytes=Encoding.UTF8.GetBytes(config);
                input.Write(bytes,0,bytes.Length);
            }
            string result=p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            if(p.ExitCode!=0||String.IsNullOrWhiteSpace(result))throw new Exception("Не удалось разобрать снимок. Проверьте Python и Ollama.");
            return result;
        }
    }
    public object Execute(Dictionary<string,object> m) {
        var op=(string)m["op"];
        if(op=="piece"){
            if(folder==null)throw new Exception("Выберите папку для выгрузки");
            string name=(string)m["name"];
            if(name.Length>125)name=name.Substring(0,125);
            foreach(char c in Path.GetInvalidFileNameChars())name=name.Replace(c,'-');
            using(var stream=new FileStream(Path.Combine(folder,name+".png"),FileMode.CreateNew,FileAccess.Write)){
                byte[] data=Convert.FromBase64String((string)m["png"]);
                stream.Write(data,0,data.Length);
            }
            return true;
        }
        Guid id=Guid.ParseExact((string)m["lesson"],"D");
        var dir=Directory.CreateDirectory(Path.Combine(root,id.ToString("D"))).FullName;
        var path=Path.Combine(dir,"status.json");
        switch(op){
            case "lessonChunk":{
                string file=(string)m["file"];
                if(!Regex.IsMatch(file,@"^(source\.(webm|mp3|wav|mp4|m4a|ogg|mkv|mov|opus|flac)|photo[0-9]{3}\.jpg)\z"))throw new IOException("Неверный тип записи");
                byte[] data=Convert.FromBase64String((string)m["chunk"]);
                using(var dest=new FileStream(Path.Combine(dir,file),FileMode.OpenOrCreate,FileAccess.Write,FileShare.Read)){
                    if(dest.Length!=Convert.ToInt64(m["offset"]))throw new IOException("Запись прервана. Проверьте сохранённый файл.");
                    dest.Seek(0,SeekOrigin.End);dest.Write(data,0,data.Length);
                }
                return true;
            }
            case "lessonStart":{
                if(Running(FileText(path)))return true;
                File.WriteAllText(Path.Combine(dir,"input.json"),(string)m["config"],new UTF8Encoding(false));
                using(var p=Process.Start(Worker("\""+dir+"\"",dir))){
                    try{p.PriorityClass=ProcessPriorityClass.BelowNormal;}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
                    File.WriteAllText(path,"{\"state\":\"busy\",\"message\":\"Подготовка\",\"pid\":"+p.Id+"}");
                }
                return true;
            }
            case "lessonStatus":{
                var status=FileText(path);
                if(status==null || (status.Contains("\"busy\"") && !Running(status)))
                    return "{\"state\":\"error\",\"message\":\"Обработка прервалась. Проверьте Python и повторите разбор.\"}";
                return status;
            }
            case "lessonResult":return FileText(Path.Combine(dir,"result.json"));
            case "lessonSpeech":return FileText(Path.Combine(dir,"transcript.json"));
            case "lessonFolder":Process.Start("explorer.exe","\""+dir+"\"");return true;
            default:throw new Exception("Неизвестная операция урока");
        }
    }
}
