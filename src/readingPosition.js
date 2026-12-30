// Track a character on the first visible line rather than a device's pixel position.
function lines(root){
 const run=[],walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 let node;while(node=walker.nextNode())if(node.length)run.push(node);
 return run;
}
function rect(range,node,i){
 range.setStart(node,i);range.setEnd(node,i+1);
 return range.getBoundingClientRect();
}
export function lineAnchor(host,spreadLeft){
 const body=host.querySelector('.printBody');
 if(!body||!host.clientWidth||body.querySelector('img'))return;
 const view=body.parentElement.getBoundingClientRect();
 const top=Math.max(host.getBoundingClientRect().top,view.top);
 // Resolve the target spread even while its sliding animation is still running.
 const left=spreadLeft==null?view.left:body.getBoundingClientRect().left+spreadLeft;
 const range=new Range();
 let count=0;
 for(const node of lines(body)){
   const ahead=i=>{
     const r=rect(range,node,i);
     return r.right>left+.5&&r.bottom>top+3;
   };
   if(ahead(node.length-1)){
     let low=0,high=node.length-1;
     while(low<high){const mid=(low+high)>>1;if(ahead(mid))high=mid;else low=mid+1}
     return count+low;
   }
   count+=node.length;
 }
}
export function locateLine(root,index){
 if(!(index>0))return;
 const body=root.querySelector('.printBody');if(!body)return;
 for(const node of lines(body)){
   if(index<node.length){
     const r=rect(new Range(),node,index),origin=body.getBoundingClientRect();
     return {x:r.left-origin.left,y:r.top-origin.top};
   }
   index-=node.length;
 }
}
