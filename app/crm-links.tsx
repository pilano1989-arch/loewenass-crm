"use client";

import {useEffect, useState,useMemo} from 'react';
import {ArrowUpRight, BriefcaseBusiness, Cloud, Eye, FolderOpen, GraduationCap, Link2, LoaderCircle, RefreshCw, Zap, type LucideIcon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {getSupabaseClient} from './supabase';
import ConsultingDocuments,{type ConsultingDocument} from './consulting-documents';

type PortalLink = {id: string; title: string; description: string; href: string};
export type PortalLinkGroup = {id: string; title: string; links: PortalLink[]};

class CrmLinksError extends Error {}

export default function CrmLinks({preparationOnly=false}:{preparationOnly?:boolean}={}) {
  const [groups, setGroups] = useState<PortalLinkGroup[]>([]);
  const [documents,setDocuments]=useState<ConsultingDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const client = await getSupabaseClient();
        const {data, error: sessionError} = await client.auth.getSession();
        if (sessionError || !data.session) throw new CrmLinksError('Bitte erneut anmelden.');
        const response = await fetch('/api/crm/links', {
          headers: {authorization: 'Bearer ' + data.session.access_token},
          cache: 'no-store', signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new CrmLinksError(body.error || 'Die Links konnten nicht geladen werden.');
        if (!Array.isArray(body.groups)) throw new CrmLinksError('Die Links konnten nicht geladen werden.');
        if (!controller.signal.aborted){setGroups(body.groups);setDocuments(Array.isArray(body.documents)?body.documents:[]);}
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof CrmLinksError ? failure.message : 'Die Links konnten gerade nicht geladen werden. Bitte erneut versuchen.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  return <CrmLinksView preparationOnly={preparationOnly} groups={groups} loading={loading} error={error} onRetry={() => setAttempt(value => value + 1)} documents={documents} />;
}

const icons: Record<string, LucideIcon> = {vo: BriefcaseBusiness, alpha: Zap, 'profina-cloud': Cloud, 'wk-cloud': FolderOpen, 'wk-linktree': Link2, lernwelt: GraduationCap};

export function CrmLinksView({groups, loading = false, error = '', onRetry,documents,preparationOnly=false}: {preparationOnly?:boolean;groups: PortalLinkGroup[]; loading?: boolean; error?: string; onRetry?: () => void;documents:ConsultingDocument[]}) {
  const [preview,setPreview]=useState<PortalLink|null>(null);
  const visibleDocuments=useMemo(()=>preparationOnly?documents.filter(doc=>doc.categoryId==='02'):documents,[documents,preparationOnly]);
  const advice=<ConsultingDocuments documents={visibleDocuments}/>;
  return <><div className="space-y-8">
    <div className="max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#2c4b73]">Löwen Assurance · CRM</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#092e5d]">{preparationOnly?'Unterlagen zur Ausarbeitung':'Deine Zugänge und Beratungsunterlagen.'}</h2>

    </div>
    {loading ? <p role="status" className="flex items-center gap-2 rounded-2xl bg-white p-6 text-sm text-[#526b82]"><LoaderCircle className="size-4 animate-spin"/>Links werden geladen …</p>
      : error ? <div role="alert" className="space-y-4 rounded-2xl border border-[#dfe8ed] bg-white p-6"><p className="text-sm text-[#526b82]">{error}</p><Button variant="outline" onClick={onRetry}><RefreshCw/>Erneut versuchen</Button></div>
      : preparationOnly ? advice : groups.map(group => <section key={group.id} aria-labelledby={'links-' + group.id} className="space-y-4">
        <h3 id={'links-' + group.id} className="text-sm font-bold uppercase tracking-[.12em] text-[#526b82]">{group.title}</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:gap-4">{group.links.map(link => {
          const Icon = icons[link.id] || Link2;
          return <article key={link.id} className="rounded-2xl border border-[#dfe8ed] bg-white p-5 shadow-[0_6px_24px_rgba(18,59,105,.04)]"><a href={link.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={link.title + ' (öffnet einen neuen Tab)'} className="group flex min-h-16 items-center gap-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2c4b73]">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#eef3f9] text-[#2c4b73]"><Icon className="size-5"/></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold leading-6 text-[#173b64]">{link.title}</span><span className="mt-1 block text-sm leading-6 text-[#718195]">{link.description}</span></span>
            <ArrowUpRight aria-hidden="true" className="size-5 shrink-0 text-[#8498a8] transition-colors group-hover:text-[#2c4b73]"/>
          </a><div className="mt-4 flex flex-wrap justify-end gap-2"><Button variant="outline" size="sm" onClick={()=>setPreview(link)} aria-label={link.title+' · Vorschau'}><Eye/>Vorschau</Button><Button variant="ghost" size="sm" asChild><a href={link.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><ArrowUpRight/>Öffnen</a></Button></div></article>;
        })}</div>
        {group.id==='collections'&&advice}
      </section>)}
  </div><Dialog open={Boolean(preview)} onOpenChange={open=>{if(!open)setPreview(null);}}><DialogContent className="sm:max-w-5xl"><DialogHeader><DialogTitle>{preview?.title} · Vorschau</DialogTitle><DialogDescription>Falls blockiert: im neuen Tab öffnen.</DialogDescription></DialogHeader>{preview&&<><iframe key={preview.id} src={preview.href} title={preview.title+' · Seitenvorschau'} className="h-[55dvh] w-full rounded-xl border border-[#dfe8ed] bg-[#f3f8fa]" referrerPolicy="no-referrer" sandbox="allow-scripts allow-forms allow-same-origin"/><DialogFooter><Button variant="outline" onClick={()=>setPreview(null)}>Schließen</Button><Button asChild><a href={preview.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><ArrowUpRight/>In neuem Tab öffnen</a></Button></DialogFooter></>}</DialogContent></Dialog></>;
}
