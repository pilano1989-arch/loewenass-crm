'use client';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import type {AppProfile} from './auth-gate';
import CrmWorkflow from './crm-workflow';
import OnboardingMaterials from './crm-onboarding-materials';
export default function CrmOnboarding({profile}:{profile:AppProfile}){
 const [view,setView]=useState<'cases'|'materials'>(()=>typeof window!=='undefined'&&new URLSearchParams(location.search).get('onboardingView')==='materials'?'materials':'cases');
 function choose(next:'cases'|'materials'){setView(next);const url=new URL(location.href);if(next==='materials')url.searchParams.set('onboardingView','materials');else url.searchParams.delete('onboardingView');history.replaceState(null,'',url);}
 return <div className="space-y-5"><nav aria-label="Onboarding-Bereiche" className="flex flex-wrap gap-2"><Button variant={view==='cases'?'default':'outline'} aria-pressed={view==='cases'} onClick={()=>choose('cases')}>Bewerber & Einarbeitung</Button><Button variant={view==='materials'?'default':'outline'} aria-pressed={view==='materials'} onClick={()=>choose('materials')}>Akquise & Gesprächsführung</Button></nav><div hidden={view!=='cases'}><CrmWorkflow profile={profile} kind="onboarding"/></div><div hidden={view!=='materials'}><OnboardingMaterials profile={profile}/></div></div>;
}
