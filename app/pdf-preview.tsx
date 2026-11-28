"use client";
import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist';
import {ChevronLeft,ChevronRight,LoaderCircle,Minus,Plus} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {PDFJS_VERSION} from '../lib/pdf-preview-config.mjs';

export default function PdfPreview({bytes,title}:{bytes:Uint8Array;title:string}){
 const container=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(1),[zoom,setZoom]=useState(1),[width,setWidth]=useState(600),[loading,setLoading]=useState(true),[error,setError]=useState(''),[text,setText]=useState('');
 useEffect(()=>{
  const element=container.current;if(!element)return;
  const observer=new ResizeObserver(entries=>setWidth(Math.max(200,entries[0].contentRect.width-32)));observer.observe(element);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  let active=true,task:ReturnType<(typeof import('pdfjs-dist'))['getDocument']>|undefined;
  setPdf(null);setPage(1);setLoading(true);setError('');
  void (async()=>{
   try{
    // Load the browser engine only in the browser. A bundled import also puts
    // PDF.js (including browser-only globals) into the server/Worker graph.
    const base='/pdfjs/'+PDFJS_VERSION+'/',engineUrl=base+'pdf.min.mjs';
    const engine=await import(/* @vite-ignore */ engineUrl) as typeof import('pdfjs-dist');if(!active)return;
    if(engine.version!==PDFJS_VERSION)throw Error('PDF preview version mismatch.');
    engine.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs';
    task=engine.getDocument({data:new Uint8Array(bytes),cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/',disableWorkerRendering:true});
    const document=await task.promise;if(active)setPdf(document);else await task.destroy();
   }catch{if(active){setError('Die PDF-Vorschau konnte nicht geladen werden. Du kannst die Datei weiterhin herunterladen.');setLoading(false);}}
  })();
  return()=>{active=false;void task?.destroy().catch(()=>{});};
 },[bytes]);
 useEffect(()=>{
  if(!pdf||!canvas.current)return;
  let active=true,render:RenderTask|undefined;
  setLoading(true);setError('');
  void (async()=>{
   try{
    const source=await pdf.getPage(page);if(!active||!canvas.current)return;
    const target=canvas.current,base=source.getViewport({scale:1}),scale=Math.min(width/base.width,1.5)*zoom,pixelRatio=Math.min(window.devicePixelRatio||1,2),viewport=source.getViewport({scale});
    target.width=Math.ceil(viewport.width*pixelRatio);target.height=Math.ceil(viewport.height*pixelRatio);target.style.width=Math.ceil(viewport.width)+'px';target.style.height=Math.ceil(viewport.height)+'px';
    render=source.render({canvas:target,viewport,transform:pixelRatio===1?undefined:[pixelRatio,0,0,pixelRatio,0,0],annotationMode:1});
    await render.promise;const content=await source.getTextContent();
    if(active){setText(content.items.map(item=>'str' in item?item.str:'').join(' '));setLoading(false);}
   }catch(failure){if(active&&(failure as Error)?.name!=='RenderingCancelledException'){setError('Diese Seite konnte nicht dargestellt werden. Bitte die PDF herunterladen.');setLoading(false);}}
  })();
  return()=>{active=false;render?.cancel();};
 },[pdf,page,zoom,width]);
 return <section aria-label="PDF-Vorschau" className="min-w-0 overflow-hidden rounded-xl border border-[#dfe8ed] bg-[#eef3f6]">
  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dfe8ed] bg-white px-3 py-2"><div className="flex items-center gap-2"><Button variant="ghost" size="icon" aria-label="Vorherige PDF-Seite" disabled={!pdf||page<=1||loading} onClick={()=>setPage(page-1)}><ChevronLeft/></Button><span aria-live="polite" className="text-sm tabular-nums">Seite {page} von {pdf?.numPages||'…'}</span><Button variant="ghost" size="icon" aria-label="Nächste PDF-Seite" disabled={!pdf||page>=pdf.numPages||loading} onClick={()=>setPage(page+1)}><ChevronRight/></Button></div><div className="flex items-center gap-1"><Button variant="ghost" size="icon" aria-label="PDF verkleinern" disabled={loading||zoom<=.5} onClick={()=>setZoom(Math.max(.5,zoom-.25))}><Minus/></Button><span className="min-w-12 text-center text-xs tabular-nums">{Math.round(zoom*100)} %</span><Button variant="ghost" size="icon" aria-label="PDF vergrößern" disabled={loading||zoom>=2} onClick={()=>setZoom(Math.min(2,zoom+.25))}><Plus/></Button></div></div>
  <div ref={container} className="relative h-[60dvh] overflow-auto p-4"><div className="mx-auto w-max max-w-none">{loading&&<p role="status" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 bg-[#eef3f6]/80 text-sm text-[#294259]"><LoaderCircle className="size-4 animate-spin"/>PDF wird dargestellt …</p>}{error&&<p role="alert" className="absolute inset-x-4 top-4 z-20 rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}<canvas ref={canvas} role="img" aria-label={title+' · Seite '+page} className={'bg-white shadow-md '+(loading||error?'invisible':'')}/><p className="sr-only">{text}</p></div></div>
 </section>;
}
