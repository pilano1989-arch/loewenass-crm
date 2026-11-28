"use client";
import CustomerHomeShortcut from './customer-home-shortcut';
import AdvisorProfile from './advisor-profile';
import CrmSaveStatus from './crm-save-status';

import CustomerWelcome from './customer-welcome';
import {customerWelcomeRequest} from './customer-welcome-api';
import ContractDocumentNotifications,{ContractDocumentNoticeProvider} from './contract-document-notifications';
import CustomerAppShell from './customer-app-shell';
import AvdCalculator from './avd-calculator';
import RetirementCalculator from './retirement-calculator';
import CustomerBudget,{CustomerBudgetSnapshot} from './customer-budget';
import CustomerGoalHome from './customer-goal-home';
import CustomerAppFrame from './customer-app-frame';
import DeletedCustomers from "./deleted-customers";
import CrmConfiguration from "./crm-configuration";
import ProcessOutline from "./process-outline";
import CrmTeam from "./crm-team";
import CrmHandovers from "./crm-handovers";
import CrmTeamKeys from "./crm-team-keys";
import CrmHeadquarter from "./crm-headquarter";
import CrmOrders from "./crm-orders";
import CrmPayouts from "./crm-payouts";
import CrmLearning from "./crm-learning";
import CrmWorkdesk from "./crm-workdesk";
import CrmAbsence from "./crm-absence";
import {useCrmSidebarWidth,CrmSidebarSizer} from "./crm-sidebar-resize";
import CrmIntegrations from "./crm-integrations";
import CrmQuality from "./crm-quality";
import CrmOnboarding from "./crm-onboarding";
import CrmCustomers from "./crm-customers";
import {mayLeaveCustomer} from "./crm-customer-drafts";
import {WorkflowNotificationButton} from "./crm-workflow-quality";
import CrmLinks from "./crm-links";
import {CrmSessionMenu} from './crm-rest-context';
import WorkspaceJump from './workspace-jump';
import BrandBanner from './brand-banner';
import {rememberCustomerPause} from './customer-pause';
import {JournalAccessProvider} from "./journal-access";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Image from "next/image";
import {
  BriefcaseBusiness,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  FileCheck2,
  Files,
  Home,
  Gift,
  Info,
  KeyRound,
  Link2,
  LineChart,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MessageCircle,
  PenLine,
  Phone,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Target,
  UsersRound,
  UserCog,
  Network,
  UserRound,
  UserRoundCheck,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import AuthGate, { type AppProfile } from "./auth-gate";
import { CustomerAccountDeletion, DeletionManagement } from "./account-deletion";
import { useAssignedAdvisor } from "./assigned-advisor";
import ChatCenter, { ChatNotificationButton } from "./chat-center";
import { CustomerContracts, CustomerManagement, StaffManagement } from "./customer-data";
import { CustomerGoals, CustomerMasterData } from "./customer-master-data";
import InstallApp from "./install-app";
import Investments from "./investments";
import LegalLinks from "./legal-links";
import OperationsLog, {type OperationsEntry} from "./operations-log";
import VpRevenue from "./crm-vp-revenue";
import CrmCommunications from "./crm-communications";
import {NewsletterPreferences,NewsletterRegistrationRequest} from "./customer-newsletter";
import { CustomerAccountSettings } from "./account-settings";
import Referrals from "./referrals";
import { getSupabaseClient } from "./supabase";
import { recordClientActivity } from "./audit-client";

type PageKey = "retirement" | "avd" | "absence" | "welcome" | "budget" | "budget-plus" | "freedom" | "workdesk" | "dashboard" | "messages" | "contracts" | "investment" | "mandates" | "appointments" | "masterdata" | "goals" | "privacy" | "customers" | "referrals" | "archive"
  | "vp-revenue" | "payouts" | "partner-exit" | "configuration" | "process-tree" | "orders" | "deletions" | "staff" | "operations" | "team" | "team-messages" | "team-keys" | "headquarter" | "integrations" | "quality" | "links" | "pipeline" | "onboarding";
type IconType = typeof Home;

type MandateRow = {
  id: string;
  status: "draft" | "signed" | "revoked";
  signed_at: string | null;
  signed_pdf_path: string | null;
  created_at: string;
};

const customerNavigation: Array<{ key: PageKey; label: string; icon: IconType }> = [
  { key: "dashboard", label: "Übersicht", icon: Home },
  { key: "welcome", label: "App einrichten", icon: Home },
  { key: "messages", label: "Nachrichten", icon: MessageCircle },
  { key: "contracts", label: "Verträge", icon: Files },
  { key: "investment", label: "Meine Investments", icon: LineChart },
  { key: "retirement", label: "Altersvorsorgerechner", icon: LineChart },
  { key: "avd", label: "Altersvorsorgedepot", icon: LineChart },
  { key: "budget", label: "Monatsbudget", icon: Target },
  { key: "budget-plus", label: "Budget Plus", icon: Target },
  { key: "freedom", label: "Finanzielle Freiheit", icon: LineChart },
  { key: "mandates", label: "Maklermandat", icon: PenLine },
  { key: "appointments", label: "Termine & Kontakt", icon: CalendarDays },
  { key: "masterdata", label: "Stammdaten", icon: UserRound },
  { key: "goals", label: "Ziele", icon: Target },
  { key: "referrals", label: "Empfehlen & Prämien", icon: Gift },
  { key: "privacy", label: "Konto & Datenschutz", icon: ShieldAlert },
];

const adminNavigation: Array<{ key: PageKey; label: string; icon: IconType }> = [
  { key: "partner-exit", label: "Partner-Exit", icon: UserRoundCheck },
  { key: "customers", label: "Kunden", icon: UsersRound },
  { key: "messages", label: "Kundennachrichten", icon: MessageCircle },
  { key: "process-tree", label: "Prozessbaum", icon: Network },
  { key: "configuration", label: "Vorlagen & Prozesse", icon: UserCog },
  { key: "team-keys", label: "Schlüsselverwaltung", icon: KeyRound },
  { key: "headquarter", label: "Head Quarter", icon: Building2 },
  { key: "orders", label: "Bestellungen", icon: ShoppingBag },
  { key: "investment", label: "Fondsverwaltung", icon: LineChart },
  { key: "referrals", label: "Empfehlungen & Prämien", icon: Gift },
  { key: "deletions", label: "Löschanträge", icon: ShieldAlert },
  { key: "archive", label: "Gelöschte Kunden", icon: ShieldAlert },
];

const adminOnlyNavigation: Array<{ key: PageKey; label: string; icon: IconType }> = [
  { key: "staff", label: "Mitarbeiter & Zugänge", icon: UserCog },
  { key: "operations", label: "Betriebstagebuch", icon: ClipboardList },
];

const teamNavigation: Array<{ key: PageKey; label: string; icon: IconType }> = [
  {key:"payouts",label:"Auszahlung",icon:CalendarDays},
  { key: "absence", label: "Abwesenheit", icon: CalendarDays },
  { key: "team", label: "Teamübersicht", icon: UsersRound },
  { key: "onboarding", label: "Partner-Onboarding", icon: UserRoundCheck },
  { key: "team-messages", label: "Teamnachrichten", icon: MessageCircle },
];

const advisorNavigation: Array<{ key: PageKey; label: string; icon: IconType }> = [
  { key: "customers", label: "Meine Kunden", icon: UsersRound },
  { key: "messages", label: "Kundennachrichten", icon: MessageCircle },
];

const internalLinksNavigation = {key: "links" as PageKey, label: "Links", icon: Link2};

export default function HomePage() {
  return <AuthGate>{({ profile, signOut }) => profile.role === 'admin' ? <JournalAccessProvider key={profile.id}><CustomerPortal profile={profile} signOut={signOut} /></JournalAccessProvider> : <CustomerPortal profile={profile} signOut={signOut} />}</AuthGate>;
}

function CustomerPortal({ profile, signOut }: { profile: AppProfile; signOut: () => Promise<void> }) {
  const sidebarSize=useCrmSidebarWidth(profile.id);
  const staff = isStaff(profile.role);
  const advisor = profile.role === "advisor";
  const internalUser = staff || advisor;
  const defaultPage: PageKey = internalUser ? "workdesk" : "dashboard";
  const navigation = advisor
    ? [{key:"workdesk" as PageKey,label:"Start",icon:Home}, ...advisorNavigation, {key:"orders" as PageKey,label:"Bestellungen",icon:ShoppingBag}, internalLinksNavigation, ...teamNavigation, { key: "integrations" as PageKey, label: "Anbindungen", icon: ExternalLink }]
    : staff
    ? [{key:"workdesk" as PageKey,label:"Start",icon:Home}, ...adminNavigation, ...(profile.role==="admin"?[{key:"vp-revenue" as PageKey,label:"VP-Umsätze",icon:LineChart}]:[]), { key: "quality" as PageKey, label: "Qualitätssicherung", icon: ShieldCheck }, internalLinksNavigation, ...teamNavigation.map(item=>item.key==="team-messages"?{...item,label:"Nachrichten & Newsletter"}:item), { key: "integrations" as PageKey, label: "Anbindungen", icon: ExternalLink }, ...adminOnlyNavigation.filter(item=>item.key!=="operations"||profile.role==="admin")]
    : customerNavigation;
  const pageStorageKey = `loewenass-active-page:${profile.id}`;
  const [qualitySource,setQualitySource]=useState<OperationsEntry|null>(null);
  const [learningOpen,setLearningOpen]=useState(false);
  const [advisorProfileOpen,setAdvisorProfileOpen]=useState(false);
  const [activePage, setActivePage] = useState<PageKey>(() => {
    if (typeof window === "undefined") return defaultPage;
    const rawPage=new URLSearchParams(window.location.search).get("page");const requestedPage=(rawPage==="team"&&['admin','backoffice'].includes(profile.role)&&new URLSearchParams(window.location.search).get('teamTab')==='handovers'?'partner-exit':rawPage==="documents"?"contracts":rawPage==="pipeline"?"customers":rawPage==="quality"&&new URLSearchParams(window.location.search).get("qualityView")==="documents"?"configuration":rawPage) as PageKey|null;
    if (requestedPage && navigation.some((item) => item.key === requestedPage)) return requestedPage;
    const savedPage = window.localStorage.getItem(pageStorageKey) as PageKey | null;
    return savedPage && navigation.some((item) => item.key === savedPage) ? savedPage : defaultPage;
  });
  useEffect(()=>{if(internalUser||new URLSearchParams(location.search).has('page'))return;let active=true;void customerWelcomeRequest('status').then(s=>{if(active&&s.should_start){setActivePage('welcome');const u=new URL(location.href);u.searchParams.set('page','welcome');history.replaceState({},'',u);}}).catch(()=>{});return()=>{active=false;};},[internalUser]);
  const title = navigation.find((item) => item.key === activePage)?.label;
  const displayName = profile.full_name?.trim() || profile.email;
  const initials = initialsFor(displayName);

  useEffect(() => {
    window.localStorage.setItem(pageStorageKey, activePage);
  }, [activePage, pageStorageKey]);

  const navigate = (page: PageKey, params:Record<string,string>={}) => {
    if(!mayLeaveCustomer())return false;
    setActivePage(page);
    const url = new URL(window.location.href);
    url.searchParams.set("page", page);
    url.searchParams.delete("customer");
    url.searchParams.delete("request");
    url.searchParams.delete("tab");
    for(const key of ["exitStep","absenceAdvisor","absenceYear","customer","case","applicant","action","qualityView","iso","q","order","newOrder","onboardingOrder","onboardingStep","handover","newApplicant","member","teamTab","configurationView","processOrigin","contract","newDocuments","generalDocuments","documentCategory"])url.searchParams.delete(key);
    for(const [key,value] of Object.entries(params))if(value)url.searchParams.set(key,value);
    if(internalUser)window.history.replaceState({}, "", url);else{window.history.pushState({}, "", url);window.scrollTo({top:0});}
    return true;
  };

  useEffect(()=>{if(internalUser)return;const back=()=>{if(!mayLeaveCustomer()){const u=new URL(location.href);u.searchParams.set('page',activePage);history.pushState({},'',u);return;}const p=new URLSearchParams(location.search).get('page') as PageKey;if(customerNavigation.some(i=>i.key===p))setActivePage(p);else setActivePage('dashboard');};window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back);},[internalUser,activePage]);

  const openCustomer = (customerId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("page", "customers");
    url.searchParams.set("customer", customerId);
    url.searchParams.set("tab", "profile");
    url.searchParams.delete("request");
    window.history.replaceState({}, "", url);
    setActivePage("customers");
  };

  if(!internalUser)return <ContractDocumentNoticeProvider><CustomerAppShell title={title||'Start'} activePage={activePage} initials={initials} onNavigate={page=>navigate(page as PageKey)} onPause={()=>{rememberCustomerPause(profile.id,activePage);return signOut();}} signOut={signOut} notifications={<><ContractDocumentNotifications onOpen={contract=>{navigate('contracts',contract?{contract}:{generalDocuments:'1'});window.dispatchEvent(new Event('la-contract-open'));}}/><ChatNotificationButton active={activePage==='messages'} onOpen={()=>navigate('messages')}/></>} footer={<div className="flex flex-wrap items-center justify-between gap-3"><span>© 2026 Löwen Assurance GmbH</span><LegalLinks/></div>}>
    <NewsletterRegistrationRequest/>
    {activePage==='dashboard'&&<Dashboard profile={profile} navigate={navigate}/>}
    {activePage==='welcome'&&<CustomerWelcome profile={profile} onFinish={()=>navigate('dashboard')}/>}
    {['budget','budget-plus','freedom'].includes(activePage)&&<CustomerBudget key={profile.id} customerId={profile.id} view={activePage} onContact={()=>navigate('appointments')} onView={page=>navigate(page as PageKey)}/>}
    {activePage==='messages'&&<ChatCenter profile={profile}/>}
    {activePage==='contracts'&&<CustomerContracts profile={profile}/>}
    {activePage==='investment'&&<Investments profile={profile}/>}
    {activePage==='retirement'&&<RetirementCalculator key={profile.id} customerId={profile.id} onContact={()=>navigate('appointments')}/>}
    {activePage==='avd'&&<AvdCalculator key={profile.id} profile={profile}/>}
    {activePage==='mandates'&&<Mandates/>}
    {activePage==='appointments'&&<Appointments/>}
    {activePage==='masterdata'&&<CustomerMasterData profile={profile} standalone/>}
    {activePage==='goals'&&<CustomerGoals profile={profile} standalone/>}
    {activePage==='privacy'&&<div className="space-y-9"><CustomerAccountSettings profile={profile}/><NewsletterPreferences/><CustomerAccountDeletion profile={profile} navigate={navigate}/></div>}
    {activePage==='referrals'&&<Referrals profile={profile}/>}
    <Toaster position="top-right" richColors/>
  </CustomerAppShell></ContractDocumentNoticeProvider>;

  return (
    <SidebarProvider style={internalUser?sidebarSize.style:undefined} className={internalUser&&sidebarSize.dragging?"crm-sidebar-resizing":undefined}>
      <Sidebar className="border-r-0 bg-[#092e5d] text-white" collapsible="offcanvas">
        <SidebarHeader className="crm-brand-header">
          <button className="crm-brand-home crm-nav-item rounded-lg" onClick={() => navigate(defaultPage)} aria-label={internalUser ? "Zum CRM-Start" : "Zur Übersicht"}>
            <Image unoptimized src={internalUser ? "/loewenass-icon-negativ.png" : "/loewenass-logo-negativ.png"} width={internalUser ? 100 : 520} height={internalUser ? 100 : 264} priority alt={internalUser ? "Löwen Assurance Bildmarke" : "LöwenAss – Dein Konzeptmakler im Rheinland"} className={internalUser ? "size-12 object-contain" : "sidebar-logo"} />
            {internalUser&&<span>Löwen Assurance<small>Team-Workspace</small></span>}
          </button>
        </SidebarHeader>
        <SidebarContent className="px-3">
          {internalUser ? <>
            {[{label:'Start',keys:['workdesk']},{label:'Kunden',keys:['customers']},{label:'Kommunikation',keys:['messages']},{label:'Qualitätssicherung',keys:['quality']},{label:'Abwesenheit',keys:['absence']},{label:'Team',keys:['team','vp-revenue','onboarding']},{label:'Auszahlung',keys:['payouts']},{label:'Partner-Exit',keys:['partner-exit']},{label:'Verwaltung',keys:['process-tree','configuration','team-keys','headquarter','orders','staff','investment','referrals','deletions','archive','links','integrations']}].map(group=>{
              const items=navigation.filter(item=>group.keys.includes(item.key));
              if(!items.length)return null;
              if(items.length===1&&['Start','Kunden','Kommunikation','Qualitätssicherung','Abwesenheit','Auszahlung','Partner-Exit'].includes(group.label))return <SidebarGroup key={group.label}><SidebarMenu><SidebarMenuItem><PortalNavigationButton item={{...items[0],label:group.label}} active={activePage===items[0].key} onNavigate={navigate}/></SidebarMenuItem></SidebarMenu></SidebarGroup>;
              return <details key={group.label} className="group rounded-xl px-2 py-1" open={items.some(item=>item.key===activePage)}><summary className="crm-nav-item cursor-pointer rounded-lg px-3 py-3 text-sm font-semibold">{group.label}</summary><SidebarMenu className="ml-2 border-l border-white/15 pl-2">{items.map(item=><SidebarMenuItem key={item.key}><PortalNavigationButton item={item} active={activePage===item.key} onNavigate={navigate}/></SidebarMenuItem>)}</SidebarMenu></details>;
            })}
          </> : <SidebarGroup><SidebarGroupLabel className="px-3 text-xs uppercase tracking-[0.16em] text-white/45">Mein Bereich</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>{navigation.map(item=><SidebarMenuItem key={item.key}><PortalNavigationButton item={item} active={activePage===item.key} onNavigate={navigate}/></SidebarMenuItem>)}</SidebarMenu></SidebarGroupContent></SidebarGroup>}
        </SidebarContent>
        <SidebarFooter className="p-3">
          {internalUser&&<Button variant="ghost" className="crm-nav-item mb-1 w-full justify-start" onClick={()=>setLearningOpen(true)}><BookOpen className="size-4"/>CRM-Einstieg & Hilfe</Button>}
          {profile.role === "admin" && (
            <SidebarMenu className="mb-2">
              <SidebarMenuItem>
                <PortalNavigationButton
                  item={{ key: "operations", label: "Betriebstagebuch", icon: ClipboardList }}
                  active={activePage === "operations"}
                  onNavigate={navigate}
                  protectedArea
                />
              </SidebarMenuItem>
            </SidebarMenu>
          )}
          <div className="rounded-2xl bg-white/8 p-3">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-full bg-white/12 text-sm font-bold">{initials}</span>
              <div className="min-w-0 flex-1">
                <button type="button" className="crm-nav-item block w-full truncate rounded text-left text-sm font-semibold" aria-label="Eigenes Beraterprofil und Foto bearbeiten" onClick={()=>setAdvisorProfileOpen(true)}>{displayName}</button>
                <p className="truncate text-sm text-white/50">{roleLabel(profile.role)}</p>
              </div>
            </div>
          </div>
        </SidebarFooter>
        {internalUser&&<CrmSidebarSizer width={sidebarSize.width} maximum={sidebarSize.maximum} onChange={sidebarSize.change} onDragging={sidebarSize.setDragging}/>}
      </Sidebar>

      <SidebarInset className="min-w-0 bg-[#f3f6f8]">
        {!internalUser&&<CustomerAppFrame/>}
        <header className="crm-topbar sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-[#dfe6eb] bg-white/95 px-3 backdrop-blur sm:h-18 sm:gap-3 sm:px-7">
          <SidebarTrigger className="text-[#123b69] md:hidden" />
          <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] font-medium uppercase tracking-[0.13em] text-[#728398] sm:text-sm sm:tracking-[0.15em]">{internalUser ? "Löwen Assurance · CRM" : "Kundenportal"}</p>
            <h1 className="truncate text-base font-bold tracking-tight text-[#092e5d] sm:text-xl">{title}</h1>
          </div>
          <WorkspaceJump items={navigation} onNavigate={navigate}/>
          {staff&&<WorkflowNotificationButton onOpen={()=>navigate("quality")}/>}
          <ChatNotificationButton active={activePage === "messages"} onOpen={() => navigate("messages")} />
          <InstallApp />
          <CrmSessionMenu/>
        </header>

        <main className="crm-main mx-auto w-full max-w-[1320px] flex-1 overflow-x-hidden p-3 sm:p-7">
          {internalUser&&<CrmSaveStatus/>}{advisorProfileOpen&&internalUser&&<AdvisorProfile onClose={()=>setAdvisorProfileOpen(false)}/>}{internalUser&&<CrmLearning key={profile.id+profile.role} role={profile.role} open={learningOpen} onOpenChange={setLearningOpen} onNavigate={page=>page===activePage?true:navigate(page as PageKey)}/>}
          <PilotNotice role={profile.role} />
          {activePage === "absence" && internalUser && <CrmAbsence key={typeof window!=="undefined"?(new URLSearchParams(window.location.search).get("absenceAdvisor")||profile.id)+":"+(new URLSearchParams(window.location.search).get("absenceYear")||""):profile.id} advisorId={typeof window!=="undefined"?new URLSearchParams(window.location.search).get("absenceAdvisor")||undefined:undefined} embedded onClose={()=>navigate("workdesk")} onChanged={()=>{}}/>}
          {activePage === "workdesk" && internalUser && <CrmWorkdesk role={profile.role} onOpen={(page,params)=>navigate(page as PageKey,params)}/>}
          {activePage === "dashboard" && !internalUser && <Dashboard profile={profile} navigate={navigate} />}
          {activePage === "messages" && <ChatCenter profile={profile} />}
          {activePage === "contracts" && !internalUser && <CustomerContracts profile={profile} />}
          {activePage === "investment" && !advisor && <Investments profile={profile} />}
          {activePage === "mandates" && !internalUser && <Mandates />}
          {activePage === "appointments" && !internalUser && <Appointments />}
          {activePage === "masterdata" && !internalUser && <CustomerMasterData profile={profile} standalone />}
          {activePage === "goals" && !internalUser && <CustomerGoals profile={profile} standalone />}
          {activePage === "privacy" && !internalUser && <div className="space-y-9"><CustomerAccountSettings profile={profile} /><NewsletterPreferences/><CustomerAccountDeletion profile={profile} navigate={navigate} /></div>}
          {activePage === "customers" && internalUser && <CrmCustomers profile={profile} />}

          {activePage === "partner-exit" && staff && <CrmHandovers role={profile.role} />}
          {activePage === "onboarding" && internalUser && <CrmOnboarding profile={profile} />}
          {activePage === "process-tree" && staff && (
            <ProcessOutline admin={profile.role === "admin"} onOpen={view=>navigate("configuration",{configurationView:view,processOrigin:"tree"})}/>
          )}
          {activePage === "configuration" && staff && <CrmConfiguration profile={profile} onOpenTree={()=>navigate("process-tree")} />}
          {activePage === "team-keys" && staff && <CrmTeamKeys profile={profile} />}
          {activePage === "headquarter" && staff && <CrmHeadquarter onOrders={()=>navigate("orders")} />}
          {activePage === "vp-revenue" && profile.role==="admin" && <VpRevenue/>}
          {activePage === "payouts" && internalUser && <CrmPayouts profile={profile}/>}
          {activePage === "orders" && internalUser && <CrmOrders profile={profile} onOnboarding={id=>navigate("onboarding",{applicant:id,onboardingView:"cases"})} />}
          {activePage === "referrals" && <Referrals profile={profile} />}
          {activePage === "archive" && staff && <DeletedCustomers />}
          {activePage === "deletions" && staff && <DeletionManagement onOpenCustomer={openCustomer} />}
          {activePage === "staff" && ["admin", "backoffice"].includes(profile.role) && <StaffManagement profile={profile} />}
          {activePage === "operations" && profile.role === "admin" && <OperationsLog onReview={entry=>{setQualitySource(entry);navigate("quality");}} />}
          {activePage === "team" && internalUser && <CrmTeam profile={profile} page="team" />}
          {activePage === "team-messages" && internalUser && <CrmCommunications profile={profile}/>}
          {activePage === "integrations" && internalUser && <CrmIntegrations />}
          {activePage === "links" && internalUser && <CrmLinks preparationOnly={typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("documentCategory")==="02"} />}
          {activePage === "quality" && staff && <CrmQuality onDocuments={()=>navigate("configuration",{configurationView:"documents"})} role={profile.role} sourceEntry={qualitySource} onSourceConsumed={()=>setQualitySource(null)} />}

          <footer className="mt-8 flex flex-col gap-3 border-t border-[#d9e2e8] py-6 text-xs text-[#6f8091] sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 Löwen Assurance GmbH</p>
            <LegalLinks />
          </footer>
        </main>
      </SidebarInset>
      <Toaster position="top-right" richColors />
    </SidebarProvider>
  );
}

function PortalNavigationButton({ item, active, onNavigate, protectedArea = false }: { item: { key: PageKey; label: string; icon: IconType }; active: boolean; onNavigate: (page: PageKey) => void; protectedArea?: boolean }) {
  const { setOpenMobile } = useSidebar();
  const Icon = item.icon;

  return (
    <SidebarMenuButton
      isActive={active}
      data-home={item.key === "workdesk" || undefined}
      aria-current={active ? "page" : undefined}
      onClick={() => {
        onNavigate(item.key);
        setOpenMobile(false);
      }}
      className="crm-nav-item h-11 rounded-xl px-3"
    >
      <Icon />
      <span className={protectedArea ? "flex-1" : undefined}>{item.label}</span>
      {protectedArea && <KeyRound className="ml-auto size-4 opacity-75" aria-label="Passwortgeschützt" />}
    </SidebarMenuButton>
  );
}

function PilotNotice({ role }: { role: AppProfile["role"] }) {
  const staff = isStaff(role);
  const advisor = role === "advisor";
  return (
    <div className="crm-pilot-notice mb-5 flex items-start gap-3 rounded-2xl border border-[#c2d2e6] bg-[#eef3f9] px-4 py-3 text-sm text-[#2c4b73]">
      <ShieldCheck className="mt-0.5 size-4 shrink-0" />
      <p>{staff ? <><strong>CRM:</strong> Kundenverwaltung und Kunden-App nutzen denselben Datenbestand. Verträge, Dokumente und Kundenkommunikation werden hier zentral bearbeitet.</> : advisor ? <><strong>CRM · Beraterbereich:</strong> Kundennachrichten zeigen ausschließlich deine zugeordneten Kunden. Die Teamansicht zeigt deine zugängliche Struktur und Bewerber mit dem Status Onboarding.</> : <><strong>Pilotbetrieb:</strong> Dein Zugang ist geschützt. Maklermandate werden erst nach der rechtlichen Freigabe bereitgestellt.</>}</p>
    </div>
  );
}

function Dashboard({profile,navigate}:{profile:AppProfile;navigate:(page:PageKey)=>void}){
 const firstName=profile.full_name?.trim().split(/\s+/)[0];
 return <div className="customer-home"><BrandBanner label="Deine Übersicht" title={firstName?'Hallo, '+firstName:'Deine Finanzen'}><button className="banner-link" type="button" onClick={()=>navigate('goals')}><Target/>Meine Ziele</button></BrandBanner><CustomerBudgetSnapshot customerId={profile.id} onOpen={()=>navigate('budget')}/><CustomerHomeShortcut kind="retirement" label="Deine Altersvorsorge" value="Altersvorsorge berechnen" onOpen={()=>navigate('retirement')}/><CustomerGoalHome key={profile.id} customerId={profile.id} onChoose={()=>navigate('goals')}/><section className="advisor-tile rounded-2xl bg-[#092e5d] p-5 text-white"><h2 className="mb-3 text-base font-semibold">Dein persönlicher Kontakt</h2><AdvisorQuickContact/><Button type="button" className="mt-3 bg-white/10 text-white hover:bg-white/20" variant="ghost" onClick={()=>navigate('appointments')}>Termin & Kontakt <ChevronRight className="size-4"/></Button></section></div>;
}

function AdvisorQuickContact() {
  const { advisor: visibleAdvisor, loading } = useAssignedAdvisor();

  if (loading) return <div className="h-20 animate-pulse rounded-xl bg-white/7" aria-label="Beraterkontakt wird geladen" />;
  if (!visibleAdvisor) return <div className="rounded-xl border border-white/10 bg-white/6 p-3 text-sm text-white/60">Dein persönlicher Berater wird noch zugeordnet.</div>;

  return (
    <div className="rounded-xl border border-white/10 bg-white/6 p-3.5">
      <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#a8c0dc]">Dein zuständiger Berater</p>
      <div className="mt-2 flex items-center gap-3">{visibleAdvisor.photo&&<img src={visibleAdvisor.photo} alt={visibleAdvisor.full_name} className="size-14 rounded-full object-cover"/>}<p className="font-bold text-white">{visibleAdvisor.full_name}</p></div>
      <div className="mt-2 grid gap-1.5 text-xs text-white/65">
        <a href={`mailto:${visibleAdvisor.email}`} className="flex min-w-0 items-center gap-2 hover:text-white"><Mail className="size-3.5 shrink-0 text-[#a8c0dc]" /><span className="truncate">{visibleAdvisor.email}</span></a>
        {visibleAdvisor.mobile && <a href={`tel:${visibleAdvisor.mobile}`} className="flex items-center gap-2 hover:text-white"><Phone className="size-3.5 shrink-0 text-[#a8c0dc]" />{visibleAdvisor.mobile}</a>}
      </div>
    </div>
  );
}

function StatusCard({ icon: Icon, label, value, detail, positive = false }: { icon: IconType; label: string; value: string; detail: string; positive?: boolean }) {
  return (
    <Card className="gap-3 border-0 py-5 shadow-[0_8px_30px_rgba(18,59,105,.07)]">
      <CardContent className="px-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.1em] text-[#7c8b9b]">{label}</p>
            <p className={`mt-2 text-2xl font-bold tracking-tight ${positive ? "text-[#2c4b73]" : "text-[#092e5d]"}`}>{value}</p>
          </div>
          <span className="grid size-10 place-items-center rounded-xl bg-[#eef3f9] text-[#2c4b73]"><Icon className="size-5" /></span>
        </div>
        <p className="mt-3 break-words text-sm text-[#8492a1]">{detail}</p>
      </CardContent>
    </Card>
  );
}

function QuickAction({ icon: Icon, label, onClick }: { icon: IconType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/6 px-4 py-3 text-left text-sm font-medium text-white transition hover:bg-white/12">
      <Icon className="size-4 text-[#6e91b9]" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-4 text-white/35" />
    </button>
  );
}

function SectionIntro({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-bold uppercase tracking-[0.15em] text-[#2c4b73]">{eyebrow}</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">{title}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718195]">{description}</p>
      </div>
      {action}
    </div>
  );
}

function Mandates() {
  const [mandate, setMandate] = useState<MandateRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadLoading, setDownloadLoading] = useState(false);

  useEffect(() => {
    let active = true;

    getSupabaseClient()
      .then((client) => client.from("mandates").select("id,status,signed_at,signed_pdf_path,created_at").order("created_at", { ascending: false }).limit(1).maybeSingle())
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          toast.error("Der Mandatsstatus konnte nicht geladen werden.");
          return;
        }
        setMandate((data as MandateRow | null) ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const download = async () => {
    if (!mandate?.signed_pdf_path) return;
    setDownloadLoading(true);
    const client = await getSupabaseClient();
    const { data, error } = await client.storage.from("loewenass-mandates").createSignedUrl(mandate.signed_pdf_path, 60);
    setDownloadLoading(false);
    if (error || !data?.signedUrl) return toast.error("Das Mandat konnte nicht geöffnet werden.");
    await recordClientActivity("mandate_document_downloaded", mandate.id);
    window.location.assign(data.signedUrl);
  };

  const state = mandateState(mandate);

  return (
    <div>
      <SectionIntro eyebrow="Digital bestätigen" title="Maklermandat" description="Hier wird die freigegebene Vertragsfassung angezeigt, bestätigt und anschließend als unveränderbares PDF bereitgestellt." />
      <Card className="border-0 shadow-[0_10px_36px_rgba(18,59,105,.09)]">
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <span className="grid size-12 place-items-center rounded-2xl bg-[#eef3f9] text-[#2c4b73]"><BriefcaseBusiness /></span>
            {loading ? <LoaderCircle className="size-5 animate-spin text-[#2c4b73]" /> : <Badge className={state.badgeClass}>{state.label}</Badge>}
          </div>
          <CardTitle className="pt-4 text-[#092e5d]">Maklerauftrag und Maklervollmacht</CardTitle>
          <CardDescription className="max-w-3xl leading-6">Beauftragung und Dokumentfassung bestätigen.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-3 rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Status wird geladen …</div>
          ) : mandate?.status === "signed" && mandate.signed_pdf_path ? (
            <Button onClick={() => void download()} disabled={downloadLoading} className="bg-[#092e5d] hover:bg-[#16477c]">
              {downloadLoading ? <LoaderCircle className="animate-spin" /> : <Download />} Signiertes Mandat herunterladen
            </Button>
          ) : mandate?.status === "revoked" ? (
            <div className="flex items-start gap-3 rounded-xl border border-[#efcccc] bg-[#fff5f5] p-4 text-sm leading-6 text-[#8f3941]"><Info className="mt-0.5 size-4 shrink-0" /> Dieses Mandat wurde widerrufen. Bitte nimm für das weitere Vorgehen Kontakt mit uns auf.</div>
          ) : mandate?.status === "draft" ? (
            <div className="flex items-start gap-3 rounded-xl border border-[#f0dfb9] bg-[#fff9ec] p-4 text-sm leading-6 text-[#755c2c]"><Info className="mt-0.5 size-4 shrink-0" /> Das Mandat wurde vorbereitet. Die digitale Bestätigung wird im nächsten Ausbauschritt freigeschaltet.</div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl bg-[#f4f8fa] p-4 text-sm leading-6 text-[#526b82]"><Info className="mt-0.5 size-4 shrink-0 text-[#2c4b73]" /> Für dein Kundenkonto wurde noch kein Maklermandat bereitgestellt.</div>
          )}
        </CardContent>
      </Card>

      <Card className="mt-5 border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#092e5d]"><LockKeyhole className="size-5 text-[#2c4b73]" /> Digitaler Nachweis</CardTitle>
          <CardDescription>Bestandteile des späteren Prüfprotokolls</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["Dokumentversion & Hash", "Zeitpunkt & Benutzerkonto", "Einzelne Bestätigungen", "Unveränderbares Abschluss-PDF"].map((item) => (
            <div key={item} className="flex items-center gap-2 rounded-xl bg-[#f4f8fa] p-3 text-sm font-medium text-[#385776]"><FileCheck2 className="size-4 shrink-0 text-[#2c4b73]" />{item}</div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function Appointments() {
  return (
    <div>
      <SectionIntro eyebrow="Persönlich erreichbar" title="Termine & Kontakt" description="Dein persönlicher Berater und das Backoffice sind hier direkt erreichbar. Für einen Termin öffnest du Calendly." />
      <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
        <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
          <CardHeader>
            <CardTitle className="text-[#092e5d]">Termin vereinbaren</CardTitle>
            <CardDescription>Terminart bei Calendly auswählen.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="calendar-placeholder">
              <CalendarDays className="size-9 text-[#2c4b73]" />
              <p className="mt-3 font-bold text-[#173b64]">Passenden Termin auswählen</p>

              <Button asChild className="mt-5 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover">
                <a href="https://calendly.com/loewen-ass" target="_blank" rel="noreferrer">Zu Calendly <ExternalLink /></a>
              </Button>
            </div>
          </CardContent>
        </Card>
        <div className="space-y-5">
          <AssignedAdvisorContactCard />
          <ContactCard initials="BO" name="LöwenAss Backoffice" role="Kundenservice" email="j.jaeger@pro-fina.de" />
        </div>
      </div>
    </div>
  );
}

function AssignedAdvisorContactCard() {
  const { advisor: visibleAdvisor, loading } = useAssignedAdvisor();

  if (loading) return <Card className="h-44 animate-pulse border-0 bg-white shadow-[0_8px_30px_rgba(18,59,105,.08)]" aria-label="Beraterkontakt wird geladen" />;
  if (!visibleAdvisor) {
    return (
      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardContent className="p-5 text-sm leading-6 text-[#718195]">Dein persönlicher Berater wird noch zugeordnet. Das Backoffice ist bereits erreichbar.</CardContent>
      </Card>
    );
  }

  return (
    <ContactCard
      initials={initialsFor(visibleAdvisor.full_name)}
      name={visibleAdvisor.full_name}
      photo={visibleAdvisor.photo??undefined}
      role="Dein zuständiger Berater"
      phoneLabel={visibleAdvisor.mobile ?? undefined}
      phoneHref={visibleAdvisor.mobile ? `tel:${visibleAdvisor.mobile}` : undefined}
      email={visibleAdvisor.email}
    />
  );
}

function ContactCard({ initials, name, role, phoneLabel, phoneHref, email,photo }: { initials: string; name: string; role: string; phoneLabel?: string; phoneHref?: string; email: string;photo?:string }) {
  return (
    <Card className="gap-4 border-0 py-5 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
      <CardContent className="px-5">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[#092e5d] text-sm font-bold text-white">{photo?<img src={photo} alt={name} className="size-full object-cover"/>:initials}</span>
          <div><p className="font-bold text-[#173b64]">{name}</p><p className="mt-1 text-sm text-[#7b8998]">{role}</p></div>
        </div>
        <Separator className="my-4" />
        <div className="grid gap-2">
          {phoneHref && phoneLabel && <Button asChild variant="outline" className="justify-start"><a href={phoneHref}><Phone /> {phoneLabel}</a></Button>}
          <Button asChild variant="outline" className="justify-start"><a href={`mailto:${email}`}><Mail /> {email}</a></Button>
        </div>
      </CardContent>
    </Card>
  );
}

function initialsFor(value: string) {
  const parts = value.replace(/@.*/, "").trim().split(/[\s._-]+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "LA";
}

function roleLabel(role: AppProfile["role"]) {
  if (role === "admin") return "Administration";
  if (role === "backoffice") return "Backoffice";
  if (role === "advisor") return "Beratung";
  return "Kundenkonto";
}

function isStaff(role: AppProfile["role"]) {
  return role === "admin" || role === "backoffice";
}

function mandateState(mandate: MandateRow | null) {
  if (!mandate) return { label: "Nicht bereitgestellt", badgeClass: "border-0 bg-[#eef2f4] text-[#647687]" };
  if (mandate.status === "signed") return { label: "Unterzeichnet", badgeClass: "border-0 bg-[#eef3f9] text-[#2c4b73]" };
  if (mandate.status === "revoked") return { label: "Widerrufen", badgeClass: "border-0 bg-[#faecec] text-[#a23c3c]" };
  return { label: "Zur Prüfung", badgeClass: "border-0 bg-[#fff4dd] text-[#8c6420]" };
}
