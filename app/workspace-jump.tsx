'use client';

import {useEffect, useRef, useState} from 'react';
import {Search, type LucideIcon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from '@/components/ui/dialog';
import {Command, CommandEmpty, CommandInput, CommandItem, CommandList} from '@/components/ui/command';

export default function WorkspaceJump<K extends string>({items, onNavigate}: {
  items: {key: K; label: string; icon: LucideIcon}[];
  onNavigate: (key: K) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.altKey || event.repeat) return;
      if (document.documentElement.dataset.crmRest === 'locked' || document.querySelector('[role="dialog"]:not([hidden]):not([aria-hidden="true"]), [role="alertdialog"]:not([hidden])')) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <>
    <Button ref={trigger} type="button" variant="outline" className="workspace-jump" onClick={() => setOpen(true)} aria-label="CRM-Bereich suchen" aria-haspopup="dialog" aria-keyshortcuts="Meta+k Control+k">
      <Search/><span className="hidden lg:inline">Bereich suchen</span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="workspace-jump-dialog" onCloseAutoFocus={event => {event.preventDefault();trigger.current?.focus();}}>
        <DialogTitle>Bereich suchen</DialogTitle>
        <DialogDescription className="sr-only">Mit den Pfeiltasten auswählen und mit der Eingabetaste öffnen.</DialogDescription>
        <Command label="CRM-Navigation"><CommandInput placeholder="Bereich eingeben …"/><CommandList>
          <CommandEmpty>Kein passender Bereich.</CommandEmpty>
          {items.map(item => <CommandItem key={item.key} value={item.label+' '+item.key} onSelect={() => {setOpen(false);onNavigate(item.key);}}><item.icon/>{item.label}</CommandItem>)}
        </CommandList></Command>
      </DialogContent>
    </Dialog>
  </>;
}
