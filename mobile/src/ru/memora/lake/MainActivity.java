package ru.memora.lake;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.io.*;
import java.net.*;
import static ru.memora.lake.Vault.*;

public class MainActivity extends Activity {
    static final String SITE="https://memora.local";
    static final int PICK=31,SCAN=32,PROJECT=33,RECORD=34;
    WebView web;
    final Handler alarmHandler=new Handler(Looper.getMainLooper());
    android.media.MediaPlayer tone;
    long due,lastAlarm;
    final Runnable alarmCheck=this::checkAlarm;
    void releaseTone(){
        if(tone!=null){tone.release();tone=null;}
    }
    boolean playTone(){
        releaseTone();
        try{
            int id=getResources().getIdentifier("memora_timer","raw",getPackageName());
            android.media.AudioAttributes attr=new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            tone=android.media.MediaPlayer.create(this,id,attr,0);
            if(tone==null)return false;
            tone.setOnCompletionListener(p->{if(tone==p)releaseTone();});
            tone.setOnErrorListener((p,what,extra)->{if(tone==p)releaseTone();return true;});
            tone.start();return true;
        }catch(RuntimeException e){releaseTone();return false;}
    }
    void checkAlarm(){
        alarmHandler.removeCallbacks(alarmCheck);
        if(due<=0)return;
        long left=due-System.currentTimeMillis();
        if(left>0){alarmHandler.postDelayed(alarmCheck,Math.min(left,30000L));return;}
        long end=due;due=0;
        if(left>=-60000&&lastAlarm!=end&&playTone())lastAlarm=end;
    }
    Vault vault;Link link;
    String folder="Download/Memora";
    JSONObject pending;
    ValueCallback<Uri[]> chooser;
    final Map<String,Uri> scans=new ConcurrentHashMap<>();
    JSONObject treePicker;
    static final int BOOK_FOLDER=35;
    void readTree(Uri tree,String id,String prefix,JSONArray entries,int depth)throws Exception{
        if(depth>12||entries.length()>2000)throw new IOException("Слишком много страниц или вложенных папок");
        Uri children=android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(tree,id);
        String[] cols={"document_id","_display_name","mime_type","_size"};
        try(android.database.Cursor c=getContentResolver().query(children,cols,null,null,null)){
            if(c==null)throw new IOException("Не удалось прочитать папку");
            while(c.moveToNext()){
                String child=c.getString(0),name=c.getString(1),mime=c.getString(2);
                if(name==null||name.startsWith("."))continue;
                if(android.provider.DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)){
                    readTree(tree,child,prefix+name+"/",entries,depth+1);
                }else if(name.matches("(?i).+[.](png|jpeg|jpg|webp|bmp|avif)")){
                    if(entries.length()>=2000)throw new IOException("Не больше 2000 страниц в одной книге");
                    String key=UUID.randomUUID().toString();
                    scans.put(key,android.provider.DocumentsContract.buildDocumentUriUsingTree(tree,child));
                    entries.put(new JSONObject().put("path",prefix+name).put("key",key).put("size",c.isNull(3)?-1:c.getLong(3)));
                }
            }
        }
    }
    final ExecutorService serial=Executors.newSingleThreadExecutor(),network=Executors.newFixedThreadPool(3);
    protected void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(0xfff8fbff);
        getWindow().setNavigationBarColor(0xffffffff);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        vault=new Vault(getApplicationContext());link=new Link(this,vault);
        if(vault.base.length()>0)serial.execute(()->{try{if(vault.bytes("items","meta:app")!=null)vault.backup(true);}catch(Exception ignored){}});
        web=new WebView(this);web.setBackgroundColor(0xfff8fbff);
        setContentView(web);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setTextZoom(100);settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                try{return resource(r);}catch(Exception e){return new WebResourceResponse("text/plain","utf-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> c,FileChooserParams params){
                if(chooser!=null)chooser.onReceiveValue(null);
                chooser=c;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                String accepts=Arrays.toString(params.getAcceptTypes());
                if(accepts.contains("image")&&!accepts.contains("video")&&!accepts.contains("audio")&&!accepts.contains("pdf"))i.setType("image/*");
                else if(accepts.contains("pdf")&&!accepts.contains("image")&&!accepts.contains("txt")&&!accepts.contains("text")&&!accepts.contains("epub"))i.setType("application/pdf");
                try{startActivityForResult(i,PICK);}catch(Exception e){chooser=null;c.onReceiveValue(null);}
                return true;
            }
            public boolean onConsoleMessage(ConsoleMessage m){
                if(m.messageLevel()==ConsoleMessage.MessageLevel.ERROR)android.util.Log.w("MemoraUI","JS error "+m.sourceId()+" line "+m.lineNumber());
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"MemoraAndroid");
        web.loadUrl(SITE+"/index.html");
    }
    WebResourceResponse resource(WebResourceRequest r)throws Exception{
        Uri u=r.getUrl();
        String path=u.getPath(),host=u.getHost();
        if(!"https".equals(u.getScheme())||!r.getMethod().equals("GET")||path==null||path.contains("..")||!path.matches("/[A-Za-z0-9._/-]+"))throw new IOException();
        String ext=path.substring(path.lastIndexOf('.')+1);
        String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        if("js".equals(ext))mime="application/javascript";
        if("woff2".equals(ext))mime="font/woff2";
        if("css".equals(ext))mime="text/css";
        if(mime==null)mime="application/octet-stream";
        if("memora.local".equals(host)&&path.matches("/works/[0-9a-f-]{36}\\.pdf")){
            final String key="work:"+UUID.fromString(path.substring(7,path.length()-4))+":";
            final byte[] firstChunk=vault.chunk(key,0);
            if(firstChunk==null)throw new IOException();
            return new WebResourceResponse("application/pdf",null,new InputStream(){
                ByteArrayInputStream current=new ByteArrayInputStream(firstChunk);
                int number=1;
                public int read(byte[] b,int off,int len)throws IOException{
                    if(current==null)return -1;
                    if(current.available()==0){
                        try{
                            byte[] next=vault.chunk(key,number++);
                            if(next==null){current=null;return -1;}
                            current=new ByteArrayInputStream(next);
                        }catch(Exception e){throw new IOException(e);}
                    }
                    return current.read(b,off,len);
                }
                public int read()throws IOException{byte[] one=new byte[1];return read(one,0,1)<0?-1:one[0]&255;}
            });
        }
        if("memora.local".equals(host)&&path.startsWith("/scans/")){
            Uri uri=scans.get(path.substring(7));
            if(uri==null)throw new IOException();
            return new WebResourceResponse("application/octet-stream",null,getContentResolver().openInputStream(uri));
        }
        if("memora.local".equals(host))return new WebResourceResponse(mime,"utf-8",getAssets().open("ui"+path));
        File file;
        if("shelf.memora.local".equals(host)){
            file=link.fetch("/books"+path);mime=path.startsWith("/pdf/")?"application/pdf":"image/jpeg";
        }else if("lessons.memora.local".equals(host)){
            String[] parts=path.split("/");
            if(parts.length!=3||!parts[2].matches("source\\.[a-z0-9]+|(?:photo|page|frame)\\d+\\.jpg"))throw new IOException();
            file=new File(link.lesson(parts[1]),parts[2]);
            if(!file.isFile())file=link.fetch("/media"+path);
        }else throw new IOException();
        Map<String,String> headers=new HashMap<>();
        headers.put("Access-Control-Allow-Origin",SITE);headers.put("Accept-Ranges","bytes");
        String range=r.getRequestHeaders().get("Range");
        long first=0,last=file.length()-1;
        boolean partial=range!=null&&range.matches("bytes=\\d+-\\d*");
        if(partial){
            String[] p=range.substring(6).split("-");first=Long.parseLong(p[0]);if(p.length>1)last=Math.min(last,Long.parseLong(p[1]));
            if(first>last)throw new IOException();
            headers.put("Content-Range","bytes "+first+"-"+last+"/"+file.length());
        }
        headers.put("Content-Length",String.valueOf(last-first+1));
        FileInputStream stream=new FileInputStream(file);stream.getChannel().position(first);
        final long size=last-first+1;
        return new WebResourceResponse(mime,null,partial?206:200,partial?"Partial Content":"OK",headers,new FilterInputStream(stream){
            long left=size;
            public int read(byte[] b,int offset,int len)throws IOException{
                if(left<=0)return -1;
                int n=super.read(b,offset,(int)Math.min(left,len));if(n>0)left-=n;return n;
            }
            public int read()throws IOException{if(left<=0)return -1;left--;return super.read();}
        });
    }
    void js(String code){web.post(()->{if(!isDestroyed())web.evaluateJavascript(code,null);});}
    void reply(JSONObject m,Object value,Throwable e){
        try{
            JSONObject response=new JSONObject().put("id",m.getInt("id"));
            if(e!=null){
                String msg=e.getMessage();
                if(e instanceof SocketException||e instanceof SocketTimeoutException||e instanceof UnknownHostException)
                    msg="ПК недоступен. Откройте Memora и проверьте общую сеть Wi-Fi";
                if(e instanceof javax.net.ssl.SSLException)msg="Не удалось проверить ПК. Подключите его заново";
                response.put("error",msg==null?"Не удалось выполнить действие":msg);
            }else response.put("result",value);
            js("window.__memoraReceive("+response.toString()+")");
        }catch(JSONException ignored){}
    }
    class Bridge {
        @JavascriptInterface public boolean bookFolders(){return true;}
        @JavascriptInterface public void postMessage(String raw){
            if(!raw.startsWith("{"))return;
            try{
                JSONObject m=new JSONObject(raw);String op=m.getString("op");
                if(op.equals("pomoAlarm")||op.equals("pomoDue")||op.equals("pomoPreview")){
                    runOnUiThread(()->{
                        if(isDestroyed())return;
                        if(op.equals("pomoPreview")){
                            if(!playTone()){reply(m,null,new IOException("Не удалось воспроизвести сигнал"));return;}
                        }else{
                            long end=m.optLong("end");
                            if(!op.equals("pomoDue")||due==0||due==end){due=end;checkAlarm();}
                        }
                        reply(m,true,null);
                    });
                    return;
                }
                if(op.equals("pickBookTree")){
                    runOnUiThread(()->{
                        try{
                            if(treePicker!=null){reply(m,null,new IOException("Выбор уже открыт"));return;}
                            treePicker=m;startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE),BOOK_FOLDER);
                        }catch(Exception e){treePicker=null;reply(m,null,e);}
                    });
                    return;
                }
                if(op.equals("background")){runOnUiThread(()->moveTaskToBack(true));reply(m,true,null);return;}
                if(op.equals("captureStart")||op.equals("phonePair")&&!m.has("code")){
                    runOnUiThread(()->begin(m));return;
                }
                (op.startsWith("lesson")&&!op.equals("lessonChunk")||op.equals("phonePing")||op.equals("photoCards")||op.equals("library")?network:serial).execute(()->{
                    try{reply(m,execute(op,m),null);}catch(Exception e){reply(m,null,e);}
                });
            }catch(JSONException ignored){}
        }
    }
    void begin(JSONObject m){
        if(pending!=null){reply(m,null,new IOException("Дождитесь завершения выбора"));return;}
        pending=m;
        try{
            boolean scan=m.optString("op").equals("phonePair");
            String permission=scan?android.Manifest.permission.CAMERA:android.Manifest.permission.RECORD_AUDIO;
            if((scan||m.optBoolean("mic"))&&checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED){
                requestPermissions(new String[]{permission},scan?SCAN:RECORD);return;
            }
            if(scan)startActivityForResult(new Intent(this,Scan.class),SCAN);
            else if(m.optBoolean("screen"))startActivityForResult(getSystemService(MediaProjectionManager.class).createScreenCaptureIntent(),PROJECT);
            else startRecorder(null);
        }catch(Exception e){reply(m,null,e);pending=null;}
    }
    void startRecorder(Intent data){
        JSONObject m=pending;pending=null;
        File target=new File(link.lesson(m.optString("lesson")),data==null?"source.m4a":"source.mp4");
        Capture.ready=error->reply(m,true,error);
        try{
            startForegroundService(new Intent(this,Capture.class).putExtra("screen",data).putExtra("mic",m.optBoolean("mic")).putExtra("path",target.toString()));
        }catch(Exception e){Capture.ready=null;reply(m,null,e);}
    }
    public void onRequestPermissionsResult(int code,String[] p,int[] result){
        super.onRequestPermissionsResult(code,p,result);
        JSONObject m=pending;pending=null;
        if(m==null)return;
        if(result.length==1&&result[0]==PackageManager.PERMISSION_GRANTED)begin(m);
        else reply(m,null,new IOException("Доступ не разрешён"));
    }
    protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==BOOK_FOLDER&&treePicker!=null){
            final JSONObject req=treePicker;treePicker=null;
            network.execute(()->{
                try{
                    JSONArray list=new JSONArray();
                    if(result==RESULT_OK&&data!=null&&data.getData()!=null){
                        Uri tree=data.getData();scans.clear();
                        readTree(tree,android.provider.DocumentsContract.getTreeDocumentId(tree),"",list,0);
                        if(list.length()==0)throw new IOException("В папке нет фотографий страниц");
                    }
                    reply(req,new JSONObject().put("files",list),null);
                }catch(Exception e){reply(req,null,e);}
            });
            return;
        }
        if(code==PICK){
            if(chooser==null)return;
            List<Uri> list=new ArrayList<>();
            if(result==RESULT_OK&&data!=null){
                ClipData clips=data.getClipData();
                if(clips!=null)for(int j=0;j<clips.getItemCount();j++)list.add(clips.getItemAt(j).getUri());
                else if(data.getData()!=null)list.add(data.getData());
            }
            list.removeIf(u->u==null||!"content".equals(u.getScheme()));
            chooser.onReceiveValue(list.isEmpty()?null:list.toArray(new Uri[0]));chooser=null;
        }else if(pending!=null){
            JSONObject m=pending;
            if(result!=RESULT_OK||data==null){
                pending=null;reply(m,null,new IOException(code==SCAN?"Сканирование отменено":"Запись отменена"));
            }else if(code==SCAN){
                pending=null;String qr=data.getStringExtra("code");
                serial.execute(()->{try{reply(m,link.pair(qr),null);}catch(Exception e){reply(m,null,e);}});
            }else if(code==PROJECT)startRecorder(data);
        }
    }
    void export(JSONObject m,String name,String path)throws Exception{
        ContentResolver resolver=getContentResolver();ContentValues v=new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME,name.replaceAll("[/\\\\:*?\"<>|]","_")+".png");
        v.put(MediaStore.Downloads.RELATIVE_PATH,path);v.put(MediaStore.Downloads.MIME_TYPE,"image/png");
        v.put(MediaStore.Downloads.IS_PENDING,1);
        Uri uri=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);
        if(uri==null)throw new IOException("Нет места для файла");
        try{
            try(OutputStream out=resolver.openOutputStream(uri)){out.write(android.util.Base64.decode(m.getString("png"),0));}
            v.clear();v.put(MediaStore.Downloads.IS_PENDING,0);resolver.update(uri,v,null,null);
        }catch(Exception e){resolver.delete(uri,null,null);throw e;}
    }
    Object execute(String op,JSONObject m)throws Exception{
        String id=m.optString("lesson");
        switch(op){
            case "save":vault.save(m.getJSONObject("changes"));break;
            case "read":return vault.read(m.getString("key"));
            case "backup":case "daily":return vault.backup(op.equals("daily"));
            case "copies":return vault.copies();
            case "restore":vault.restore(m.getString("name"));break;
            case "purge":
                JSONArray deleted=new JSONArray(m.getString("notes"));
                vault.purge(m);
                JSONArray recordings=new JSONArray(m.optString("recordings","[]")),left=new JSONArray();
                for(int j=0;j<deleted.length();j++)if(!link.removeMedia(deleted.getString(j),false))left.put(deleted.getString(j));
                for(int j=0;j<recordings.length();j++)if(!link.removeMedia(recordings.getString(j),true))left.put(recordings.getString(j));
                return left;
            case "phonePing":
                String remote=new JSONObject(link.request("/ping",null,4500)).optString("version");
                return vault.dirty||remote.isEmpty()||!remote.equals(link.get("version"));
            case "phoneStatus":return link.status();
            case "phonePair":return link.pair(m.getString("code"));
            case "phoneStop":return link.forget();
            case "phonePoll":
                JSONObject out=vault.exchange(link);link.data.edit().putLong("last",System.currentTimeMillis()).apply();return out;
            case "clipboard":{
                ClipboardManager cm=getSystemService(ClipboardManager.class);
                ClipData clip=cm.getPrimaryClip();
                JSONArray pictures=new JSONArray();
                if(clip!=null)for(int i=0;i<clip.getItemCount()&&pictures.length()<4;i++){
                    Uri u=clip.getItemAt(i).getUri();
                    if(u==null||!"content".equals(u.getScheme())||!String.valueOf(getContentResolver().getType(u)).startsWith("image/"))continue;
                    try(InputStream in=getContentResolver().openInputStream(u);ByteArrayOutputStream data=new ByteArrayOutputStream()){
                        int n;byte[] buf=new byte[8192];
                        while((n=in.read(buf))!=-1){data.write(buf,0,n);if(data.size()>20000000)throw new IOException("Слишком большое фото");}
                        pictures.put(android.util.Base64.encodeToString(data.toByteArray(),android.util.Base64.NO_WRAP));
                    }
                }
                return pictures;
            }
            case "library":return link.catalog(m.optBoolean("cached"));
            case "pickFolder":folder="Download/Memora/Решения "+new java.text.SimpleDateFormat("yyyy-MM-dd HH-mm-ss",Locale.ROOT).format(new Date());break;
            case "export":export(m,"Memora "+System.currentTimeMillis(),"Download/Memora");break;
            case "piece":export(m,m.getString("name"),folder);break;
            case "showFolder":runOnUiThread(()->Toast.makeText(this,folder,Toast.LENGTH_LONG).show());break;
            case "photoCards":return link.request("/cards",m.getString("config"),1450000);
            case "captureStop":runOnUiThread(()->{if(Capture.instance!=null)Capture.instance.finish();});break;
            case "captureStatus":return new JSONObject().put("active",Capture.instance!=null).put("error",Capture.error);
            case "lessonChunk":
                String name=m.getString("file");
                if(!name.matches("photo\\d{3}\\.jpg|source\\.[a-z0-9]+"))throw new IOException("Неверное имя");
                try(RandomAccessFile f=new RandomAccessFile(new File(link.lesson(id),name),"rw")){
                    long pos=m.getLong("offset");if(pos==0)f.setLength(0);
                    if(f.length()!=pos)throw new IOException("Нарушена последовательность записи");
                    f.seek(pos);f.write(android.util.Base64.decode(m.getString("chunk"),0));
                }break;
            case "lessonStart":Link.store(new File(link.lesson(id),"queue.json"),m.getString("config"));break;
            case "lessonStatus":return link.job(id,"status");
            case "lessonResult":return link.job(id,"result");
            case "lessonSpeech":return link.job(id,"transcript");
            default:throw new IOException("Команда недоступна на телефоне");
        }
        return true;
    }
    public void onBackPressed(){js("window.dispatchEvent(new Event('memoraBack'))");}
    protected void onPause(){js("window.dispatchEvent(new Event('blur'))");super.onPause();}
    protected void onResume(){super.onResume();checkAlarm();js("window.dispatchEvent(new Event('memoraResume'))");}
    protected void onDestroy(){
        alarmHandler.removeCallbacks(alarmCheck);
        releaseTone();
        web.destroy();network.shutdown();serial.execute(()->vault.db.close());serial.shutdown();super.onDestroy();
    }
}
