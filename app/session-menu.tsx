'use client';

import {LogOut, Moon, Power, UserRound} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from '@/components/ui/dropdown-menu';

type Props = {
  onRest: () => void;
  onSignOut: () => void;
  onProfile?: () => void;
  preview?: boolean;
  compact?: boolean;
};

export default function SessionMenu({onRest, onSignOut, onProfile, preview, compact}: Props) {
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="outline" className="session-switch" aria-label={onProfile ? 'Konto und Sitzung öffnen' : 'Sitzungsmenü öffnen'} title="Konto und Sitzung">
        <Power aria-hidden="true" />{!compact && <span className="hidden lg:inline">Sitzung</span>}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={8} className="session-options">
      {onProfile && <><DropdownMenuItem onSelect={onProfile}><UserRound/>Mein Profil</DropdownMenuItem><DropdownMenuSeparator/></>}
      <DropdownMenuItem onSelect={onRest}><Moon/>Ruhemodus</DropdownMenuItem>
      <DropdownMenuItem onSelect={onSignOut}><LogOut/>{preview ? 'Vorschau verlassen' : 'Abmelden'}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
