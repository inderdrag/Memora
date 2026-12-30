const fs=require('fs'), esbuild=require('esbuild');
(async()=>{
 const ui=process.env.MEMORA_UI || 'app/ui';
 fs.mkdirSync(ui,{recursive:true});
 await require('./icon.cjs')();
 fs.copyFileSync('src/auditWorker.js',ui+'/auditWorker.js');
 fs.copyFileSync('src/scanWorker.js',ui+'/scanWorker.js');
 fs.copyFileSync('node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',ui+'/letterCore.js');
 for(const lang of ['rus','eng']){
   const file='node_modules/@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz';
   fs.writeFileSync(ui+'/'+lang+'.bin',require('zlib').gunzipSync(fs.readFileSync(file)));
 }
 fs.copyFileSync('Design/Memora-256.png',ui+'/Memora.png');
 fs.cpSync('node_modules/katex/dist/fonts',ui+'/fonts',{recursive:true});
 fs.copyFileSync('node_modules/katex/dist/katex.min.css',ui+'/katex.css');
 fs.copyFileSync('node_modules/highlight.js/styles/github-dark.min.css',ui+'/code.css');
 for(const set of ['latin','cyrillic','cyrillic-ext'])fs.copyFileSync('node_modules/@fontsource-variable/manrope/files/manrope-'+set+'-wght-normal.woff2',ui+'/fonts/manrope-'+set+'.woff2');
 const faceDir='node_modules/@fontsource-variable/literata/';
 const faces=fs.readFileSync(faceDir+'standard.css','utf8').replaceAll('./files/','./fonts/');
 for(const [,name] of faces.matchAll(/fonts\/(literata-[\w-]+\.woff2)/g)) fs.copyFileSync(faceDir+'files/'+name,ui+'/fonts/'+name);
 fs.writeFileSync(ui+'/literata.css',faces);
 for(const [name,source] of Object.entries({
   python:'@antonz/python-wasi/dist/python.wasm',
   quickjs:'@jitl/quickjs-wasmfile-release-asyncify/dist/emscripten-module.wasm',
   sqlite:'sql.js/dist/sql-wasm.wasm'
 }))fs.copyFileSync('node_modules/'+source,ui+'/'+name+'.wasm');
 for(const theme of ['day','dusk','night'])fs.copyFileSync('src/shore-'+theme+'.webp',ui+'/shore-'+theme+'.webp');
 fs.copyFileSync('src/lagoon.css',ui+'/lagoon.css');
 const notices=['CPython\n'+fs.readFileSync('src/python-LICENSE.txt','utf8')];
 for(const dep of [...Object.keys(require('./package.json').dependencies),...['@jitl/quickjs-wasmfile-release-asyncify','quickjs-emscripten-core','@lezer/common','@lezer/lr','@lezer/python','@lezer/javascript','@lezer/css','@codemirror/search','@codemirror/legacy-modes','@codemirror/lang-css','@codemirror/lang-html','@codemirror/language-data','style-mod','w3c-keyname','crelt','@marijn/find-cluster-break','@codemirror/lint','ts-interface-checker','@jridgewell/gen-mapping','lines-and-columns','pirates','mz']]){
   const file=['LICENSE','LICENSE.md','LICENSE.txt','LICENSE-MIT'].map(k=>'node_modules/'+dep+'/'+k).find(f=>fs.existsSync(f));
   if(file)notices.push(dep+'\n'+fs.readFileSync(file,'utf8'));
 }
 fs.writeFileSync(ui+'/editor-licenses.txt',[...new Set(notices)].join('\n\n'));
 esbuild.buildSync({entryPoints:['src/codeRunner.js'],bundle:true,external:['fs','path','crypto','module','os','util','url','node:*'],outfile:ui+'/codeRunner.js',target:'chrome110',charset:'utf8',define:{'import.meta.url':'self.location.href','process.env.NODE_ENV':'"production"'},legalComments:'eof'});
 const pdf='node_modules/pdfjs-dist/';
 for(const file of ['pdf','pdf.worker'])fs.copyFileSync(pdf+'build/'+file+'.min.mjs',ui+'/'+file+'.js');
 for(const folder of ['standard_fonts','cmaps','wasm'])fs.cpSync(pdf+folder,ui+'/'+folder,{recursive:true});
 esbuild.buildSync({entryPoints:['src/main.js'],bundle:true,external:['./pdf.js'],outfile:ui+'/main.js',target:'chrome110',charset:'utf8',legalComments:'eof'});
})().catch(err=>{console.error(err);process.exitCode=1});
