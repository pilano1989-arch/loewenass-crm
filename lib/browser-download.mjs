// Keep the URL alive until the caller no longer offers the visible download link.
export function prepareBrowserDownload(blob){
 if(!(blob instanceof Blob)||blob.size===0)throw new Error('Die Datei wurde nicht vollständig empfangen.');
 const url=URL.createObjectURL(blob);
 const name=blob.downloadName||'Ihre persönlichen Unterlagen.zip';
 let disposed=false;
 return {url,name,dispose(){if(!disposed){URL.revokeObjectURL(url);disposed=true;}}};
}
export function startBrowserDownload(file){
 const a=document.createElement('a');
 a.href=file.url;a.download=file.name;a.rel='noopener';a.style.display='none';
 // Safari must receive a connected anchor, rather than clicking a detached node.
 document.body.appendChild(a);
 try{a.click();}finally{setTimeout(()=>a.remove(),1000);}
}
