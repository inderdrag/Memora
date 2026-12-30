package ru.memora.lake;

import android.app.*;
import android.content.*;
import android.media.MediaRecorder;
import android.media.projection.*;
import android.hardware.display.*;
import android.os.*;
import android.util.DisplayMetrics;
import android.content.pm.ServiceInfo;

public class Capture extends Service {
    interface Callback{void started(Throwable e);}
    static volatile Callback ready;
    static volatile Capture instance;
    static volatile String error="";
    MediaRecorder rec;
    MediaProjection projection;
    VirtualDisplay display;
    boolean started;
    public IBinder onBind(Intent i){return null;}
    public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null||"end".equals(intent.getAction())){finish();return START_NOT_STICKY;}
        Callback cb=ready;ready=null;
        if(instance!=null){if(cb!=null)cb.started(new Exception("Запись уже идёт"));return START_NOT_STICKY;}
        error="";
        try{
            Intent permission=intent.getParcelableExtra("screen");
            boolean screen=permission!=null,mic=intent.getBooleanExtra("mic",true);
            getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("lesson","Уроки",NotificationManager.IMPORTANCE_LOW));
            PendingIntent show=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
            PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,Capture.class).setAction("end"),PendingIntent.FLAG_IMMUTABLE);
            Notification n=new Notification.Builder(this,"lesson").setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("Memora · Идёт запись урока").setContentText(screen?(mic?"Экран и микрофон":"Экран"):"Микрофон")
                .setContentIntent(show).setOngoing(true).setUsesChronometer(true).addAction(android.R.drawable.ic_delete,"Завершить",stop).build();
            if(Build.VERSION.SDK_INT>=30)startForeground(42,n,(screen?ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION:0)|(mic?ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE:0));
            else startForeground(42,n);
            rec=new MediaRecorder();
            if(mic)rec.setAudioSource(MediaRecorder.AudioSource.MIC);
            if(screen)rec.setVideoSource(MediaRecorder.VideoSource.SURFACE);
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            DisplayMetrics m=getResources().getDisplayMetrics();
            double scale=Math.min(1,1920.0/Math.max(m.widthPixels,m.heightPixels));
            int w=16*(int)(m.widthPixels*scale/16),h=16*(int)(m.heightPixels*scale/16);
            if(screen){
                rec.setVideoSize(w,h);rec.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
                rec.setVideoFrameRate(15);rec.setVideoEncodingBitRate(2400000);
            }
            if(mic){rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);rec.setAudioEncodingBitRate(96000);rec.setAudioSamplingRate(44100);}
            rec.setOutputFile(intent.getStringExtra("path"));rec.setMaxFileSize(4200000000L);
            rec.setOnErrorListener((r,a,b)->{error="Запись была прервана";finish();});
            rec.setOnInfoListener((r,a,b)->{if(a==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED)finish();});
            rec.prepare();
            if(screen){
                projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,permission);
                projection.registerCallback(new MediaProjection.Callback(){public void onStop(){finish();}},new Handler(getMainLooper()));
                display=projection.createVirtualDisplay("Memora",w,h,m.densityDpi,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,rec.getSurface(),null,null);
            }
            rec.start();started=true;instance=this;
            if(cb!=null)cb.started(null);
        }catch(Exception e){
            error="Не удалось начать запись. Проверьте разрешения и свободное место.";
            finish();if(cb!=null)cb.started(new Exception(error));
        }
        return START_NOT_STICKY;
    }
    void finish(){
        if(rec!=null){
            try{if(started)rec.stop();}catch(Exception e){error="Не удалось завершить запись";}
            rec.release();rec=null;
        }
        if(display!=null){display.release();display=null;}
        if(projection!=null){projection.stop();projection=null;}
        instance=null;stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    public void onDestroy(){if(instance==this)finish();super.onDestroy();}
}
