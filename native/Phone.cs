using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Diagnostics;

sealed class Phone : IDisposable {
    readonly string dir,home;
    Process process;
    public Phone(string dir){
        this.dir=dir;
        home=Path.Combine(dir,"Phone");
    }
    bool Paired { get {return File.Exists(Path.Combine(home,"device"));} }
    public object Execute(string op){
        if(op=="phoneStop"){
            Dispose();
            if(Paired)File.Delete(Path.Combine(home,"device"));
            return new {active=false,paired=false};
        }
        
        if(process!=null&&process.HasExited)Dispose();
        if(process==null){
            if(!Paired&&op!="phonePair")return new {active=false,paired=false};
            var python=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Python\Python312\python.exe");
            var script=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","phone.py");
            var books=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Библиотека");
            if(Path.GetFileName(dir).EndsWith("Test"))books=Path.Combine(dir,"Books");
            var args="-I -X utf8 \""+script+"\" \""+dir+"\" \""+books+"\"";
            if(Path.GetFileName(dir).EndsWith("Test"))args+=" 46276 --loopback";
            process=Process.Start(new ProcessStartInfo(File.Exists(python)?python:"python.exe",args){
                WorkingDirectory=dir,CreateNoWindow=true,UseShellExecute=false,RedirectStandardInput=true,RedirectStandardOutput=true
            });
        }
        if(op=="phonePoll"&&!File.Exists(Path.Combine(home,"pending")))return new {active=true};
        process.StandardInput.WriteLine(op=="phonePair"?"pair":op=="phonePoll"?"sync":op=="phonePending"?"ready":"status");
        process.StandardInput.Flush();
        string line=process.StandardOutput.ReadLine();
        if(String.IsNullOrEmpty(line))throw new IOException("Синхронизация не запустилась. Проверьте Python, cryptography и порт 46275.");
        var result=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(line);
        if(result.ContainsKey("error"))throw new IOException((string)result["error"]);
        if(op=="phonePending")return result.ContainsKey("pending")&&(bool)result["pending"];
        return result;
    }
    public void Dispose(){
        if(process==null)return;
        try{
            if(!process.HasExited){process.StandardInput.WriteLine("stop");process.StandardInput.Close();process.WaitForExit(1700);}
        }catch(IOException){}catch(InvalidOperationException){}
        process.Dispose();process=null;
    }
}
