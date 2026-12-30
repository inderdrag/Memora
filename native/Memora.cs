using System;
using System.Linq;
using System.IO;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

[assembly: System.Reflection.AssemblyTitle("Memora")]
[assembly: System.Reflection.AssemblyProduct("Memora")]
[assembly: System.Reflection.AssemblyVersion("0.7.3.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.7.3.0")]

class Memora : Form {
    readonly WebView2 view=new WebView2();
    readonly PomoAlarm alarm=new PomoAlarm();
    readonly string dir;
    readonly bool test;
    readonly SemaphoreSlim serial=new SemaphoreSlim(1,1);
    Store store;
    readonly Lessons lessons;
    readonly Phone phone;
    readonly Shelf shelf;
    bool closing,ready,exiting;
    string startupWarning="";
    static JavaScriptSerializer Json(){return new JavaScriptSerializer {MaxJsonLength=Int32.MaxValue};}
    [STAThread] static void Main(string[] args) {
        bool test=args.Contains("--self-test") && File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"tests","native.js")), first;
        using(var mutex=new Mutex(true,"Local\\Memora.Lake"+(test?".test":""),out first)){
            if(!first){MessageBox.Show("Memora уже открыта.","Memora");return;}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Memora(test,test&&args.Contains("--organize-test")));
        }
    }
    Memora(bool debug,bool organizeTest){
        test=debug;
        bool phoneTest=test&&Environment.GetCommandLineArgs().Contains("--phone-test")&&File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"tests","phone.js"));
        dir=Directory.CreateDirectory(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),phoneTest?"Memora-PhoneTest":organizeTest?"Memora-OrganizeTest":test?"Memora-SelfTest":"Memora")).FullName;
        shelf=new Shelf(test?dir:null);
        lessons=new Lessons(dir);phone=new Phone(dir);
        Text=test?"Memora · Проверка":"Memora";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.White;
        StartPosition=FormStartPosition.CenterScreen;
        var area=Screen.PrimaryScreen.WorkingArea;
        float scale;using(var g=CreateGraphics())scale=g.DpiX/96f;
        MinimumSize=new Size((int)(620*scale),(int)(480*scale));
        ClientSize=new Size(Math.Min((int)(1180*scale),area.Width-50),Math.Min((int)(810*scale),area.Height-80));
        if(!test && area.Height<850*scale) WindowState=FormWindowState.Maximized;
        view.Dock=DockStyle.Fill;Controls.Add(view);
        Shown+=async delegate {
            try {
                await Task.Run(()=>{store=new Store(dir);try{store.Snapshot(true);}catch(Exception e){startupWarning=e.Message;}});
                var opts=new CoreWebView2EnvironmentOptions();
                // Avoid driver-dependent Canvas overlays on hybrid Intel/NVIDIA systems.
                opts.AdditionalBrowserArguments="--disable-accelerated-2d-canvas";
                if(test) { ShowInTaskbar=false; Opacity=0; }
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(dir,"WebView"),opts);
                await view.EnsureCoreWebView2Async(env);
                var web=view.CoreWebView2;
                web.Settings.AreDevToolsEnabled=test;
                web.Settings.IsStatusBarEnabled=false;
                web.Settings.IsZoomControlEnabled=false;
                web.Settings.IsPinchZoomEnabled=false;
                web.Settings.AreDefaultContextMenusEnabled=false;
                web.Settings.IsGeneralAutofillEnabled=false;
                web.Settings.IsPasswordAutosaveEnabled=false;
                web.Settings.IsSwipeNavigationEnabled=false;
                web.SetVirtualHostNameToFolderMapping("memora.local",Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"app","ui"),CoreWebView2HostResourceAccessKind.Deny);
                web.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!="https://memora.local/index.html";};
                web.NewWindowRequested+=(s,e)=>{e.Handled=true;};
                shelf.Connect(web);lessons.Connect(web);
                web.WebMessageReceived+=Receive;
                if(test)web.NavigationCompleted+=async delegate{
                    try{
                        var js=File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"tests",phoneTest?"phone.js":organizeTest?"organize.js":"native.js"));
                        await web.ExecuteScriptAsync(js);
                        for(int i=0;i<2100;i++){
                            await Task.Delay(120);
                            string status=await web.ExecuteScriptAsync("window.testStatus||''");
                            if(status.Length<=2)continue;
                            using(var stream=File.Create(Path.Combine(dir,"check.png")))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                            File.WriteAllText(Path.Combine(dir,"result.txt"),status);
                            exiting=true;Close();return;
                        }
                        throw new Exception(await web.ExecuteScriptAsync("document.body.innerText.slice(0,500)"));
                    } catch(Exception err){File.WriteAllText(Path.Combine(dir,"result.txt"),err.ToString());exiting=true;Close();}
                };
                web.Navigate("https://memora.local/index.html");
            } catch(Exception e) {if(test)File.WriteAllText(Path.Combine(dir,"result.txt"),e.ToString());else MessageBox.Show(e.Message,"Не удалось запустить Memora"); Close();}
        };
        FormClosing+=(s,e)=>{
            if(!ready||exiting)return;
            e.Cancel=true;
            if(!closing){closing=true;view.CoreWebView2.PostWebMessageAsJson("{\"event\":\"close\"}");}
        };
        FormClosed+=delegate{alarm.Dispose();phone.Dispose();if(store!=null)store.Dispose();};
    }
    object Execute(Dictionary<string,object> m){
        switch((string)m["op"]){
            case "purge":{
                var json=Json();
                string[] ids=json.Deserialize<string[]>((string)m["notes"]);
                store.Purge((string)m["meta"],json.Deserialize<string[]>((string)m["pages"]),json.Deserialize<string[]>((string)m["works"]),ids,
                    m.ContainsKey("volumes")?json.Deserialize<string[]>((string)m["volumes"]):new string[0]);
                var recordings=m.ContainsKey("recordings")?json.Deserialize<string[]>((string)m["recordings"]):new string[0];
                return ids.Where(x=>!lessons.Remove(x)).Concat(recordings.Where(x=>!lessons.Remove(x,true))).ToArray();
            }
            case "phonePending":case "phoneStatus":case "phonePair":case "phoneStop":return phone.Execute((string)m["op"]);
            case "phonePoll":{
                var result=phone.Execute("phonePoll");
                var reply=result as Dictionary<string,object>;
                if(reply!=null){
                    int pending=0;
                    foreach(string field in new[]{"deletedLessons","deletedAudio"}){
                        if(!reply.ContainsKey(field))continue;
                        foreach(object raw in (System.Collections.IEnumerable)reply[field]){
                            Guid id;
                            if(Guid.TryParseExact(raw as string,"D",out id)&&!lessons.Remove(id.ToString("D"),field=="deletedAudio"))pending++;
                        }
                    }
                    reply["blocked"]=pending;
                }
                return result;
            }
            case "library":return shelf.Scan();
            case "read":return store.Read((string)m["key"]);
            case "save":store.Write((Dictionary<string,object>)m["changes"]);return true;
            case "backup":return store.Snapshot(false);
            case "copies":return store.Copies();
            case "restore":store.Restore((string)m["name"]);return true;
            case "daily":return store.Snapshot(true);
            default:return lessons.Execute(m);
        }
    }
    // OCR may take a while. Leave the storage queue free for autosave and recording.
    async void ReplyCards(int id,string config){
        string reply;
        try{
            var result=await Task.Run(()=>lessons.PhotoCards(config));
            reply=Json().Serialize(new {id=id,result=result});
        }catch(Exception ex){reply=Json().Serialize(new {id=id,error=ex.Message});}
        if(!exiting&&!IsDisposed&&view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(reply);
    }
    // Only the active editor category and input age matter. No titles, keys or content.
    [StructLayout(LayoutKind.Sequential)] struct LastInput { public uint size, time; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput input);
    static int EditorPulse(){
        try{
            var input=new LastInput{size=(uint)Marshal.SizeOf(typeof(LastInput))};
            if(!GetLastInputInfo(ref input))return -1;
            uint elapsed=unchecked((uint)Environment.TickCount-input.time);
            if(elapsed>60000)return -1;
            uint pid;
            var foreground=GetForegroundWindow();
            if(foreground==IntPtr.Zero||GetWindowThreadProcessId(foreground,out pid)==0)return -1;
            using(var p=Process.GetProcessById((int)pid)){
                switch(p.ProcessName.ToLowerInvariant()){
                    case "code":case "code - insiders":case "vscodium":case "codium":case "cursor":case "windsurf":
                    case "pycharm":case "pycharm64":case "pycharm-community":case "thonny":case "idle":case "idle3":
                    case "devenv":case "sublime_text":case "notepad++":case "webstorm64":case "idea64":case "clion64":
                    case "rider64":case "zed":case "spyder":case "codeblocks":case "eclipse":case "goland64":
                        return GetForegroundWindow()==foreground?(int)elapsed:-1;
                }
            }
        }catch(ArgumentException){}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
        return -1;
    }
    async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
        if(e.Source!="https://memora.local/index.html")return;
        string data=e.TryGetWebMessageAsString();
        if(data=="ready"){ready=true;view.CoreWebView2.PostWebMessageAsJson(Json().Serialize(new {warning=startupWarning}));return;}
        if(data=="exit"){await serial.WaitAsync();exiting=true;Close();return;}
        if(data=="stay"){closing=false;return;}
        await serial.WaitAsync();
        int id=0;
        try {
            var m=await Task.Run(()=>Json().Deserialize<Dictionary<string,object>>(data));
            id=(int)m["id"];
            string op=(string)m["op"];
            object result=null;
            if(op=="photoCards"){ReplyCards(id,(string)m["config"]);return;}
            if(op=="pomoAlarm"){alarm.Set(Convert.ToInt64(m["end"]));result=true;}
            else if(op=="pomoDue"){alarm.Expire(Convert.ToInt64(m["end"]));result=true;}
            else if(op=="pomoPreview"){alarm.Play();result=true;}
            else if(op=="editorPulse")result=WindowState==FormWindowState.Minimized?-1:await Task.Run(()=>EditorPulse());
            else if(op=="folder"){Process.Start("explorer.exe","\""+store.backups+"\"");result=true;}
            else if(op=="pickFolder")result=test?lessons.Begin(dir):lessons.Choose(this);
            else if(op=="showFolder"){if(!test)lessons.Show();result=true;}
            else if(op=="export"){
                using(var dialog=new SaveFileDialog {Filter="Изображение PNG|*.png",FileName="Memora "+DateTime.Now.ToString("yyyy-MM-dd HH-mm-ss")+".png",DefaultExt="png"}){
                    if(dialog.ShowDialog(this)==DialogResult.OK){
                        await Task.Run(()=>File.WriteAllBytes(dialog.FileName,Convert.FromBase64String((string)m["png"])));
                        result=true;
                    }
                }
            } else if(op=="clipboard"){
                var files=Clipboard.GetFileDropList().Cast<string>().Where(f=>new[]{".jpg",".jpeg",".png",".webp",".bmp",".gif",".avif"}.Contains(Path.GetExtension(f).ToLowerInvariant())).Take(8).ToArray();
                result=await Task.Run(()=>files.Select(f=>{if(new FileInfo(f).Length>32000000)throw new IOException("Файл больше 32 МБ");return Convert.ToBase64String(File.ReadAllBytes(f));}).ToArray());
            }
            else result=await Task.Run(()=>Execute(m));
            var reply=await Task.Run(()=>Json().Serialize(new {id=id,result=result}));
            view.CoreWebView2.PostWebMessageAsJson(reply);
        } catch(Exception ex){
            if(!IsDisposed)view.CoreWebView2.PostWebMessageAsJson(Json().Serialize(new {id=id,error=ex.Message}));
        } finally{serial.Release();}
    }
}
