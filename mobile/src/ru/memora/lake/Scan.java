package ru.memora.lake;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.hardware.Camera;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

public class Scan extends Activity implements SurfaceHolder.Callback {
    Camera camera;
    long next;
    final QRCodeReader reader=new QRCodeReader();
    public void onCreate(Bundle state){
        super.onCreate(state);
        FrameLayout root=new FrameLayout(this);
        SurfaceView preview=new SurfaceView(this);
        preview.getHolder().addCallback(this);root.addView(preview);
        TextView info=new TextView(this);info.setText("Наведите камеру на QR-код Memora");info.setTextSize(17);
        info.setPadding(24,56,24,56);info.setTextColor(0xffffffff);info.setGravity(Gravity.CENTER);info.setBackgroundColor(0xb3223147);
        root.addView(info,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));
        Button cancel=new Button(this);cancel.setText("Отмена");cancel.setOnClickListener(v->finish());
        root.addView(cancel,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));setContentView(root);
    }
    public void surfaceCreated(SurfaceHolder holder){
        try{
            camera=Camera.open();Camera.Parameters p=camera.getParameters();
            Camera.Size size=p.getPreviewSize();
            for(Camera.Size option:p.getSupportedPreviewSizes())if(option.width==1280&&option.height==720)size=option;
            p.setPreviewSize(size.width,size.height);
            if(p.getSupportedFocusModes().contains("continuous-picture"))p.setFocusMode("continuous-picture");
            camera.setParameters(p);camera.setDisplayOrientation(90);camera.setPreviewDisplay(holder);
            final int width=size.width,height=size.height;
            camera.setPreviewCallback((frame,cam)->{
                if(android.os.SystemClock.elapsedRealtime()<next||isFinishing())return;
                next=android.os.SystemClock.elapsedRealtime()+210;
                try{
                    PlanarYUVLuminanceSource src=new PlanarYUVLuminanceSource(frame,width,height,0,0,width,height,false);
                    String text=reader.decode(new BinaryBitmap(new HybridBinarizer(src))).getText();
                    if(text.matches("[0-9.]+:[0-9]+:[a-f0-9]{64}:[a-zA-Z0-9_-]{43}")){
                        setResult(RESULT_OK,new Intent().putExtra("code",text));finish();
                    }
                }catch(Exception ignored){}finally{reader.reset();}
            });camera.startPreview();
        }catch(Exception e){Toast.makeText(this,"Камера недоступна",Toast.LENGTH_SHORT).show();finish();}
    }
    public void surfaceChanged(SurfaceHolder h,int f,int w,int height){}
    public void surfaceDestroyed(SurfaceHolder h){
        if(camera!=null){camera.setPreviewCallback(null);camera.stopPreview();camera.release();camera=null;}
    }
}
