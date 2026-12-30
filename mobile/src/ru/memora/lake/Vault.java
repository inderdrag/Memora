package ru.memora.lake;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import org.json.*;
import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;

final class Vault {
    final Context app;
    SQLiteDatabase db;
    volatile boolean dirty=true;
    final File base,backups;
    Vault(Context context){
        app=context;
        base=new File(context.getFilesDir(),"notes.db");
        backups=new File(context.getFilesDir(),"copies");
        backups.mkdirs();open();
    }
    void open(){
        db=SQLiteDatabase.openOrCreateDatabase(base,null);
        db.execSQL("PRAGMA synchronous=FULL");
        db.execSQL("CREATE TABLE IF NOT EXISTS items(k TEXT PRIMARY KEY,hash TEXT NOT NULL,v BLOB NOT NULL)");
        db.execSQL("CREATE TABLE IF NOT EXISTS baseline(k TEXT PRIMARY KEY,hash TEXT NOT NULL)");
        db.execSQL("CREATE TABLE IF NOT EXISTS config(k TEXT PRIMARY KEY,v BLOB NOT NULL)");
    }
    static String hex(byte[] bytes){
        StringBuilder out=new StringBuilder(bytes.length*2);
        for(byte b:bytes){out.append(Character.forDigit((b>>4)&15,16));out.append(Character.forDigit(b&15,16));}
        return out.toString();
    }
    static String hash(byte[] data)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(data));}
    static byte[] encode(Object o){return o.toString().getBytes(StandardCharsets.UTF_8);}
    static String decode(byte[] b){return new String(b,StandardCharsets.UTF_8);}
    void change(String key,byte[] content)throws Exception{
        if(content==null)db.delete("items","k=?",new String[]{key});
        else db.execSQL("INSERT OR REPLACE INTO items VALUES(?,?,?)",new Object[]{key,hash(content),content});
    }
    byte[] bytes(String table,String key)throws Exception{
        try(Cursor c=db.rawQuery("SELECT length(v) FROM "+table+" WHERE k=?",new String[]{key})){
            if(!c.moveToFirst())return null;
            byte[] data=new byte[c.getInt(0)];
            for(int pos=0;pos<data.length;pos+=524288){
                try(Cursor x=db.rawQuery("SELECT substr(v,"+(pos+1)+",524288) FROM "+table+" WHERE k=?",new String[]{key})){
                    if(!x.moveToFirst())throw new IOException("Запись не найдена");
                    byte[] part=x.getBlob(0);
                    System.arraycopy(part,0,data,pos,part.length);
                }
            }
            return data;
        }
    }
    synchronized byte[] chunk(String prefix,int i)throws Exception{
        byte[] raw=bytes("items",prefix+String.format(Locale.ROOT,"%04d",i));
        return raw==null?null:android.util.Base64.decode(raw,0);
    }
    synchronized JSONObject read(String prefix)throws Exception{
        JSONObject out=new JSONObject();
        try(Cursor cursor=db.rawQuery("SELECT k,length(v) FROM items WHERE k>=? AND k<? ORDER BY k",new String[]{prefix,prefix+"\uffff"})){
            while(cursor.moveToNext()){
                String k=cursor.getString(0);out.put(k,decode(bytes("items",k)));
            }
        }
        return out;
    }
    synchronized void save(JSONObject data)throws Exception{
        dirty=true;
        db.beginTransaction();
        try{
            Iterator<String> keys=data.keys();
            while(keys.hasNext()){
                String k=keys.next();change(k,data.isNull(k)?null:encode(data.getString(k)));
            }
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    synchronized void purge(JSONObject m)throws Exception{
        dirty=true;
        db.beginTransaction();
        try{
            JSONArray volumes=new JSONArray(m.optString("volumes","[]"));
            for(int i=0;i<volumes.length();i++){
                String id=volumes.getString(i);
                if(!id.matches("own-[a-f0-9]{64}"))throw new IllegalArgumentException("Invalid volume");
                db.delete("items","k=? OR k=?",new String[]{"volume:i:"+id,"volume:a:"+id});
                for(String p:new String[]{"volume:b:"+id+":","volume:pg:"+id+":","volume:t:"+id.substring(4)+":"})
                    db.delete("items","k>=? AND k<?",new String[]{p,p+"\uffff"});
            }
            for(String target:new String[]{"pages","works","notes"}){
                JSONArray ids=new JSONArray(m.getString(target));
                for(int i=0;i<ids.length();i++){
                    String p=target.equals("pages")?"page:":target.equals("works")?"work:":"notes:";
                    String prefix=p+UUID.fromString(ids.getString(i)).toString()+(p.equals("notes:")?"":":");
                    db.delete("items","k>=? AND k<?",new String[]{prefix,prefix+"\uffff"});
                }
            }
            db.execSQL("DELETE FROM items WHERE k LIKE 'image:%' AND NOT EXISTS (SELECT 1 FROM items p WHERE p.k LIKE 'page:%' AND instr(CAST(p.v AS TEXT),substr(items.k,7))>0)");
            change("meta:app",encode(m.getString("meta")));
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    JSONArray copies(){
        String[] files=backups.list((d,n)->n.endsWith(".db"));JSONArray out=new JSONArray();
        if(files!=null){Arrays.sort(files,Collections.reverseOrder());for(String s:files)out.put(s);}
        return out;
    }
    synchronized String backup(boolean daily)throws Exception{
        String name=new SimpleDateFormat(daily?"yyyy-MM-dd 'auto.db'":"yyyy-MM-dd HH-mm-ss-SSS'.db'",Locale.ROOT).format(new Date());
        File dst=new File(backups,name);
        if(daily&&dst.exists())return name;
        db.close();
        try{
            File tmp=new File(backups,name+".tmp");
            try(FileOutputStream out=new FileOutputStream(tmp);FileInputStream in=new FileInputStream(base)){Link.copy(in,out);out.getFD().sync();}
            if(!tmp.renameTo(dst))throw new IOException("Копия не создана");
            int count=0;JSONArray copy=copies();
            for(int j=0;j<copy.length();j++)if(copy.getString(j).endsWith(" auto.db")&&++count>7)new File(backups,copy.getString(j)).delete();
            return name;
        }finally{open();}
    }
    synchronized void restore(String name)throws Exception{
        dirty=true;
        File src=new File(backups,name);
        if(!name.matches("[0-9a-z .-]+\\.db")||!src.isFile())throw new IOException("Копия не найдена");
        backup(false);
        File tmp=new File(base.getParentFile(),"restore.tmp");
        try(FileOutputStream out=new FileOutputStream(tmp);FileInputStream in=new FileInputStream(src)){Link.copy(in,out);out.getFD().sync();}
        db.close();
        try{android.system.Os.rename(tmp.toString(),base.toString());}finally{open();}
        db.execSQL("DELETE FROM baseline");db.execSQL("DELETE FROM config");
    }
    JSONObject hashes(String table)throws Exception{
        JSONObject out=new JSONObject();
        try(Cursor c=db.rawQuery("SELECT k,hash FROM "+table,null)){while(c.moveToNext())out.put(c.getString(0),c.getString(1));}
        return out;
    }
    void clearBaseline(){
        db.execSQL("DELETE FROM baseline");db.execSQL("DELETE FROM config");
    }
    synchronized JSONObject exchange(Link link)throws Exception{
        JSONObject local=hashes("items"),prev=hashes("baseline");
        JSONArray send=new JSONArray();
        long size=0;
        try(Cursor c=db.rawQuery("SELECT i.k,length(i.v) FROM items i LEFT JOIN baseline b ON i.k=b.k WHERE i.k='meta:app' OR i.hash<>b.hash OR b.hash IS NULL",null)){
            while(c.moveToNext()){send.put(c.getString(0));size+=4+c.getLong(1);}
        }
        byte[] old=bytes("config","meta");
        JSONObject info=new JSONObject().put("base",prev).put("local",local).put("keys",send);
        if(old!=null)info.put("previous",new JSONObject(decode(old)));
        byte[] head=encode(info);
        javax.net.ssl.HttpsURLConnection con=link.connect("/sync",22000);
        try{
            con.setDoOutput(true);con.setFixedLengthStreamingMode(size+4+head.length);
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(con.getOutputStream()))){
                Link.write(out,head);
                for(int i=0;i<send.length();i++)Link.write(out,bytes("items",send.getString(i)));
            }
            link.check(con);
            try(DataInputStream in=new DataInputStream(new BufferedInputStream(con.getInputStream()))){
                JSONObject reply=new JSONObject(decode(Link.block(in)));
                JSONArray keys=reply.getJSONArray("keys"),gone=reply.getJSONArray("gone");
                JSONObject mine=new JSONObject(decode(bytes("items","meta:app")));
                if(old==null||gone.length()>0)backup(true);
                boolean changed=false;
                db.beginTransaction();
                try{
                    for(int i=0;i<gone.length();i++){change(gone.getString(i),null);changed=true;}
                    for(int i=0;i<keys.length();i++){
                        String k=keys.getString(i);byte[] v=Link.block(in);
                        if(k.equals("meta:app")){
                            JSONObject meta=new JSONObject(decode(v));
                            if(mine.has("settings"))meta.put("settings",mine.getJSONObject("settings"));
                            v=encode(meta);
                        }
                        if(!hash(v).equals(local.optString(k))){change(k,v);changed=true;}
                    }
                    db.execSQL("DELETE FROM baseline");db.execSQL("INSERT INTO baseline SELECT k,hash FROM items");
                    db.execSQL("INSERT OR REPLACE INTO config SELECT 'meta',v FROM items WHERE k='meta:app'");
                    db.setTransactionSuccessful();
                }finally{db.endTransaction();}
                int blocked=changed?link.applyMediaChanges(mine,new JSONObject(decode(bytes("items","meta:app")))):0;
                dirty=false;
                link.data.edit().putString("version",reply.optString("version")).apply();
                return new JSONObject().put("blocked",blocked).put("changed",changed).put("conflicts",reply.optInt("conflicts")).put("received",keys.length());
            }
        }finally{con.disconnect();}
    }
}
