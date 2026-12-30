package ru.memora.lake;

import android.content.*;
import java.util.*;
import java.io.*;
import java.net.*;
import javax.net.ssl.*;
import java.security.cert.*;
import org.json.*;
import static ru.memora.lake.Vault.*;

final class Link {
    final SharedPreferences data;
    final File files;
    final Vault vault;
    Link(Context c,Vault v){
        vault=v;data=c.getSharedPreferences("peer",0); files=new File(c.getFilesDir(),"media");files.mkdirs();
    }
    static void copy(InputStream src,OutputStream dest)throws IOException{
        byte[] buf=new byte[131072];int n;
        while((n=src.read(buf))!=-1)dest.write(buf,0,n);
    }
    static byte[] block(DataInputStream in)throws IOException{
        int size=in.readInt();if(size<0||size>48*1024*1024)throw new IOException("Слишком большая запись");
        byte[] buf=new byte[size];in.readFully(buf);return buf;
    }
    static void write(DataOutputStream out,byte[] buf)throws IOException{out.writeInt(buf.length);out.write(buf);}
    static String text(InputStream in)throws IOException{
        try(InputStream s=in;ByteArrayOutputStream o=new ByteArrayOutputStream()){copy(s,o);return decode(o.toByteArray());}
    }
    static String readFile(File f)throws IOException{return text(new FileInputStream(f));}
    static void store(File dest,String value)throws IOException{
        File tmp=File.createTempFile("new",".part",dest.getParentFile());
        try(FileOutputStream s=new FileOutputStream(tmp)){s.write(encode(value));}
        if(!tmp.renameTo(dest))throw new IOException("Не удалось сохранить файл");
    }
    String get(String k){return data.getString(k,"");}
    boolean paired(){return !get("token").isEmpty();}
    JSONObject status()throws Exception{
        return new JSONObject().put("paired",paired()).put("active",paired()).put("host",get("host")).put("last",data.getLong("last",0));
    }
    JSONObject forget()throws Exception{
        data.edit().remove("host").remove("token").remove("last").commit();return status();
    }
    JSONObject pair(String code)throws Exception{
        String[] parts=code.trim().split(":");
        if(parts.length!=4||!parts[0].matches("(10\\.\\d{1,3}|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d{1,3}\\.\\d{1,3}")||
           !parts[1].matches("[0-9]{4,5}")||!parts[2].matches("[0-9a-f]{64}")||!parts[3].matches("[a-zA-Z0-9_-]{43}"))
            throw new IOException("Используйте код из настроек Memora на ПК");
        for(String i:parts[0].split("\\."))if(Integer.parseInt(i)>255)throw new IOException("Неверный адрес");
        String host=parts[0]+":"+parts[1];
        HttpsURLConnection c=open(host,parts[2],parts[3],"/pair",8000);
        String token=new JSONObject(send(c,"{}",null)).getString("token");
        if(!parts[2].equals(get("pin")))vault.clearBaseline();
        data.edit().putString("host",host).putString("token",token).putString("pin",parts[2]).remove("last").commit();
        return status();
    }
    HttpsURLConnection open(String host,String pin,String token,String path,int ms)throws Exception{
        X509TrustManager trust=new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String a)throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String a)throws CertificateException{
                try{
                    if(chain.length>0&&pin.equals(hash(chain[0].getEncoded()))){chain[0].checkValidity();return;}
                }catch(Exception e){throw new CertificateException(e);}
                throw new CertificateException("Сертификат ПК изменился");
            }
        };
        SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,new TrustManager[]{trust},null);
        URL url=new URL("https://"+host+path);
        HttpsURLConnection c=(HttpsURLConnection)url.openConnection(Proxy.NO_PROXY);
        c.setSSLSocketFactory(ssl.getSocketFactory());
        c.setHostnameVerifier((name,s)->{
            try{return url.getHost().equals(name)&&hash(s.getPeerCertificates()[0].getEncoded()).equals(pin);}catch(Exception e){return false;}
        });
        c.setConnectTimeout(2600);c.setReadTimeout(ms);c.setInstanceFollowRedirects(false);
        c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept-Encoding","identity");
        return c;
    }
    HttpsURLConnection connect(String path,int ms)throws Exception{
        Map<String,?> p=data.getAll();
        if(!p.containsKey("token"))throw new IOException("Сначала подключите ПК в разделе «Ещё»");
        return open((String)p.get("host"),(String)p.get("pin"),(String)p.get("token"),path,ms);
    }
    static class Rejected extends IOException {
        final int code;
        Rejected(int code,String msg){super(msg);this.code=code;}
    }
    void check(HttpsURLConnection c)throws Exception{
        if(c.getResponseCode()!=200){
            String msg="Нет ответа от Memora";
            try{msg=new JSONObject(text(c.getErrorStream())).optString("error",msg);}catch(Exception ignored){}
            throw new Rejected(c.getResponseCode(),msg);
        }
    }
    String send(HttpsURLConnection c,String body,File file)throws Exception{
        try{
            if(body!=null||file!=null){
                c.setDoOutput(true);byte[] bytes=body==null?null:encode(body);
                c.setFixedLengthStreamingMode(file==null?bytes.length:file.length());
                try(OutputStream out=new BufferedOutputStream(c.getOutputStream())){
                    if(file==null)out.write(bytes);else try(InputStream in=new FileInputStream(file)){copy(in,out);}
                }
            }
            check(c);return text(c.getInputStream());
        }finally{c.disconnect();}
    }
    String request(String path,String body,int ms)throws Exception{return send(connect(path,ms),body,null);}
    File local(String path)throws Exception{return new File(files,hash(encode(get("pin")+path)));}
    JSONArray catalog(boolean cached) throws Exception{
        File f=local("/library");
        if(!cached&&paired())try{
            String raw=request("/library",null,6500);
            JSONArray books=new JSONArray(raw);
            for(int i=0;i<books.length();i++){
                JSONObject b=books.getJSONObject(i);
                store(local("/version/"+b.getString("id")),b.getString("version"));
            }
            store(f,raw);return books;
        }catch(IOException ignored){}
        return f.exists()?new JSONArray(readFile(f)):new JSONArray();
    }
    final Object[] locks={new Object(),new Object(),new Object(),new Object(),new Object(),new Object(),new Object()};
    File fetch(String path)throws Exception{
        String key=path;
        if(path.startsWith("/books/pdf/")){
            File version=local("/version/"+path.substring(11));
            if(version.isFile())key+=":"+readFile(version);
        }
        File f=local(key);
        if(path.startsWith("/media/")){
            String[] parts=path.split("/");
            if(parts.length!=4||!parts[3].matches("source\\.[a-z0-9]+|(?:frame|photo|page)\\d+\\.jpg"))throw new IOException();
            f=new File(lesson(parts[2]),parts[3]);
        }
        synchronized(locks[Math.floorMod(key.hashCode(),locks.length)]){
            if(f.isFile())return f;
            HttpsURLConnection c=connect(path,90000);
            File tmp=File.createTempFile("asset",".part",files);
            try{
                check(c);
                try(InputStream in=c.getInputStream();FileOutputStream o=new FileOutputStream(tmp)){copy(in,o);}
                if(tmp.length()!=c.getContentLengthLong()||!tmp.renameTo(f))throw new IOException("Файл не получен");
                return f;
            }finally{tmp.delete();c.disconnect();}
        }
    }
    File lesson(String id){
        File f=new File(files,UUID.fromString(id).toString());f.mkdirs();return f;
    }
    boolean removeMedia(String id,boolean onlyRecording)throws Exception{
        File dir=lesson(id);boolean ok=true;
        File[] children=dir.listFiles();
        if(children==null)return false;
        for(File f:children){
            boolean source=f.getName().matches("source\\.[a-z0-9]+");
            if(f.isFile()&&(source||!onlyRecording)&&!f.delete())ok=false;
        }
        for(String ext:"webm mp3 wav mp4 m4a ogg mkv mov opus flac".split(" ")){
            File old=local("/media/"+id+"/source."+ext);
            if(old.exists()&&!old.delete())ok=false;
        }
        if(!onlyRecording)dir.delete();
        return ok;
    }
    int applyMediaChanges(JSONObject from,JSONObject to)throws Exception{
        JSONArray prev=from.optJSONArray("lessons"),next=to.optJSONArray("lessons");
        if(prev==null||next==null)return 0;
        Map<String,JSONObject> byId=new HashMap<>();
        for(int i=0;i<next.length();i++)byId.put(next.getJSONObject(i).getString("id"),next.getJSONObject(i));
        int blocked=0;
        for(int i=0;i<prev.length();i++){
            JSONObject l=prev.getJSONObject(i);String id=l.getString("id");
            JSONObject entry=byId.get(id);
            if(entry==null||entry.has("recordingDeleted")&&!l.has("recordingDeleted")){
                try{if(!removeMedia(id,entry!=null))blocked++;}catch(Exception e){blocked++;}
            }
        }
        return blocked;
    }
    String job(String id,String op)throws Exception{
        File home=lesson(id),cfg=new File(home,"queue.json");
        String path="/job/"+id+"/";
        try{
            if(op.equals("status")&&cfg.isFile()){
                JSONObject start=new JSONObject(request(path+"create","{}",15000));
                if(!start.optBoolean("exists")){
                    for(File f:home.listFiles())if(f.getName().matches("photo\\d{3}\\.jpg|source\\.[a-z0-9]+"))
                        send(connect(path+f.getName(),90000),null,f);
                }
                request(path+"start",readFile(cfg),30000);cfg.delete();
            }
            return request(path+op,null,30000);
        }catch(IOException e){
            if(op.equals("transcript"))return "[]";
            if(op.equals("status")){
                if(e instanceof Rejected&&((Rejected)e).code<500)
                    return new JSONObject().put("state","error").put("message",e.getMessage()).toString();
                return new JSONObject().put("state","busy").put("message",paired()?"Ожидаем Memora на ПК":"Подключите ПК в разделе «Ещё»").toString();
            }
            throw e;
        }
    }
}
