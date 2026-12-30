// Read books as data only. Never insert an archive's markup, CSS or links in the WebView.
import {unzipSync} from 'fflate';

const MiB=1024*1024;
const all=(node,tag)=>Array.from(node?.getElementsByTagNameNS('*',tag)||[]);
const first=(node,tag)=>node?.getElementsByTagNameNS('*',tag)[0];
const value=(node,tag)=>first(node,tag)?.textContent.trim()||'';
const href=node=>node?.getAttribute('href')||node?.getAttributeNS('http://www.w3.org/1999/xlink','href');
const missing=()=>{throw Error('Не удалось прочитать все части книги. Выберите другое, полное издание.')};
const mime=b=>b?.[0]===255&&b[1]===216?'image/jpeg':b?.[0]===137&&b[1]===80?'image/png':
  b?.[0]===71&&b[1]===73?'image/gif':b?.[0]===82&&b[1]===73?'image/webp':
  b?.[4]===102&&b[5]===116?'image/avif':'';
const image=b=>b&&mime(b)?new Blob([b],{type:mime(b)}):null;
export function decodeBytes(str){
  const raw=atob(str),out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
function decode(b){
  if(!b?.length)missing();
  const charset=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
  try{return new TextDecoder(charset,{fatal:true}).decode(b)}
  catch{return new TextDecoder('windows-1251').decode(b)}
}
function xml(bytes){
  const source=decode(bytes);
  if(/<!ENTITY\s/i.test(source))missing();
  const clean=source.replace(/&(nbsp|mdash|ndash|laquo|raquo|hellip|shy|copy|ldquo|rdquo|rsquo|lsquo|emsp|ensp|thinsp);/g,(_,name)=>({
    nbsp:'\u00a0',mdash:'—',ndash:'–',laquo:'«',raquo:'»',hellip:'…',shy:'\u00ad',copy:'©',ldquo:'“',rdquo:'”',rsquo:'’',lsquo:'‘',emsp:'\u2003',ensp:'\u2002',thinsp:'\u2009'
  }[name]));
  const doc=new DOMParser().parseFromString(clean,'application/xml');
  if(first(doc,'parsererror'))missing();
  return doc;
}
// Bounded pages keep both layout cost and page numbers independent of font size or device.
function flow(){
  let current=[],size=0,buffer='',start='',end='';
  const pages=[];
  function finish(){if(current.length)pages.push(current);current=[];size=0}
  function add(text,kind='p'){
    if(!text.trim())return;
    if(start.length<14000)start+=text.slice(0,14000)+'\n';
    end=(end+text+'\n').slice(-14000);
    while(text){
      if(size>=3000||size>1800&&text.length+size>3400)finish();
      let n=Math.min(text.length,3400-size);
      if(n<text.length){
        const space=text.lastIndexOf(' ',n-1);
        if(space>n*.65)n=space+1;
        if(/[\ud800-\udbff]/.test(text[n-1]))n--;
      }
      current.push({kind,text:text.slice(0,n)});size+=n+2;text=text.slice(n);
      if(text)finish();
    }
  }
  function content(root,picture){
    let kind='p';
    function flush(){
      if(buffer)add(kind==='pre'?buffer:buffer.replace(/[ \t\r\f]+/g,' ').replace(/ *\n */g,'\n').trim(),kind);
      buffer='';
    }
    function visit(node){
      if(node.nodeType===3||node.nodeType===4){buffer+=kind==='pre'?node.nodeValue:node.nodeValue.replace(/\s+/g,' ');return}
      if(node.nodeType!==1)return;
      const tag=node.localName.toLowerCase();
      if(['script','style','head','iframe','object','binary','template'].includes(tag))return;
      if(tag==='img'||tag==='image'){
        flush();
        const src=node.getAttribute('src')||href(node);
        const pic=src&&picture(src);
        if(pic){current.push({kind:'img',pic});size+=1100;if(size>=3000)finish()}
        else if(node.getAttribute('alt'))add(node.getAttribute('alt'));
        else if(src)missing();
        return;
      }
      if(tag==='br'){buffer+='\n';return}
      const block=/^(body|div|section|article|header|footer|title|subtitle|epigraph|poem|stanza|v|p|h[1-6]|pre|blockquote|li|tr|table|figure|figcaption|text-author|aside|nav|date|address|hr|empty-line)$/.test(tag);
      const old=kind;
      if(block)flush();
      if(/^(h[1-6]|title|subtitle)$/.test(tag))kind='h3';
      if(tag==='pre')kind='pre';
      for(const child of node.childNodes)visit(child);
      if(tag==='td'||tag==='th')buffer+='    ';
      if(block){flush();kind=old}
    }
    visit(root);flush();finish();
  }
  function result(meta){
    finish();
    if(!pages.length)missing();
    return {...meta,pages,start:start.slice(0,14000).trim(),end:end.trim()};
  }
  return {add,content,result};
}
function fictionBook(data,reader){
  const doc=xml(data),info=first(doc,'title-info');
  if(doc.documentElement.localName!=='FictionBook')missing();
  const binaries=new Map(all(doc,'binary').map(n=>['#'+n.id,n]));
  const picture=id=>{
    const item=binaries.get(id);
    if(!item)return null;
    if(item instanceof Blob)return item;
    const blob=image(decodeBytes(item.textContent));
    binaries.set(id,blob);return blob;
  };
  const author=all(info,'author').map(a=>['first-name','middle-name','last-name'].map(t=>value(a,t)).filter(Boolean).join(' ')||value(a,'nickname')).join(', ');
  const cover=picture(href(first(first(info,'coverpage'),'image')));
  for(const body of all(doc,'body'))reader.content(body,picture);
  return reader.result({author,title:value(info,'book-title'),cover});
}
function epub(data,reader){
  let total=0,entries=0;
  const files=unzipSync(data,{filter:f=>{
    if(++entries>12000||(total+=f.originalSize)>128*MiB||f.originalSize>32*MiB)throw Error('EPUB слишком большой для распаковки. Выберите PDF или FB2.');
    return !f.name.endsWith('/')&&!/\.(woff2?|otf|ttf|css|js|mp3|mp4)$/i.test(f.name);
  }});
  function resolve(path,from=''){
    if(!path||/^([a-z]+:|\/\/)/i.test(path))missing();
    const url=new URL(path,'https://archive.invalid/'+from);
    if(url.origin!=='https://archive.invalid')missing();
    const raw=url.pathname.slice(1);
    return Object.hasOwn(files,raw)?raw:decodeURIComponent(raw);
  }
  const main=resolve(first(xml(files['META-INF/container.xml']),'rootfile')?.getAttribute('full-path'));
  const opf=xml(files[main]),meta=first(opf,'metadata'),spine=first(opf,'spine');
  const items=new Map(all(first(opf,'manifest'),'item').map(n=>[n.id,n]));
  const coverId=all(meta,'meta').find(n=>n.getAttribute('name')==='cover')?.getAttribute('content');
  const jacket=[...items.values()].find(n=>n.getAttribute('properties')?.split(/\s+/).includes('cover-image'))||items.get(coverId);
  let cover=jacket&&image(files[resolve(href(jacket),main)]);
  const pics=new Map();
  for(const ref of all(spine,'itemref')){
    const item=items.get(ref.getAttribute('idref'));
    if(!item)missing();
    const file=resolve(href(item),main),chapter=xml(files[file]);
    const body=first(chapter,'body');
    if(!body)missing();
    reader.content(body,src=>{
      const key=resolve(src,file);
      if(!pics.has(key))pics.set(key,image(files[key]));
      const pic=pics.get(key);
      if(!cover&&pic)cover=pic;
      return pic;
    });
  }
  return reader.result({author:all(meta,'creator').map(n=>n.textContent.trim()).join(', '),title:value(meta,'title'),cover});
}
export function unboxFb2(bytes){
  let files,found=0;
  try{
    files=Object.values(unzipSync(bytes,{filter:f=>{
      if(!/\.fb2$/i.test(f.name))return false;
      if(++found>1||f.originalSize>48*MiB)throw Error();
      return true;
    }}));
  }catch{throw Error('Не удалось открыть архив. Выберите распакованный FB2.')}
  if(files.length!==1)throw Error('Выберите архив с одной книгой FB2 или распакуйте его.');
  return files[0];
}
export function readText(data,format){
  const reader=flow();
  if(format==='txt'){
    const source=decode(data);
    if(source.includes('\0'))throw Error('Этот файл не похож на текстовую книгу.');
    for(const line of source.split(/\r+\n|\r|\n/))reader.add(line);
    return reader.result({});
  }
  if(format==='fb2')return fictionBook(data,reader);
  if(format==='epub')return epub(data,reader);
  missing();
}
