"use client";
import CustomerBudget from './customer-budget';

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  BadgeEuro,
  CalendarClock,
  ChartNoAxesCombined,
  ChevronRight,
  Download,
  FileCheck2,
  FileText,
  LoaderCircle,
  Mail,
  MailCheck,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Target,
  Trash2,
  UserRound,
  UserRoundCheck,
  UserRoundPlus,
  UserRoundX,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { providerOptions, productGroups } from "./contract-catalog";
import { moneyInput, readMoney, type InvestmentKind } from "./investment-contract";
import type { AppProfile } from "./auth-gate";
import { ConsultationNotes } from "./consultation-notes";
import CustomerAppDocuments from './customer-app-documents';
import {contractDocumentDestination,consumeContractDocumentLink} from '../lib/contract-document-destination.mjs';
import {useContractDocumentNotices} from './contract-document-notifications';
import { ContractDocuments } from "./contract-documents";
import { StaffEditor } from "./staff-editor";
import { CustomerGoals, CustomerMasterData } from "./customer-master-data";
import { CustomerInvestmentWorkspace } from "./investments";
import { ProviderLogo } from "./provider-logo";
import { getSupabaseClient } from "./supabase";
import CrmWorkflow from "./crm-workflow";
import {useCustomerWorkflowSummaries,WorkflowSummaryLabel} from "./crm-workflow-summary";
import { recordClientActivity } from "./audit-client";
import { adminRequest } from "./admin-user-client";

export type ContractRow = {
  id: string;
  customer_id: string;
  category: string;
  provider: string;
  product_name: string;
  contract_number: string | null;
  status: "active" | "pending" | "ended" | "cancelled";
  start_date: string | null;
  end_date: string | null;
  payment_frequency: "monthly" | "quarterly" | "semiannual" | "annual" | "single" | "unknown";
  contribution_cents: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  investment_kind?: InvestmentKind | null;
  current_value_cents?: number | null;
  total_contributions_cents?: number | null;
  agreed_contribution_sum_cents?: number | null;
  valuation_date?: string | null;
};

type MandateSummary = {
  id: string;
  customer_id: string;
  status: "draft" | "signed" | "revoked";
  signed_at: string | null;
  signed_pdf_path: string | null;
  created_at: string;
};

type CustomerProfile = AppProfile & { created_at?: string };

type StaffAccessRow = {
  email: string;
  full_name: string | null;
  mobile: string | null;
  role: "admin" | "backoffice" | "advisor";
  is_active: boolean;
  is_customer_advisor: boolean;
  created_at: string;
};

type AdvisorContact = Pick<StaffAccessRow, "email" | "full_name" | "mobile" | "is_active" | "is_customer_advisor">;

type CustomerAdvisorAssignment = {
  customer_id: string;
  advisor_email: string | null;
};

type ContractDraft = {
  category: string;
  provider: string;
  product_name: string;
  contract_number: string;
  status: ContractRow["status"];
  start_date: string;
  end_date: string;
  payment_frequency: ContractRow["payment_frequency"];
  contribution: string;
  notes: string;
  current_value: string;
  paid_contributions: string;
  agreed_sum: string;
  valuation_date: string;
};

type CustomerSearchScope = "all" | "customer" | "contract" | "contract_number";

const emptyDraft: ContractDraft = {
  category: "Versicherung",
  provider: "",
  product_name: "",
  contract_number: "",
  status: "active",
  start_date: "",
  end_date: "",
  payment_frequency: "monthly",
  contribution: "",
  notes: "",
  current_value: "",
  paid_contributions: "",
  agreed_sum: "",
  valuation_date: "",
};

const customOption = "__custom__";



const productOptions = productGroups.flatMap((group) => group.options);

const money = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

async function fetchAdminData() {
  const client = await getSupabaseClient();
  const [profileResult, contractResult, mandateResult, advisorResult, assignmentResult] = await Promise.all([
    client.from("profiles").select("id,email,full_name,phone,role,is_active,referral_code,created_at").eq("role", "customer").is("archived_at", null).order("full_name", { ascending: true }),
    client.from("contracts").select("*").order("created_at", { ascending: false }),
    client.from("mandates").select("id,customer_id,status,signed_at,signed_pdf_path,created_at").order("created_at", { ascending: false }),
    client.from("staff_access").select("email,full_name,mobile,is_active,is_customer_advisor").eq("is_customer_advisor", true).order("full_name"),
    client.from("la_customer_advisors_v28").select("customer_id,advisor_email"),
  ]);

  return {
    customers: (profileResult.data as CustomerProfile[] | null) ?? [],
    contracts: (contractResult.data as ContractRow[] | null) ?? [],
    mandates: (mandateResult.data as MandateSummary[] | null) ?? [],
    advisors: (advisorResult.data as AdvisorContact[] | null) ?? [],
    advisorAssignments: (assignmentResult.data as CustomerAdvisorAssignment[] | null) ?? [],
    advisorSetupReady: !advisorResult.error && !assignmentResult.error,
    hasError: Boolean(profileResult.error || contractResult.error || mandateResult.error),
  };
}

async function fetchContracts(customerId: string) {
  const client = await getSupabaseClient();
  const { data, error } = await client.from("contracts").select("*").eq("customer_id", customerId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ContractRow[] | null) ?? [];
}

export function CustomerContracts({ profile }: { profile: AppProfile }) {
  return (
    <ContractWorkspace
      customerId={profile.id}
      actorId={profile.id}
      canManageDocuments={false}
      heading="Meine Verträge"
      description="Öffne einen Vertrag, um die zugehörigen Dokumente anzusehen und herunterzuladen. Dein unterschriebenes Maklermandat findest du im Bereich Maklermandat."
    />
  );
}

export function CustomerManagement({ profile,embeddedCustomerId,onCustomerChanged,excludeContracts=false,initialTab='profile' }: { profile: AppProfile;embeddedCustomerId?:string;onCustomerChanged?:()=>void;excludeContracts?:boolean;initialTab?:string }) {
  const canManageCustomerAccess = !embeddedCustomerId && profile.is_active && ["admin", "backoffice"].includes(profile.role);
  const [profileNavigation, setProfileNavigation] = useState(0);
  useEffect(() => {
    if (!profileNavigation) return;
    const panel = document.querySelector<HTMLElement>("[data-customer-profile-panel]");
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });
    panel?.focus({ preventScroll: true });
  }, [profileNavigation]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const workflowSummaries=useCustomerWorkflowSummaries(customers.map(c=>c.id));
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [mandates, setMandates] = useState<MandateSummary[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorContact[]>([]);
  const [advisorAssignments, setAdvisorAssignments] = useState<CustomerAdvisorAssignment[]>([]);
  const [advisorSetupReady, setAdvisorSetupReady] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [searchScope, setSearchScope] = useState<CustomerSearchScope>("all");
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteAdvisorEmail, setInviteAdvisorEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [customerTab, setCustomerTab] = useState(initialTab);

  const load = async () => {
    setLoading(true);
    const data = await fetchAdminData();
    if (data.hasError) toast.error("Die Kundenübersicht konnte nicht vollständig geladen werden.");
    setCustomers(data.customers);
    setContracts(data.contracts);
    setMandates(data.mandates);
    setAdvisors(data.advisors);
    setAdvisorAssignments(data.advisorAssignments);
    setAdvisorSetupReady(data.advisorSetupReady);
    setSelectedId((current) => data.customers.some((customer) => customer.id === current) ? current : data.customers[0]?.id || "");
    setLoading(false);
  };

  useEffect(() => {
    void fetchAdminData().then((data) => {
      if (data.hasError) toast.error("Die Kundenübersicht konnte nicht vollständig geladen werden.");
      setCustomers(data.customers);
      setContracts(data.contracts);
      setMandates(data.mandates);
      setAdvisors(data.advisors);
      setAdvisorAssignments(data.advisorAssignments);
      setAdvisorSetupReady(data.advisorSetupReady);
      const params = new URLSearchParams(window.location.search);
      const requestedCustomer = params.get("customer");
      setSelectedId(data.customers.some((customer) => customer.id === requestedCustomer) ? requestedCustomer! : data.customers[0]?.id || "");
      if (!embeddedCustomerId && params.get("tab") === "profile") setCustomerTab("profile");
      setLoading(false);
    });
  }, []);

  const selected = customers.find((customer) => customer.id === (embeddedCustomerId||selectedId)) ?? null;

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("de");
    if (!needle) return customers;
    const terms = needle.split(/\s+/).filter(Boolean);
    return customers.filter((customer) => {
      const customerText = `${customer.full_name ?? ""} ${customer.email} ${customer.phone ?? ""}`.toLocaleLowerCase("de");
      const customerContracts = contracts.filter((contract) => contract.customer_id === customer.id);
      const contractText = customerContracts
        .map((contract) => `${contract.category} ${contract.provider} ${contract.product_name}`)
        .join(" ")
        .toLocaleLowerCase("de");
      const contractNumberText = customerContracts
        .map((contract) => contract.contract_number ?? "")
        .join(" ")
        .toLocaleLowerCase("de");
      const haystack = searchScope === "customer"
        ? customerText
        : searchScope === "contract"
          ? contractText
          : searchScope === "contract_number"
            ? contractNumberText
            : `${customerText} ${contractText} ${contractNumberText}`;
      return terms.every((term) => haystack.includes(term));
    });
  }, [contracts, customers, search, searchScope]);

  const searchPlaceholder = searchScope === "customer"
    ? "Name, E-Mail oder Telefon"
    : searchScope === "contract"
      ? "Anbieter oder Produkt"
      : searchScope === "contract_number"
        ? "Vertragsnummer"
        : "Kunde, Vertrag oder Nummer";

  const selectedMandates = mandates.filter((mandate) => mandate.customer_id === (embeddedCustomerId||selectedId));
  const selectedContractCount = contracts.filter((contract) => contract.customer_id === (embeddedCustomerId||selectedId)).length;
  const selectedAdvisorEmail = advisorAssignments.find((assignment) => assignment.customer_id === (embeddedCustomerId||selectedId))?.advisor_email ?? "";

  const invite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInviting(true);
    try {
      const result = await adminRequest("/api/admin/users/invite", {
        email: inviteEmail,
        fullName: inviteName,
        phone: invitePhone,
        advisorEmail: inviteAdvisorEmail,
      });
      if (!result.ok) throw new Error(result.error);
      toast.success(result.warning || "Einladung mit einmaligem Aktivierungslink wurde versendet.");
      setInviteOpen(false);
      setInviteName("");
      setInviteEmail("");
      setInvitePhone("");
      setInviteAdvisorEmail("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Die Einladung konnte nicht versendet werden.");
    } finally {
      setInviting(false);
    }
  };

  const selectCustomer = (customerId: string) => {
    setSelectedId(customerId);
    setCustomerTab("profile");
    if (window.matchMedia("(max-width: 1279px)").matches) {
      window.requestAnimationFrame(() => document.getElementById("selected-customer")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  return (
    <div>
      <div className={embeddedCustomerId?"hidden":"mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"}>
        <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Administration</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">Kundenverwaltung</h2>

        </div>
        <Button onClick={() => setInviteOpen(true)} className="w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover sm:w-auto"><UserRoundPlus /> Kunden einladen</Button>
      </div>

      <div className={embeddedCustomerId?"space-y-4":"grid gap-5 xl:grid-cols-[340px_1fr]"}>
        <Card className={embeddedCustomerId?"hidden":"h-fit border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]"}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-[#092e5d]">
              Kunden <Badge className="border-0 bg-[#eef3f9] text-[#2c4b73]">{customers.length}</Badge>
            </CardTitle>
            <CardDescription>Aktivierungslink wird per E-Mail versendet.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 grid grid-cols-[132px_1fr] gap-2">
              <Select value={searchScope} onValueChange={(value) => setSearchScope(value as CustomerSearchScope)}>
                <SelectTrigger className="w-full" aria-label="Suchbereich auswählen"><SelectValue /></SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value="all">Alles</SelectItem>
                  <SelectItem value="customer">Kunde</SelectItem>
                  <SelectItem value="contract">Vertrag</SelectItem>
                  <SelectItem value="contract_number">Vertragsnr.</SelectItem>
                </SelectContent>
              </Select>
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#81909e]" />
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={searchPlaceholder} className="pl-9" aria-label={searchPlaceholder} />
              </label>
            </div>
            {search.trim() && <p className="mb-3 text-sm font-medium text-[#718195]">{filtered.length} {filtered.length === 1 ? "Kunde gefunden" : "Kunden gefunden"}</p>}
            <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 xl:max-h-[560px]">
              {loading ? (
                <div className="flex items-center gap-2 py-6 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Kunden werden geladen …</div>
              ) : filtered.length === 0 ? (
                <div className="rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]">Kein passender Kunde oder Vertrag gefunden.</div>
              ) : filtered.map((customer) => {
                const customerContracts = contracts.filter((contract) => contract.customer_id === customer.id);
                const count = customerContracts.length;
                const latestMandate = mandates.find((mandate) => mandate.customer_id === customer.id);
                const needle = search.trim().toLocaleLowerCase("de");
                const matchingContract = needle
                  ? customerContracts.find((contract) => `${contract.category} ${contract.provider} ${contract.product_name} ${contract.contract_number ?? ""}`.toLocaleLowerCase("de").includes(needle))
                  : undefined;
                return (
                  <button
                    key={customer.id}
                    onClick={() => selectCustomer(customer.id)}
                    className={`rounded-xl border p-3 text-left transition ${selectedId === customer.id ? "border-[#40638d] bg-[#eef3f9]" : "border-[#e3e9ed] bg-white hover:border-[#c2d2e6]"}`}
                  >
                    <div className="flex items-center gap-2"><p className="min-w-0 flex-1 truncate text-sm font-bold text-[#173b64]">{customer.full_name || "Name noch nicht gepflegt"}</p><span className={`size-2 shrink-0 rounded-full ${customer.is_active ? "bg-brand-action" : "bg-[#c84f58]"}`} title={customer.is_active ? "Aktiv" : "Gesperrt"} /></div>
                    <p className="mt-1 truncate text-sm text-[#718195]">{customer.email}</p>
                    <WorkflowSummaryLabel summary={workflowSummaries[customer.id]}/>
                    {matchingContract && (
                      <p className="mt-2 line-clamp-2 rounded-lg bg-white/80 px-2 py-1.5 text-xs font-medium text-[#385776]">
                        Treffer: {matchingContract.provider} · {matchingContract.product_name}{matchingContract.contract_number ? ` · ${matchingContract.contract_number}` : ""}
                      </p>
                    )}
                    <div className="mt-2 flex gap-3 text-xs text-[#708091]">
                      <span>{count} {count === 1 ? "Vertrag" : "Verträge"}</span>
                      <span>Mandat: {mandateLabel(latestMandate?.status)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {!selected ? (
          <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
            <CardContent className="grid min-h-72 place-items-center p-8 text-center text-[#718195]">
              <div><UserRound className="mx-auto mb-3 size-8 text-[#2c4b73]" /><p>Ersten Kunden einladen.</p></div>
            </CardContent>
          </Card>
        ) : (
          <div id="selected-customer" className="scroll-mt-20 space-y-5">
            <Card className={embeddedCustomerId?"hidden":"border-0 bg-[#092e5d] text-white shadow-[0_12px_40px_rgba(9,46,93,.18)]"}>
              <CardContent className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10 text-base font-bold sm:size-14 sm:text-lg">{initials(selected.full_name || selected.email)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><h3 className="truncate text-lg font-bold text-white sm:text-xl">{selected.full_name || "Name noch nicht gepflegt"}</h3><Badge className={selected.is_active ? "border-0 bg-[#dce5f1] text-[#2c4b73]" : "border-0 bg-[#fde7e8] text-[#9a343d]"}>{selected.is_active ? "Aktiv" : "Gesperrt"}</Badge></div>
                      <p className="mt-1 truncate text-sm text-white/60">{selected.email}</p>
                    </div>
                  </div>
                  {!embeddedCustomerId&&<CustomerOverviewControls
                    key={selected.id}
                    customerId={selected.id}
                    actorId={profile.id}
                    advisors={advisors}
                    assignedAdvisorEmail={selectedAdvisorEmail}
                    setupReady={advisorSetupReady}
                    onAdvisorAssigned={(advisorEmail) => setAdvisorAssignments((current) => [
                      ...current.filter((assignment) => assignment.customer_id !== selected.id),
                      { customer_id: selected.id, advisor_email: advisorEmail || null },
                    ])}
                  />}
                </div>
                <div className="flex flex-col gap-3 lg:items-end">
                  <div className="flex gap-2">
                    <SummaryPill value={selectedContractCount} label="Verträge" />
                    <SummaryPill value={selectedMandates.length} label="Mandate" />
                  </div>
                  <Button type="button" variant="outline" onClick={() => { setCustomerTab("profile"); setProfileNavigation((value) => value + 1); }} className="border-white/25 bg-white/8 text-white hover:bg-white/15 hover:text-white"><Settings2 /> Stammdaten &amp; Zugang</Button>
                </div>
              </CardContent>
            </Card>

            {!embeddedCustomerId&&<CrmWorkflow key={selected.id+"-workflow"} profile={profile} customer={selected} compact />}
            <Tabs value={customerTab} onValueChange={setCustomerTab}>
              <TabsList className="grid h-auto w-full grid-cols-2 bg-white p-1 shadow-sm sm:flex sm:w-fit sm:flex-wrap">
                <TabsTrigger value="profile" className="px-2 py-2 sm:px-4"><UserRound /> Stammdaten</TabsTrigger>
                {!excludeContracts&&<TabsTrigger value="contracts" className="px-2 py-2 sm:px-4"><FileText /> Verträge</TabsTrigger>}
                <TabsTrigger value="investments" className="px-2 py-2 sm:px-4"><ChartNoAxesCombined /> Investments</TabsTrigger>
                <TabsTrigger value="mandates" className="px-2 py-2 sm:px-4"><FileCheck2 /> Mandate</TabsTrigger>
                <TabsTrigger value="budget" className="px-2 py-2 sm:px-4"><Target/>Budget</TabsTrigger><TabsTrigger value="goals" className="px-2 py-2 sm:px-4"><Target /> Ziele</TabsTrigger>
                <TabsTrigger value="consultation-notes" className="px-2 py-2 sm:px-4"><NotebookPen /> Beratungs-/Gesprächsnotiz</TabsTrigger>
              </TabsList>

              <TabsContent data-customer-profile-panel="" value="profile" tabIndex={-1} className="mt-3 scroll-mt-20 outline-none">
                <CustomerMasterData
                  key={selected.id}
                  profile={selected}
                  canManageAccess={canManageCustomerAccess}
                  onCustomerDeleted={() => void load()}
                  onProfileSaved={(next) => {setCustomers((current) => current.map((item) => item.id === next.id ? next : item));onCustomerChanged?.();}}
                />
              </TabsContent>

              <TabsContent value="contracts" className="mt-3">
                <ContractWorkspace customerId={selected.id} actorId={profile.id} canManageDocuments heading="Verträge des Kunden" description="Vertragsdaten anlegen und aktualisieren. Der Kunde sieht die Änderungen unmittelbar in seiner App." compact onChanged={() => void load()} />
              </TabsContent>

              <TabsContent value="investments" className="mt-3">
                <CustomerInvestmentWorkspace customerId={selected.id} actorId={profile.id} onChanged={() => void load()} />
              </TabsContent>

              <TabsContent value="mandates" className="mt-3">
                <MandateList mandates={selectedMandates} />
              </TabsContent>

              <TabsContent value="budget" className="mt-3">{selected&&<CustomerBudget key={selected.id} customerId={selected.id}/>}</TabsContent><TabsContent value="goals" className="mt-3">
                <CustomerGoals key={selected.id} profile={selected} />
              </TabsContent>

              <TabsContent value="consultation-notes" className="mt-3">
                <ConsultationNotes
                  key={selected.id}
                  customerId={selected.id}
                  customerName={selected.full_name || ""}
                  customerEmail={selected.email}
                  actorId={profile.id}
                />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-[#092e5d]">Kunden einladen</DialogTitle><DialogDescription>Kunde legt sein Passwort über den Aktivierungslink fest.</DialogDescription></DialogHeader>
          <form onSubmit={invite} className="grid gap-4">
            <label className="field-label">Vor- und Nachname<Input value={inviteName} onChange={(event) => setInviteName(event.target.value)} autoComplete="name" required /></label>
            <label className="field-label">E-Mail-Adresse<Input type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} autoComplete="email" required /></label>
            <label className="field-label">Telefon (optional)<Input value={invitePhone} onChange={(event) => setInvitePhone(event.target.value)} autoComplete="tel" /></label>
            <label className="field-label">Zuständiger Berater (optional)
              <select className="form-select" value={inviteAdvisorEmail} onChange={(event) => setInviteAdvisorEmail(event.target.value)} disabled={!advisorSetupReady}>
                <option value="">Noch nicht zugeordnet</option>
                {advisors.filter((advisor) => advisor.is_active).map((advisor) => (
                  <option key={advisor.email} value={advisor.email}>{advisor.full_name || advisor.email}</option>
                ))}
              </select>
            </label>
            <div className="rounded-xl border border-[#dce5f1] bg-[#eef3f9] p-3 text-xs leading-5 text-[#2c4b73]">Die Einladung wird über den eingerichteten LöwenAss-Mailversand verschickt. Den Aktivierungsstatus siehst du anschließend in den Kundenstammdaten.</div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Abbrechen</Button><Button type="submit" disabled={inviting} className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover">{inviting ? <LoaderCircle className="animate-spin" /> : <UserRoundPlus />} Einladung senden</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  );
}

function CustomerOverviewControls({
  customerId,
  actorId,
  advisors,
  assignedAdvisorEmail,
  setupReady,
  onAdvisorAssigned,
}: {
  customerId: string;
  actorId: string;
  advisors: AdvisorContact[];
  assignedAdvisorEmail: string;
  setupReady: boolean;
  onAdvisorAssigned: (advisorEmail: string) => void;
}) {
  const [note, setNote] = useState("");
  const [noteLoading, setNoteLoading] = useState(setupReady);
  const [noteSaving, setNoteSaving] = useState(false);
  const [advisorSaving, setAdvisorSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!setupReady) {
      // Missing V28 setup intentionally disables only the optional note loader.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNoteLoading(false);
      return;
    }

    getSupabaseClient()
      .then((client) => client.from("la_customer_notes_v28").select("note").eq("customer_id", customerId).maybeSingle())
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          toast.error("Die interne Kundennotiz konnte nicht geladen werden.");
          return;
        }
        setNote(typeof data?.note === "string" ? data.note : "");
      })
      .finally(() => {
        if (active) setNoteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [customerId, setupReady]);

  const saveNote = async () => {
    if (!setupReady) return;
    setNoteSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client.from("la_customer_notes_v28").upsert({
      customer_id: customerId,
      note: note.trim(),
      updated_by: actorId,
    }, { onConflict: "customer_id" });
    setNoteSaving(false);
    if (error) return toast.error("Die interne Kundennotiz konnte nicht gespeichert werden.");
    toast.success("Interne Kundennotiz gespeichert.");
  };

  const assignAdvisor = async (advisorEmail: string) => {
    if (!setupReady) return;
    setAdvisorSaving(true);
    const client = await getSupabaseClient();
    const { error } = await client.from("la_customer_advisors_v28").upsert({
      customer_id: customerId,
      advisor_email: advisorEmail || null,
      updated_by: actorId,
    }, { onConflict: "customer_id" });
    setAdvisorSaving(false);
    if (error) return toast.error("Der zuständige Berater konnte nicht gespeichert werden.");
    onAdvisorAssigned(advisorEmail);
    toast.success(advisorEmail ? "Zuständiger Berater gespeichert." : "Beraterzuordnung entfernt.");
  };

  const assignedAdvisor = advisors.find((advisor) => advisor.email === assignedAdvisorEmail) ?? null;

  return (
    <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(260px,.85fr)]">
      <div className="rounded-2xl border border-white/12 bg-white/7 p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`customer-note-${customerId}`} className="text-xs font-bold uppercase tracking-[.1em] text-[#a8c0dc]">Interne Kundennotiz</label>
          <span className="text-[11px] font-medium text-white/45">Nur Admin &amp; Backoffice</span>
        </div>
        <Textarea
          id={`customer-note-${customerId}`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={2}
          maxLength={5000}
          disabled={!setupReady || noteLoading}
          placeholder={noteLoading ? "Notiz wird geladen …" : "Gesprächsnotizen, Rückrufwünsche oder wichtige Hinweise …"}
          className="min-h-20 resize-y border-white/15 bg-[#06274f]/70 text-sm text-white placeholder:text-white/35 focus-visible:border-[#a8c0dc] focus-visible:ring-[#a8c0dc]/20 disabled:opacity-60"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-[11px] leading-4 text-white/42">Nicht im Kundenportal sichtbar.</p>
          <Button type="button" size="sm" onClick={() => void saveNote()} disabled={!setupReady || noteLoading || noteSaving} className="h-8 bg-[#a8c0dc] font-bold text-[#06274f] hover:bg-brand-action-hover">
            {noteSaving ? <LoaderCircle className="animate-spin" /> : <Save />} Speichern
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/12 bg-white/7 p-3.5">
        <label htmlFor={`customer-advisor-${customerId}`} className="text-xs font-bold uppercase tracking-[.1em] text-[#a8c0dc]">Zuständiger Berater</label>
        <div className="relative mt-2">
          <select
            id={`customer-advisor-${customerId}`}
            value={assignedAdvisorEmail}
            onChange={(event) => void assignAdvisor(event.target.value)}
            disabled={!setupReady || advisorSaving}
            className="h-10 w-full rounded-xl border border-white/15 bg-[#06274f]/70 px-3 text-sm font-semibold text-white outline-none focus:border-[#a8c0dc] disabled:opacity-60"
          >
            <option value="">Noch nicht zugeordnet</option>
            {advisors.filter((advisor) => advisor.is_active).map((advisor) => (
              <option key={advisor.email} value={advisor.email}>{advisor.full_name || advisor.email}</option>
            ))}
          </select>
          {advisorSaving && <LoaderCircle className="pointer-events-none absolute right-8 top-3 size-4 animate-spin text-[#a8c0dc]" />}
        </div>
        {assignedAdvisor ? (
          <div className="mt-3 grid gap-1.5 text-xs text-white/68">
            <a href={`mailto:${assignedAdvisor.email}`} className="flex min-w-0 items-center gap-2 hover:text-white"><Mail className="size-3.5 shrink-0 text-[#a8c0dc]" /><span className="truncate">{assignedAdvisor.email}</span></a>
            {assignedAdvisor.mobile && <a href={`tel:${assignedAdvisor.mobile}`} className="flex items-center gap-2 hover:text-white"><Phone className="size-3.5 shrink-0 text-[#a8c0dc]" />{assignedAdvisor.mobile}</a>}
          </div>
        ) : (
          <p className="mt-3 text-sm leading-5 text-white/45">Für den Kunden sichtbarer Kontakt.</p>
        )}
      </div>

      {!setupReady && (
        <p className="rounded-xl border border-[#f1d293]/45 bg-[#5e4317]/35 px-3 py-2 text-sm leading-5 text-[#ffe1a3] xl:col-span-2">Kundenzuordnung derzeit nicht verfügbar.</p>
      )}
    </div>
  );
}

export function StaffManagement({ profile }: { profile: AppProfile }) {
  const [editingStaff, setEditingStaff] = useState<StaffAccessRow | null>(null);
  const [staff, setStaff] = useState<StaffAccessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [advisorSetupReady, setAdvisorSetupReady] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffAccessRow["role"]>("backoffice");
  const [saving, setSaving] = useState(false);
  const [staffToDelete, setStaffToDelete] = useState<StaffAccessRow | null>(null);
  const [staffDeleteConfirmation, setStaffDeleteConfirmation] = useState("");
  const [deletingStaff, setDeletingStaff] = useState(false);
  const [advisorOpen, setAdvisorOpen] = useState(false);
  const [editingAdvisor, setEditingAdvisor] = useState<StaffAccessRow | null>(null);
  const [advisorName, setAdvisorName] = useState("");
  const [advisorEmail, setAdvisorEmail] = useState("");
  const [advisorMobile, setAdvisorMobile] = useState("");
  const [advisorSaving, setAdvisorSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const client = await getSupabaseClient();
    const primary = await client
      .from("staff_access")
      .select("email,full_name,mobile,role,is_active,is_customer_advisor,created_at")
      .order("role")
      .order("full_name");

    if (primary.error) {
      const fallback = await client
        .from("staff_access")
        .select("email,full_name,role,is_active,created_at")
        .in("role", ["admin", "backoffice"])
        .order("role")
        .order("full_name");
      if (fallback.error) toast.error("Die Mitarbeiterzugänge konnten nicht geladen werden.");
      setStaff(((fallback.data as Omit<StaffAccessRow, "mobile" | "is_customer_advisor">[] | null) ?? []).map((member) => ({ ...member, mobile: null, is_customer_advisor: false })));
      setAdvisorSetupReady(false);
    } else {
      setStaff((primary.data as StaffAccessRow[] | null) ?? []);
      setAdvisorSetupReady(true);
    }
    setLoading(false);
  };

  useEffect(() => {
    // Loading is intentionally triggered when the authenticated staff role is known.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (["admin", "backoffice"].includes(profile.role)) void load();
  }, [profile.role]);

  if (!["admin", "backoffice"].includes(profile.role)) return null;

  const accessStaff = staff;
  const canManageStaff = profile.role === "admin";
  const advisorDirectory = staff.filter((member) => member.is_customer_advisor);

  const invite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await adminRequest("/api/admin/users/invite", {
        email: inviteEmail,
        fullName: inviteName,
        role: inviteRole,
      });
      if (!result.ok) throw new Error(result.error);
      toast.success(result.warning || "Mitarbeiterzugang wurde angelegt und die Einladung versendet.");
      setInviteOpen(false);
      setInviteName("");
      setInviteEmail("");
      setInviteRole("backoffice");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Der Mitarbeiterzugang konnte nicht angelegt werden.");
    } finally {
      setSaving(false);
    }
  };

  const resendAccessLink = async (member: StaffAccessRow) => {
    const result = await adminRequest("/api/admin/users/send-access-link", { email: member.email });
    if (!result.ok) return toast.error(result.error || "Der Zugangslink konnte nicht versendet werden.");
    toast.success("Ein neuer einmaliger Zugangslink wurde angefordert.");
  };

  const removeStaff = async () => {
    if (!staffToDelete) return;
    setDeletingStaff(true);
    try {
      const result = await adminRequest("/api/admin/users/delete-staff", {
        email: staffToDelete.email,
        confirmation: staffDeleteConfirmation,
      });
      if (!result.ok) throw new Error(result.error || "Der Mitarbeiterzugang konnte nicht gelöscht werden.");
      toast.success(result.warning || "Mitarbeiterzugang wurde vollständig gelöscht.");
      setStaffToDelete(null);
      setStaffDeleteConfirmation("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Der Mitarbeiterzugang konnte nicht gelöscht werden.");
    } finally {
      setDeletingStaff(false);
    }
  };

  const openAdvisorEditor = (member?: StaffAccessRow) => {
    setEditingAdvisor(member ?? null);
    setAdvisorName(member?.full_name ?? "");
    setAdvisorEmail(member?.email ?? "");
    setAdvisorMobile(member?.mobile ?? "");
    setAdvisorOpen(true);
  };

  const saveAdvisor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!advisorSetupReady) return;
    setAdvisorSaving(true);
    const client = await getSupabaseClient();
    const normalizedEmail = advisorEmail.trim().toLocaleLowerCase("de");
    const existing = editingAdvisor ?? staff.find((member) => member.email === normalizedEmail) ?? null;
    const payload = {
      full_name: advisorName.trim(),
      mobile: advisorMobile.trim() || null,
      is_customer_advisor: true,
    };
    const result = existing
      ? await client.from("staff_access").update(payload).eq("email", existing.email)
      : await client.from("staff_access").insert({
        email: normalizedEmail,
        ...payload,
        role: "advisor",
        is_active: true,
      });
    setAdvisorSaving(false);
    if (result.error) return toast.error("Der Beraterkontakt konnte nicht gespeichert werden.");
    setAdvisorOpen(false);
    toast.success(existing ? "Beraterkontakt aktualisiert." : "Beraterkontakt angelegt.");
    await load();
  };

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Administration</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">Mitarbeiter & Zugänge</h2>

        </div>
        {canManageStaff && <Button onClick={() => setInviteOpen(true)} className="w-full bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover sm:w-auto"><UserRoundPlus /> Mitarbeiter hinzufügen</Button>}
      </div>

      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#092e5d]"><Settings2 className="size-5 text-[#2c4b73]" /> Berechtigte Mitarbeiter</CardTitle>
          <CardDescription>Mitarbeiterzugänge durch Admin verwalten.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Mitarbeiter werden geladen …</div>
          ) : accessStaff.length === 0 ? (
            <div className="rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]">Noch keine Mitarbeiterzugänge hinterlegt.</div>
          ) : accessStaff.map((member) => {
            const isMainAdmin = member.email === "info@loewenass.de";
            return (
              <div key={member.email} className="grid gap-4 rounded-2xl border border-[#e0e8ec] p-4 lg:grid-cols-[1fr_190px_auto] lg:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-bold text-[#173b64]">{member.full_name || member.email}</p>
                    <Badge className={member.is_active ? "border-0 bg-[#dce5f1] text-[#2c4b73]" : "border-0 bg-[#fde7e8] text-[#9a343d]"}>{member.is_active ? "Aktiv" : "Gesperrt"}</Badge>
                    {isMainAdmin && <Badge variant="outline" className="border-[#c2d2e6] text-[#2c4b73]">Hauptadmin</Badge>}
                    {member.is_customer_advisor && <Badge variant="outline" className="border-[#a8c0dc] text-[#2c4b73]">Berater</Badge>}
                  </div>
                  <p className="mt-1 truncate text-sm text-[#718195]">{member.email}</p>
                </div>
                <p className="text-sm font-medium text-[#526b82]">{member.role === "admin" ? "Administrator" : member.role === "backoffice" ? "Backoffice" : "Beratung"}</p>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
                  {canManageStaff && <Button type="button" variant="outline" onClick={() => void resendAccessLink(member)}><MailCheck /> Zugangslink</Button>}
                  {canManageStaff && <Button type="button" variant="outline" onClick={() => setEditingStaff(member)}><Pencil /> Bearbeiten</Button>}
                  {canManageStaff && !isMainAdmin && <Button type="button" variant="outline" className="col-span-2 text-[#a23c45] sm:col-span-1" onClick={() => setStaffToDelete(member)}><Trash2 /> Löschen</Button>}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card className="mt-5 border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-[#092e5d]"><UserRoundCheck className="size-5 text-[#2c4b73]" /> Beraterverzeichnis</CardTitle>
            <CardDescription className="mt-2 max-w-2xl">Aktive Beraterkontakte für die Kundenzuordnung.</CardDescription>
          </div>
          {canManageStaff && <Button type="button" onClick={() => openAdvisorEditor()} disabled={!advisorSetupReady} className="w-full shrink-0 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover sm:w-auto"><Plus /> Berater hinzufügen</Button>}
        </CardHeader>
        <CardContent>
          {!advisorSetupReady ? (
            <div className="rounded-xl border border-[#f0dfb9] bg-[#fff9ec] p-4 text-sm leading-6 text-[#755c2c]">Das Beraterverzeichnis wird nach dem einmaligen V28-Datenbank-Query freigeschaltet. Die bestehende Zugangsverwaltung bleibt bis dahin unverändert nutzbar.</div>
          ) : advisorDirectory.length === 0 ? (
            <div className="rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]">Noch kein Beraterkontakt hinterlegt.</div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {advisorDirectory.map((member) => (
                <div key={member.email} className="rounded-2xl border border-[#e0e8ec] p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#092e5d] text-sm font-bold text-white">{initials(member.full_name || member.email)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-[#173b64]">{member.full_name || member.email}</p>
                        <Badge className="border-0 bg-[#dce5f1] text-[#2c4b73]">{member.is_active ? "Auswählbar" : "Gesperrt"}</Badge>
                      </div>
                      <a href={`mailto:${member.email}`} className="mt-2 flex items-center gap-2 truncate text-sm text-[#526b82] hover:text-[#2c4b73]"><Mail className="size-3.5 shrink-0" />{member.email}</a>
                      {member.mobile && <a href={`tel:${member.mobile}`} className="mt-1.5 flex items-center gap-2 text-sm text-[#526b82] hover:text-[#2c4b73]"><Phone className="size-3.5 shrink-0" />{member.mobile}</a>}
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-[#e7edf0] pt-3">
                    {canManageStaff && <Button type="button" size="sm" variant="outline" onClick={() => setEditingStaff(member)}><Pencil /> Bearbeiten</Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {canManageStaff && editingStaff && <StaffEditor key={editingStaff.email} member={editingStaff} actorEmail={profile.email} onClose={() => setEditingStaff(null)} onSaved={load} />}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-[#092e5d]">Mitarbeiterzugang anlegen</DialogTitle><DialogDescription>Passwortvergabe über den persönlichen Aktivierungslink.</DialogDescription></DialogHeader>
          <form onSubmit={invite} className="grid gap-4">
            <label className="field-label">Name<Input value={inviteName} onChange={(event) => setInviteName(event.target.value)} autoComplete="name" required /></label>
            <label className="field-label">E-Mail-Adresse<Input type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} autoComplete="email" required /></label>
            <label className="field-label">Rolle<select className="form-select" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as StaffAccessRow["role"])}><option value="backoffice">Backoffice</option><option value="admin">Administrator</option><option value="advisor">Beratung – nur zugeordnete Chats</option></select></label>
            <div className="rounded-xl border border-[#dce5f1] bg-[#eef3f9] p-3 text-xs leading-5 text-[#2c4b73]">Mitarbeiterrechte durch Admin · Hauptkonto geschützt.</div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Abbrechen</Button><Button type="submit" disabled={saving} className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover">{saving ? <LoaderCircle className="animate-spin" /> : <UserRoundPlus />} Zugang anlegen</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={advisorOpen} onOpenChange={setAdvisorOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-[#092e5d]">{editingAdvisor ? "Beraterkontakt bearbeiten" : "Beraterkontakt anlegen"}</DialogTitle>
            <DialogDescription>Kontaktprofil; erstellt keinen Portalzugang.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveAdvisor} className="grid gap-4">
            <label className="field-label">Name<Input value={advisorName} onChange={(event) => setAdvisorName(event.target.value)} autoComplete="name" required /></label>
            <label className="field-label">E-Mail-Adresse<Input type="email" value={advisorEmail} onChange={(event) => setAdvisorEmail(event.target.value)} autoComplete="email" disabled={Boolean(editingAdvisor)} required /></label>
            <label className="field-label">Mobilnummer<Input value={advisorMobile} onChange={(event) => setAdvisorMobile(event.target.value)} autoComplete="tel" placeholder="z. B. +49 160 1234567" required /></label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdvisorOpen(false)}>Abbrechen</Button>
              <Button type="submit" disabled={advisorSaving} className="bg-[#092e5d] hover:bg-[#16477c]">{advisorSaving ? <LoaderCircle className="animate-spin" /> : <Save />} Speichern</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(staffToDelete)} onOpenChange={(open) => { if (!open) { setStaffToDelete(null); setStaffDeleteConfirmation(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-[#092e5d]">Mitarbeiterzugang löschen?</DialogTitle><DialogDescription>Entfernt Rolle und Anmeldekonto unwiderruflich. Kundendaten bleiben erhalten.</DialogDescription></DialogHeader>
          <div className="grid gap-2"><label className="field-label">Zur Bestätigung „LÖSCHEN“ eingeben<Input value={staffDeleteConfirmation} onChange={(event) => setStaffDeleteConfirmation(event.target.value)} autoComplete="off" /></label><p className="text-xs leading-5 text-[#9a4a50]">Zugang: {staffToDelete?.full_name || staffToDelete?.email}</p></div>
          <DialogFooter><Button variant="outline" onClick={() => setStaffToDelete(null)}>Abbrechen</Button><Button onClick={() => void removeStaff()} disabled={deletingStaff || staffDeleteConfirmation !== "LÖSCHEN"} className="bg-[#b33d47] text-white hover:bg-[#97323b]">{deletingStaff && <LoaderCircle className="animate-spin" />} Zugang löschen</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryPill({ value, label }: { value: number; label: string }) {
  return <span className="min-w-20 rounded-xl bg-white/9 px-3 py-2 text-center"><strong className="block text-lg text-[#a8c0dc]">{value}</strong><small className="text-white/55">{label}</small></span>;
}


export function ContractWorkspace({ customerId, actorId, canManageDocuments, heading, description, compact = false, onChanged }: { customerId: string; actorId: string; canManageDocuments: boolean; heading: string; description: string; compact?: boolean; onChanged?: () => void }) {
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ContractRow | null>(null);
  const [draft, setDraft] = useState<ContractDraft>(emptyDraft);
  const [customProvider, setCustomProvider] = useState(false);
  const [customProduct, setCustomProduct] = useState(false);
  const [saving, setSaving] = useState(false);
  const [investmentFieldsReady, setInvestmentFieldsReady] = useState(false);
  const [selectedContract, setSelectedContract] = useState<ContractRow | null>(null);
  const {notices,loaded:noticesReady}=useContractDocumentNotices();
  useEffect(()=>{if(canManageDocuments||loading)return;const open=()=>{const target=contractDocumentDestination(location.search,contracts,notices,noticesReady);if(!target)return;if(target.type==='contract')setSelectedContract(contracts.find(c=>c.id===target.id)||null);else if(target.type==='general')document.getElementById('customer-general-documents')?.scrollIntoView({behavior:'smooth',block:'start'});history.replaceState(null,'',consumeContractDocumentLink(location.href));};open();window.addEventListener('la-contract-open',open);return()=>window.removeEventListener('la-contract-open',open);},[contracts,notices,noticesReady,canManageDocuments,loading]);

  const load = async () => {
    setLoading(true);
    try {
      setContracts(await fetchContracts(customerId));
    } catch {
      toast.error("Die Verträge konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void getSupabaseClient().then(client => client.rpc("la_investment_storage_v39")).then(result => { if (active) setInvestmentFieldsReady(!result.error && result.data?.version === 39); }).catch(() => {});
    void fetchContracts(customerId)
      .then((data) => { if (active) setContracts(data); })
      .catch(() => { if (active) toast.error("Die Verträge konnten nicht geladen werden."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customerId]);

  const openNew = () => {
    setEditing(null);
    setDraft(emptyDraft);
    setCustomProvider(false);
    setCustomProduct(false);
    setDialogOpen(true);
  };

  const openEdit = (contract: ContractRow) => {
    setSelectedContract(null);
    setEditing(contract);
    setCustomProvider(!providerOptions.some((provider) => provider === contract.provider));
    setCustomProduct(!productOptions.some((product) => product === contract.product_name));
    setDraft({
      category: contract.category,
      provider: contract.provider,
      product_name: contract.product_name,
      contract_number: contract.contract_number ?? "",
      status: contract.status,
      start_date: contractDateForInput(contract.start_date),
      end_date: contractDateForInput(contract.end_date),
      payment_frequency: contract.payment_frequency,
      contribution: contract.contribution_cents == null ? "" : (contract.contribution_cents / 100).toFixed(2).replace(".", ","),
      notes: contract.notes ?? "",
      current_value: moneyInput(contract.current_value_cents),
      paid_contributions: moneyInput(contract.total_contributions_cents),
      agreed_sum: moneyInput(contract.agreed_contribution_sum_cents),
      valuation_date: contractDateForInput(contract.valuation_date ?? null),
    });
    setDialogOpen(true);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedAmount = draft.contribution.trim().replace(".", "").replace(",", ".");
    const amount = normalizedAmount ? Number(normalizedAmount) : null;
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return toast.error("Bitte einen gültigen Beitrag eingeben.");

    const startDate = normalizeContractDate(draft.start_date);
    const endDate = normalizeContractDate(draft.end_date);
    if (draft.start_date.trim() && !startDate) return toast.error("Bitte den Beginn im Format TT.MM.JJJJ eingeben.");
    if (draft.end_date.trim() && !endDate) return toast.error("Bitte das Laufzeitende im Format TT.MM.JJJJ eingeben.");
    if (startDate && endDate && endDate < startDate) return toast.error("Das Laufzeitende muss nach dem Vertragsbeginn liegen.");

    const valuationDate = normalizeContractDate(draft.valuation_date);
    if (investmentFieldsReady && ((draft.valuation_date.trim() && !valuationDate) || [draft.current_value,draft.paid_contributions,draft.agreed_sum].some(value => value.trim() && readMoney(value) === null))) return toast.error("Bitte die optionalen Investmentwerte und deren Stichtag prüfen.");
    setSaving(true);
    const client = await getSupabaseClient();
    const payload = {
      ...(investmentFieldsReady ? { current_value_cents: readMoney(draft.current_value), total_contributions_cents: readMoney(draft.paid_contributions), agreed_contribution_sum_cents: readMoney(draft.agreed_sum), valuation_date: valuationDate } : {}),
      customer_id: customerId,
      category: draft.category.trim(),
      provider: draft.provider.trim(),
      product_name: draft.product_name.trim(),
      contract_number: draft.contract_number.trim() || null,
      status: draft.status,
      start_date: startDate,
      end_date: endDate,
      payment_frequency: draft.payment_frequency,
      contribution_cents: amount === null ? null : Math.round(amount * 100),
      notes: draft.notes.trim() || null,
    };

    const result = editing
      ? await client.from("contracts").update(payload).eq("id", editing.id).eq("customer_id", customerId)
      : await client.from("contracts").insert({ ...payload, created_by: actorId, updated_by: actorId });

    setSaving(false);
    if (result.error) return toast.error("Der Vertrag konnte nicht gespeichert werden.");
    setDialogOpen(false);
    toast.success(editing ? "Vertrag aktualisiert." : "Vertrag angelegt.");
    await load();
    onChanged?.();
  };

  return (
    <div>
      {!compact && <div className="mb-6"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Vertragsübersicht</p><h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">{heading}</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-[#718195]">{description}</p></div>}
      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div><CardTitle className="text-[#092e5d]">{compact ? heading : "Verträge"}</CardTitle><CardDescription>{compact ? description : `${contracts.length} ${contracts.length === 1 ? "Vertrag" : "Verträge"} im Kundenkonto`}</CardDescription></div>
          <Button onClick={openNew} className="shrink-0 bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Plus /> <span className="hidden sm:inline">Vertrag anlegen</span></Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 rounded-xl bg-[#f4f8fa] p-4 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Verträge werden geladen …</div>
          ) : contracts.length === 0 ? (
            <div className="grid min-h-52 place-items-center rounded-2xl border border-dashed border-[#cbd8df] bg-[#f7fafb] p-6 text-center">
              <div><FileText className="mx-auto size-8 text-[#2c4b73]" /><p className="mt-3 font-bold text-[#173b64]">Noch keine Verträge hinterlegt</p><p className="mt-1 text-sm text-[#718195]">Ersten Vertrag anlegen.</p></div>
            </div>
          ) : (
            <div className="grid gap-3">
              {contracts.map((contract) => <ContractCard key={contract.id} contract={contract} unread={notices.filter(n=>n.contract_id===contract.id).length} onOpen={() => setSelectedContract(contract)} />)}
            </div>
          )}
        </CardContent>
      </Card>

      {!canManageDocuments&&<div id="customer-general-documents" className="mt-5 scroll-mt-20"><CustomerAppDocuments customerId={customerId}/></div>}

      <Sheet open={Boolean(selectedContract)} onOpenChange={(open) => { if (!open) setSelectedContract(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto border-l-0 bg-[#f3f6f8] p-0 sm:max-w-2xl">
          {selectedContract && (
            <>
              <SheetHeader className="bg-[#092e5d] p-5 pr-14 text-white sm:p-7 sm:pr-14">
                <div className="flex items-start gap-4">
                  <ProviderLogo provider={selectedContract.provider} className="size-14 sm:size-16" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={contractStatus(selectedContract.status).className}>{contractStatus(selectedContract.status).label}</Badge>
                      <span className="text-xs font-semibold uppercase tracking-[.1em] text-white/55">{selectedContract.category}</span>
                    </div>
                    <SheetTitle className="mt-3 text-2xl font-bold tracking-tight text-white">{selectedContract.product_name}</SheetTitle>
                    <SheetDescription className="text-white/65">{selectedContract.provider}</SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="space-y-5 p-4 sm:p-6">
                <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
                  <CardContent className="p-5">
                    <div className="grid gap-4 text-sm sm:grid-cols-2">
                      <ContractFact icon={FileText} label="Vertragsnummer" value={selectedContract.contract_number || "Nicht angegeben"} />
                      <ContractFact icon={BadgeEuro} label="Beitrag" value={selectedContract.contribution_cents == null ? "Nicht angegeben" : money.format(selectedContract.contribution_cents / 100)} sub={frequencyLabel(selectedContract.payment_frequency)} />
                      <ContractFact icon={CalendarClock} label="Beginn" value={formatDate(selectedContract.start_date)} />
                      <ContractFact icon={CalendarClock} label="Ablauf" value={formatDate(selectedContract.end_date)} />
                    </div>
                    {selectedContract.notes && (
                      <div className="mt-5 border-t border-[#e2e9ed] pt-4">
                        <p className="text-xs font-medium text-[#82909e]">Notiz zum Vertrag</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#385776]">{selectedContract.notes}</p>
                      </div>
                    )}
                    <Button type="button" variant="outline" onClick={() => openEdit(selectedContract)} className="mt-5">
                      <Pencil /> Vertrag bearbeiten
                    </Button>
                  </CardContent>
                </Card>

                <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
                  <CardContent className="p-5">
                    <CustomerAppDocuments key={selectedContract.id} contractId={selectedContract.id} customerId={customerId} manage={canManageDocuments}/><ContractDocuments contractId={selectedContract.id} customerId={customerId} actorId={actorId} canManage={false} hideWhenEmpty/>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-[#092e5d]">{editing ? "Vertrag bearbeiten" : "Vertrag anlegen"}</DialogTitle>
            <DialogDescription>Pflichtangaben sind Anbieter, Produkt und Kategorie.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <label className="field-label">Kategorie<Input value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} required /></label>
            <label className="field-label">Anbieter
              <select
                className="form-select"
                value={customProvider ? customOption : draft.provider}
                onChange={(event) => {
                  const value = event.target.value;
                  setCustomProvider(value === customOption);
                  setDraft({ ...draft, provider: value === customOption ? "" : value });
                }}
                required
              >
                <option value="" disabled>Bitte auswählen</option>
                {providerOptions.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
                <option value={customOption}>Sonstiger Anbieter …</option>
              </select>
              {customProvider && <Input className="mt-2" value={draft.provider} onChange={(event) => setDraft({ ...draft, provider: event.target.value })} placeholder="Anbieter eingeben" required />}
            </label>
            <label className="field-label">Produkt
              <select
                className="form-select"
                value={customProduct ? customOption : draft.product_name}
                onChange={(event) => {
                  const value = event.target.value;
                  setCustomProduct(value === customOption);
                  setDraft({ ...draft, product_name: value === customOption ? "" : value });
                }}
                required
              >
                <option value="" disabled>Bitte auswählen</option>
                {productGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map((product) => <option key={product} value={product}>{product}</option>)}
                  </optgroup>
                ))}
                <option value={customOption}>Sonstiges Produkt / Tarif …</option>
              </select>
              {customProduct && <Input className="mt-2" value={draft.product_name} onChange={(event) => setDraft({ ...draft, product_name: event.target.value })} placeholder="Produkt oder Tarif eingeben" required />}
            </label>
            <label className="field-label">Vertragsnummer<Input value={draft.contract_number} onChange={(event) => setDraft({ ...draft, contract_number: event.target.value })} /></label>
            <label className="field-label">Status<select className="form-select" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as ContractRow["status"] })}><option value="active">Aktiv</option><option value="pending">In Vorbereitung</option><option value="ended">Beendet</option><option value="cancelled">Gekündigt</option></select></label>
            <label className="field-label">Zahlungsweise<select className="form-select" value={draft.payment_frequency} onChange={(event) => setDraft({ ...draft, payment_frequency: event.target.value as ContractRow["payment_frequency"] })}><option value="monthly">Monatlich</option><option value="quarterly">Vierteljährlich</option><option value="semiannual">Halbjährlich</option><option value="annual">Jährlich</option><option value="single">Einmalig</option><option value="unknown">Noch offen</option></select></label>
            <label className="field-label">Beitrag in Euro<Input inputMode="decimal" value={draft.contribution} onChange={(event) => setDraft({ ...draft, contribution: event.target.value })} placeholder="z. B. 89,50" /></label>
            <span />
            <label className="field-label">Beginn<Input type="text" inputMode="numeric" autoComplete="off" value={draft.start_date} onChange={(event) => setDraft({ ...draft, start_date: event.target.value })} placeholder="TT.MM.JJJJ" /></label>
            <label className="field-label">Laufzeit bis<Input type="text" inputMode="numeric" autoComplete="off" value={draft.end_date} onChange={(event) => setDraft({ ...draft, end_date: event.target.value })} placeholder="TT.MM.JJJJ" /></label>
            {investmentFieldsReady && <details className="rounded-xl border border-[#dce6ec] p-4 sm:col-span-2"><summary className="cursor-pointer text-sm font-bold text-[#173b64]">Bekannte Investmentwerte (optional)</summary><div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="field-label">Guthaben / Depotwert (€)<Input inputMode="decimal" value={draft.current_value} onChange={event => setDraft({...draft,current_value:event.target.value})}/></label>
              <label className="field-label">Bisher selbst eingezahlt (€)<Input inputMode="decimal" value={draft.paid_contributions} onChange={event => setDraft({...draft,paid_contributions:event.target.value})}/></label>
              <label className="field-label">Vereinbarte Beitragssumme (€)<Input inputMode="decimal" value={draft.agreed_sum} onChange={event => setDraft({...draft,agreed_sum:event.target.value})}/></label>
              <label className="field-label">Bewertungsstichtag<Input type="text" inputMode="numeric" placeholder="TT.MM.JJJJ" value={draft.valuation_date} onChange={event => setDraft({...draft,valuation_date:event.target.value})}/></label>
              <p className="text-sm leading-5 text-[#718195] sm:col-span-2">Belegte Werte aus der Standmitteilung verwenden.</p>
            </div></details>}
            <label className="field-label sm:col-span-2">Notiz zum Vertrag<Textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} rows={3} /></label>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Abbrechen</Button>
              <Button type="submit" disabled={saving} className="bg-[#092e5d] hover:bg-[#16477c]">{saving && <LoaderCircle className="animate-spin" />} Speichern</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ContractCard({ contract, onOpen, unread=0 }: { contract: ContractRow; onOpen: () => void;unread?:number }) {
  return (
    <button type="button" onClick={onOpen} className="group w-full rounded-2xl border border-[#e2e9ed] bg-white p-4 text-left transition hover:border-[#a8c0dc] hover:shadow-[0_8px_24px_rgba(18,59,105,.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#40638d] focus-visible:ring-offset-2 sm:p-5" aria-label={`${contract.product_name} öffnen`}>
      <div className="flex items-start gap-3 sm:gap-4">
        <ProviderLogo provider={contract.provider} className="size-12 sm:size-14" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="break-words text-base font-bold text-[#173b64] sm:text-lg">{contract.product_name}</h3>
              <p className="mt-1 truncate text-sm font-medium text-[#718195]">{contract.provider}</p>{unread>0&&<span className="mt-2 inline-block rounded-full bg-[#faecec] px-2 py-1 text-xs font-semibold text-[#9b2638]">{unread} {unread===1?'neues Dokument':'neue Dokumente'}</span>}
            </div>
            <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[#6b7e90] transition group-hover:text-[#2c4b73]">Details <ChevronRight className="size-4" /></span>
          </div>
          <Separator className="my-4" />
          <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <ContractFact icon={FileText} label="Vertragsnummer" value={contract.contract_number || "Nicht angegeben"} />
            <ContractFact icon={BadgeEuro} label="Beitrag" value={contract.contribution_cents == null ? "Nicht angegeben" : money.format(contract.contribution_cents / 100)} sub={frequencyLabel(contract.payment_frequency)} />
            <ContractFact icon={CalendarClock} label="Beginn" value={formatDate(contract.start_date)} />
            <ContractFact icon={CalendarClock} label="Ablauf" value={formatDate(contract.end_date)} />
          </div>
        </div>
      </div>
    </button>
  );
}

function ContractFact({ icon: Icon, label, value, sub }: { icon: typeof FileText; label: string; value: string; sub?: string }) {
  return <div className="flex gap-2"><Icon className="mt-0.5 size-4 shrink-0 text-[#2c4b73]" /><div><p className="text-sm font-medium text-[#82909e]">{label}</p><p className="mt-1 break-words font-semibold text-[#385776]">{value}</p>{sub && <p className="mt-0.5 text-sm text-[#82909e]">{sub}</p>}</div></div>;
}

function MandateList({ mandates }: { mandates: MandateSummary[] }) {
  const [downloadId, setDownloadId] = useState("");

  const download = async (mandate: MandateSummary) => {
    if (!mandate.signed_pdf_path) return;
    setDownloadId(mandate.id);
    const client = await getSupabaseClient();
    const { data, error } = await client.storage.from("loewenass-mandates").createSignedUrl(mandate.signed_pdf_path, 60);
    setDownloadId("");
    if (error || !data?.signedUrl) return toast.error("Das Mandat konnte nicht geöffnet werden.");
    await recordClientActivity("mandate_document_downloaded", mandate.id);
    window.location.assign(data.signedUrl);
  };

  return (
    <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
      <CardHeader><CardTitle className="text-[#092e5d]">Maklermandate des Kunden</CardTitle><CardDescription>Verlauf der Mandatsunterlagen.</CardDescription></CardHeader>
      <CardContent>
        {mandates.length === 0 ? (
          <div className="rounded-xl bg-[#f4f8fa] p-5 text-sm text-[#718195]">Für diesen Kunden wurde noch kein Maklermandat bereitgestellt.</div>
        ) : (
          <div className="grid gap-3">
            {mandates.map((mandate) => (
              <div key={mandate.id} className="flex flex-col gap-3 rounded-xl border border-[#e2e9ed] p-4 sm:flex-row sm:items-center">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eef3f9] text-[#2c4b73]"><ShieldCheck className="size-5" /></span>
                <div className="flex-1"><p className="font-bold text-[#173b64]">Maklerauftrag und Maklervollmacht</p><p className="mt-1 text-xs text-[#718195]">Angelegt am {formatDate(mandate.created_at)}{mandate.signed_at ? ` · bestätigt am ${formatDate(mandate.signed_at)}` : ""}</p></div>
                <Badge className={mandateStatus(mandate.status).className}>{mandateStatus(mandate.status).label}</Badge>
                {mandate.signed_pdf_path && <Button variant="outline" onClick={() => void download(mandate)} disabled={downloadId === mandate.id}>{downloadId === mandate.id ? <LoaderCircle className="animate-spin" /> : <Download />} PDF</Button>}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function contractStatus(status: ContractRow["status"]) {
  if (status === "active") return { label: "Aktiv", className: "border-0 bg-[#eef3f9] text-[#2c4b73]" };
  if (status === "pending") return { label: "In Vorbereitung", className: "border-0 bg-[#fff4dd] text-[#8c6420]" };
  if (status === "cancelled") return { label: "Gekündigt", className: "border-0 bg-[#faecec] text-[#a23c3c]" };
  return { label: "Beendet", className: "border-0 bg-[#eef2f4] text-[#647687]" };
}

function mandateStatus(status: MandateSummary["status"]) {
  if (status === "signed") return { label: "Unterzeichnet", className: "border-0 bg-[#eef3f9] text-[#2c4b73]" };
  if (status === "revoked") return { label: "Widerrufen", className: "border-0 bg-[#faecec] text-[#a23c3c]" };
  return { label: "Entwurf", className: "border-0 bg-[#fff4dd] text-[#8c6420]" };
}

function mandateLabel(status?: MandateSummary["status"]) {
  if (status === "signed") return "unterzeichnet";
  if (status === "revoked") return "widerrufen";
  if (status === "draft") return "Entwurf";
  return "fehlt";
}

function frequencyLabel(value: ContractRow["payment_frequency"]) {
  if (value === "monthly") return "monatlich";
  if (value === "quarterly") return "vierteljährlich";
  if (value === "semiannual") return "halbjährlich";
  if (value === "annual") return "jährlich";
  if (value === "single") return "einmalig";
  return "Zahlungsweise offen";
}

function formatDate(value: string | null) {
  if (!value) return "Nicht angegeben";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("de-DE").format(date);
}

function contractDateForInput(value: string | null) {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}

function normalizeContractDate(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const german = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(trimmed);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  const year = Number(german?.[3] ?? iso?.[1]);
  const month = Number(german?.[2] ?? iso?.[2]);
  const day = Number(german?.[1] ?? iso?.[3]);
  if (!year || !month || !day) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function initials(value: string) {
  return value.replace(/@.*/, "").trim().split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "LA";
}
