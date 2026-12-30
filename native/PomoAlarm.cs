using System;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;

// Independent of the WebView, the form's message loop and the current document.
sealed class PomoAlarm : IDisposable {
    readonly object gate=new object();
    readonly Timer timer;
    readonly Action ring;
    long due,last;
    bool closed;
    public PomoAlarm(Action sound=null){
        ring=sound??PlayNotification;
        timer=new Timer(delegate{Check();},null,Timeout.Infinite,Timeout.Infinite);
    }
    public void Set(long end){
        lock(gate){
            if(closed)return;
            due=end;
            timer.Change(Timeout.Infinite,Timeout.Infinite);
            Check();
        }
    }
    // A resumed UI may report the same deadline after the native timer already rang.
    public void Expire(long end){
        lock(gate){
            if(closed||end<=0||last==end||(due>0&&due!=end))return;
            due=end;
            Check();
        }
    }
    void Check(){
        lock(gate){
            if(closed||due<=0)return;
            long remaining=due-DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if(remaining>0){
                timer.Change((int)Math.Min(remaining,15000L),Timeout.Infinite);
                return;
            }
            long end=due;due=0;
            if(remaining< -60000||end==last)return;
            last=end;
            Play();
        }
    }
    public void Play(){ring();}
    [DllImport("winmm.dll",EntryPoint="PlaySoundW",SetLastError=true)]
    static extern bool PlaySound(byte[] data,IntPtr module,uint flags);
    internal static byte[] Chime(){
        using(var audio=typeof(PomoAlarm).Assembly.GetManifestResourceStream("Memora.Timer.wav"))
        using(var buffer=new MemoryStream()){
            if(audio==null)throw new FileNotFoundException("Missing Memora timer sound");
            audio.CopyTo(buffer);
            return buffer.ToArray();
        }
    }
    static void PlayNotification(){
        var data=Chime();
        // Keep the memory pinned through playback. No Windows notification fallback.
        ThreadPool.QueueUserWorkItem(delegate{
            try{
                if(!PlaySound(data,IntPtr.Zero,0x0004|0x0002)){
                    Thread.Sleep(180);
                    PlaySound(data,IntPtr.Zero,0x0004|0x0002);
                }
            }catch(Exception e){System.Diagnostics.Trace.WriteLine(e.Message);}
        });
    }
    public void Dispose(){lock(gate){closed=true;due=0;timer.Dispose();}}
}
