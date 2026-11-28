"use client";
import {createContext,useContext,useMemo,useState,type ReactNode} from 'react';

type JournalAccess={password:string;remember:(password:string)=>void;lock:()=>void};
export const JournalAccessContext=createContext<JournalAccess|null>(null);

// Memory only. AuthGate unmounts this scope on sign-out or user changes.
export function JournalAccessProvider({children}:{children:ReactNode}){
 const [password,setPassword]=useState('');
 const value=useMemo(()=>({password,remember:setPassword,lock:()=>setPassword('')}),[password]);
 return <JournalAccessContext.Provider value={value}>{children}</JournalAccessContext.Provider>;
}
export function useJournalAccess(){
 const access=useContext(JournalAccessContext);
 if(!access)throw Error('Journalzugriff muss im angemeldeten CRM bereitgestellt werden.');
 return access;
}
