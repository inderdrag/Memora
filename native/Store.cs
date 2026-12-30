using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Collections.Generic;

// All access, including snapshots, runs on a single worker, never on the UI thread.
sealed class Store : IDisposable {
    const string Sql = "winsqlite3.dll";
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_open16([MarshalAs(UnmanagedType.LPWStr)]string path,out IntPtr db);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_close(IntPtr db);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern IntPtr sqlite3_errmsg16(IntPtr db);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_prepare16_v2(IntPtr db,[MarshalAs(UnmanagedType.LPWStr)]string sql,int len,out IntPtr stmt,IntPtr tail);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_bind_text16(IntPtr stmt,int i,[MarshalAs(UnmanagedType.LPWStr)]string s,int len,IntPtr destructor);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_step(IntPtr stmt);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern int sqlite3_finalize(IntPtr stmt);
    [DllImport(Sql,CallingConvention=CallingConvention.Cdecl)] static extern IntPtr sqlite3_column_text16(IntPtr stmt,int col);
    IntPtr db;
    readonly string file;
    public readonly string backups;
    public Store(string dir) {
        file=Path.Combine(dir,"Memora.db");
        backups=Directory.CreateDirectory(Path.Combine(dir,"Backups")).FullName;
        Open();
    }
    void Check(int rc) {
        if(rc!=0) throw new IOException(db==IntPtr.Zero ? "Не удалось открыть хранилище" : Marshal.PtrToStringUni(sqlite3_errmsg16(db)));
    }
    void Open(){
        Check(sqlite3_open16(file,out db));
        Run("PRAGMA synchronous=FULL");
        Run("PRAGMA trusted_schema=OFF");
        Run("CREATE TABLE IF NOT EXISTS records(k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    }
    Dictionary<string,string> Run(string sql,params string[] args) {
        IntPtr stmt;
        Check(sqlite3_prepare16_v2(db,sql,-1,out stmt,IntPtr.Zero));
        try {
            for(int i=0;i<args.Length;i++) Check(sqlite3_bind_text16(stmt,i+1,args[i],-1,new IntPtr(-1)));
            var result=new Dictionary<string,string>();
            int rc;
            while((rc=sqlite3_step(stmt))==100){
                string key=Marshal.PtrToStringUni(sqlite3_column_text16(stmt,0));
                result[key]=Marshal.PtrToStringUni(sqlite3_column_text16(stmt,1));
            }
            if(rc!=101) Check(rc);
            return result;
        } finally {sqlite3_finalize(stmt);}
    }
    public Dictionary<string,string> Read(string prefix){
        return Run("SELECT k,v FROM records WHERE k>=? AND k<?",prefix,prefix+"\uffff");
    }
    public void Write(Dictionary<string,object> changes){
        Run("BEGIN IMMEDIATE");
        try {
            foreach(var item in changes) {
                if(item.Value==null) Run("DELETE FROM records WHERE k=?",item.Key);
                else Run("INSERT OR REPLACE INTO records(k,v) VALUES(?,?)",item.Key,(string)item.Value);
            }
            Run("COMMIT");
        } catch { Run("ROLLBACK"); throw; }
    }
    // Commit the catalogue and its associated objects as one SQLite transaction.
    public void Purge(string meta,string[] pages,string[] works,string[] notes,string[] volumes){
        Run("PRAGMA secure_delete=ON");
        Run("BEGIN IMMEDIATE");
        try {
            foreach(var id in volumes){
                if(!System.Text.RegularExpressions.Regex.IsMatch(id,@"\Aown-[a-f0-9]{64}\z"))throw new ArgumentException("Invalid volume");
                Run("DELETE FROM records WHERE k=? OR k=?","volume:i:"+id,"volume:a:"+id);
                DropPrefix("volume:b:"+id+":");
                DropPrefix("volume:pg:"+id+":");
                DropPrefix("volume:t:"+id.Substring(4)+":");
            }
            foreach(var page in pages)DropPrefix("page:"+Guid.ParseExact(page,"D")+":");
            foreach(var doc in works)DropPrefix("work:"+Guid.ParseExact(doc,"D")+":");
            foreach(var lesson in notes)Run("DELETE FROM records WHERE k=?","notes:"+Guid.ParseExact(lesson,"D"));
            if(pages.Length>0){
                // Duplicated objects share one bitmap. Keep photos still used in any other sheet, even in the bin.
                var used=new HashSet<string>();
                var json=new System.Web.Script.Serialization.JavaScriptSerializer{MaxJsonLength=Int32.MaxValue};
                foreach(var row in Run("SELECT k,v FROM records WHERE k>='page:' AND k<'page;' AND instr(v,'\"image\"')>0")){
                    var o=json.Deserialize<Dictionary<string,object>>(row.Value);
                    if(o.ContainsKey("key"))used.Add("image:"+(string)o["key"]);
                }
                foreach(var row in Run("SELECT k,'' FROM records WHERE k>='image:' AND k<'image;'"))
                    if(!used.Contains(row.Key))Run("DELETE FROM records WHERE k=?",row.Key);
            }
            Run("INSERT OR REPLACE INTO records(k,v) VALUES('meta:app',?)",meta);
            Run("COMMIT");
        }catch{Run("ROLLBACK");throw;}
    }
    void DropPrefix(string key){
        Run("DELETE FROM records WHERE k>=? AND k<?",key,key+"\uffff");
    }
    public string[] Copies() {
        return Directory.GetFiles(backups,"*.db").OrderByDescending(x=>File.GetLastWriteTimeUtc(x)).Select(x=>Path.GetFileName(x)).ToArray();
    }
    public string Snapshot(bool automatic) {
        var name=DateTime.Now.ToString(automatic?"yyyy-MM-dd":"yyyy-MM-dd HH-mm-ss-fff")+(automatic?" auto":"")+".db";
        var path=Path.Combine(backups,name);
        if(automatic && (File.Exists(path)||Read("meta:").Count==0))return name;
        // DELETE journal mode. Close the writer before copying the single database file.
        Dispose();
        try {
            File.Copy(file,path+".tmp",true);
            File.Move(path+".tmp",path);
            File.SetLastWriteTimeUtc(path,DateTime.UtcNow);
            if(automatic) foreach(var old in Copies().Where(x=>x.EndsWith(" auto.db")).Skip(7))
                File.Delete(Path.Combine(backups,old));
        } finally {Open();}
        return name;
    }
    public void Restore(string name) {
        if(!Copies().Contains(name))throw new IOException("Копия не найдена");
        var undo=Snapshot(false);
        Dispose();
        try {
            File.Copy(Path.Combine(backups,name),file+".restore",true);
            File.Replace(file+".restore",file,null);
            Open();
            if(!Run("SELECT quick_check,1 FROM pragma_quick_check").ContainsKey("ok")||!Read("meta:").ContainsKey("meta:app"))
                throw new IOException("Не удалось проверить копию");
        } catch {
            Dispose(); File.Copy(Path.Combine(backups,undo),file,true); Open(); throw;
        }
    }
    public void Dispose(){if(db!=IntPtr.Zero){Check(sqlite3_close(db));db=IntPtr.Zero;}}
}
