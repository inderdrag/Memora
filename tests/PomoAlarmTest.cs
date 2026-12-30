using System;
using System.Windows.Forms;
using System.Threading;
using System.IO;
using System.Media;
class PomoAlarmTest {
    static long Now(){return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();}
    static void WaitFor(int ms){
        long end=Now()+ms;
        while(Now()<end){Application.DoEvents();Thread.Sleep(6);}
    }
    [STAThread] static void Main(){
        int n=0;
        using(var form=new Form{WindowState=FormWindowState.Minimized,ShowInTaskbar=false,Opacity=0})
        using(var alarm=new PomoAlarm(()=>n++)){
            form.Show();WaitFor(100);
            if(form.WindowState!=FormWindowState.Minimized)throw new Exception("Test window state");
            alarm.Set(Now()+200);WaitFor(70);alarm.Set(0);WaitFor(300);
            if(n!=0)throw new Exception("Cancelled");
            alarm.Set(Now()+200);long deadline=Now()+550;alarm.Set(deadline);WaitFor(350);
            if(n!=0)throw new Exception("Old deadline");
            Thread.Sleep(450);alarm.Expire(deadline);
            if(n!=1)throw new Exception("First expiry");
            alarm.Set(Now()+140);WaitFor(400);
            if(n!=2)throw new Exception("Second expiry");
            alarm.Set(Now()-90000);WaitFor(100);
            if(n!=2)throw new Exception("Late sound");
            alarm.Play();
            if(n!=3)throw new Exception("Preview");
            form.Close();
        }
        using(var player=new SoundPlayer(new MemoryStream(PomoAlarm.Chime()))){player.Load();if(!player.IsLoadCompleted)throw new Exception("Sound");}
        Console.WriteLine("OK minimized, one callback per expiry, cancellation, re-arm, stale alert, preview, WAV loaded");
    }
}
