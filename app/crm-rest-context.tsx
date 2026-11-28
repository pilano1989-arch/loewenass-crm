"use client";
import {createContext, useContext} from 'react';
import SessionMenu from './session-menu';

type CrmRestControl = {lock: () => void; signOut: () => Promise<void>};
export const CrmRestContext = createContext<CrmRestControl | null>(null);

export function CrmSessionMenu() {
  const rest = useContext(CrmRestContext);
  if (!rest) return null;
  return <SessionMenu onRest={rest.lock} onSignOut={() => void rest.signOut()}/>;
}
