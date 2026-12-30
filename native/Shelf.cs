using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
sealed class Shelf {
    const string Origin="https://shelf.memora.local/";
    readonly string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Библиотека");
    readonly string cache;
    public Shelf(string testDirectory) {
        if(testDirectory!=null)folder=Environment.GetEnvironmentVariable("MEMORA_TEST_BOOKS")??Path.Combine(testDirectory,"Books");
        cache=Path.Combine(testDirectory??Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Memora"),"ShelfSamples.txt");
    }
    readonly Dictionary<string,string> types=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase){
        {".pdf","application/pdf"},{".txt","text/plain"},{".fb2","application/octet-stream"},{".jpg","image/jpeg"},{".jpeg","image/jpeg"},{".webp","image/webp"},
        {".png","image/png"},{".avif","image/avif"}};
    volatile Dictionary<string,string> files=new Dictionary<string,string>();
    static string Clean(string name){
        return Regex.Replace(name.ToLowerInvariant().Replace('ё','е'),@"[^\p{L}\p{N}]","");
    }
    static string Key(string name){
        return Convert.ToBase64String(Encoding.UTF8.GetBytes(name.ToLowerInvariant())).TrimEnd('=').Replace('/','_').Replace('+','-');
    }
    static bool IsBook(string path){
        return Regex.IsMatch(path,@"\.(?:pdf|txt|fb2)$",RegexOptions.IgnoreCase);
    }
    readonly Dictionary<string,string> hashes=new Dictionary<string,string>();
    string Fingerprint(string file){
        var info=new FileInfo(file);
        string key=file+"|"+info.Length+"|"+info.LastWriteTimeUtc.Ticks;
        string digest;
        if(!hashes.TryGetValue(key,out digest)){
            using(var h=System.Security.Cryptography.SHA256.Create())
            using(var stream=File.OpenRead(file))
                digest=BitConverter.ToString(h.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
            hashes[key]=digest;
        }
        return digest;
    }
    public object Scan(){
        var samples=new HashSet<string>(File.Exists(cache)?File.ReadAllLines(cache):new string[0]);
        var all=Directory.Exists(folder)?Directory.GetFiles(folder).Where(f=>types.ContainsKey(Path.GetExtension(f))).ToArray():new string[0];
        var map=new Dictionary<string,string>();
        var covers=all.Where(x=>!IsBook(x)&&Regex.IsMatch(Clean(Path.GetFileNameWithoutExtension(x)),"обложка(сборника)?$"))
            .GroupBy(x=>Regex.Replace(Clean(Path.GetFileNameWithoutExtension(x)),"обложка(сборника)?$",""))
            .ToDictionary(g=>g.Key,g=>g.OrderByDescending(x=>new FileInfo(x).Length).First());
        var rows=new List<object>();
        foreach(var f in all.Where(IsBook).OrderBy(x=>x)){
            string name=Path.GetFileNameWithoutExtension(f);
            var format=Path.GetExtension(f).Substring(1).ToLowerInvariant();
            var id=Key(name+(format=="pdf"?"":"."+format));
            string hash=null;
            try {hash=Fingerprint(f);}catch(IOException){}catch(UnauthorizedAccessException){}
            map["pdf/"+id]=f;
            // Two known spelling discrepancies in the local catalogue. Keep source names unchanged.
            var title=Regex.Replace(name,@"^И\.чаров Обрыв$","И. Гончаров Обрыв");
            var key=Clean(title);
            string image;
            if(!covers.TryGetValue(key,out image)&&key=="апушкиневгенийонегин")
                covers.TryGetValue("ашкиневгенийонегин",out image);
            string cover=null;
            if(image!=null){
                string route="art/"+id+"/"+File.GetLastWriteTimeUtc(image).Ticks;
                map[route]=image;cover=Origin+route;
            }
            rows.Add(new {id=id,name=title,cover=cover,format=format,hash=hash,sample=hash!=null&&samples.Contains(hash)});
        }
        files=map;
        return rows;
    }
    public void Connect(CoreWebView2 web){
        web.AddWebResourceRequestedFilter(Origin+"*",CoreWebView2WebResourceContext.All);
        web.WebResourceRequested+=async (sender,e)=>{
            if(!e.Request.Uri.StartsWith(Origin,StringComparison.Ordinal))return;
            var defer=e.GetDeferral();
            const string headers="Access-Control-Allow-Origin: https://memora.local\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n";
            try {
                var key=e.Request.Uri.Substring(Origin.Length);
                string f;
                if(e.Request.Method!="GET"||!files.TryGetValue(key,out f))throw new FileNotFoundException();
                var content=await Task.Run(()=>File.ReadAllBytes(f));
                e.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(content,false),200,"OK",headers+"Content-Type: "+types[Path.GetExtension(f)]);
            } catch(Exception){
                e.Response=web.Environment.CreateWebResourceResponse(null,404,"Not found",headers);
            } finally { defer.Complete(); }
        };
    }
}
