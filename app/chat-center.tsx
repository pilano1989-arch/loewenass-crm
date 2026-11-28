"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { BellRing, LoaderCircle, MessageCircle, RefreshCw, Send, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { AppProfile } from "./auth-gate";
import { getSupabaseClient } from "./supabase";
import {AddressChangeDialog} from './crm-address-change';
import {CustomerAsanaDialog} from './crm-asana-dialogs';

type ChatThread = {
  customer_id: string;
  customer_name: string;
  customer_email: string;
  advisor_email: string | null;
  last_activity_at: string | null;
  last_preview: string | null;
  unread_count: number;
};

type ChatMessage = {
  id: string;
  customer_id: string;
  sender_id: string | null;
  sender_role: "customer" | "staff";
  sender_name: string;
  body: string;
  created_at: string;
};

type SystemNotification = {
  id: string;
  customer_id: string;
  event_label: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
};

type TimelineItem =
  | (ChatMessage & { kind: "message" })
  | (SystemNotification & { kind: "system" });

export function ChatNotificationButton({ active, onOpen }: { active: boolean; onOpen: () => void }) {
  const [unread, setUnread] = useState(0);
  const unreadRequest = useRef(0);

  const loadUnread = useCallback(async () => {
    const generation = ++unreadRequest.current;
    const client = await getSupabaseClient();
    const { data, error } = await client.rpc("la_chat_unread_total_v30");
    if (!error && generation === unreadRequest.current) setUnread(Number(data ?? 0));
  }, []);

  useEffect(() => {
    let mounted = true;
    let channel: RealtimeChannel | undefined;
    // Initial unread state is loaded once after authentication is available.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadUnread();
    const interval = window.setInterval(() => void loadUnread(), 15_000);
    const readConfirmed = () => void loadUnread();
    window.addEventListener('la-chat-read', readConfirmed);

    void getSupabaseClient().then((client) => {
      if (!mounted) return;
      channel = client
        .channel("loewenass-chat-unread-v30")
        .on("postgres_changes", { event: "*", schema: "public", table: "la_chat_messages_v30" }, () => void loadUnread())
        .on("postgres_changes", { event: "*", schema: "public", table: "la_system_notifications_v30" }, () => void loadUnread())
        .subscribe();
    });

    return () => {
      mounted = false;
      unreadRequest.current++;
      window.removeEventListener('la-chat-read', readConfirmed);
      window.clearInterval(interval);
      if (channel) void channel.unsubscribe();
    };
  }, [loadUnread]);

  return (
    <Button
      type="button"
      variant={active ? "default" : "outline"} aria-pressed={active}
      size="sm"
      onClick={onOpen}
      className={active ? "relative h-9 shrink-0 bg-[#092e5d] hover:bg-[#16477c]" : "relative h-9 shrink-0 border-[#cbd8e0] px-2.5 text-[#123b69] hover:bg-[#eef3f9]"}
      aria-label={unread > 0 ? `${unread} ungelesene Nachrichten und Hinweise` : "Nachrichten öffnen"}
    >
      <MessageCircle className="size-4" />
      <span className="hidden sm:inline">Nachrichten</span>
      {unread > 0 && (
        <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-[#d64652] px-1 text-[10px] font-black leading-5 text-white shadow">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Button>
  );
}

export default function ChatCenter({ profile }: { profile: AppProfile }) {
  const internalUser = profile.role !== "customer";
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(profile.role === "customer" ? profile.id : typeof window!=="undefined"?new URLSearchParams(window.location.search).get("customer")||"":"");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [body, setBody] = useState("");
  const [addressReceipt,setAddressReceipt]=useState('');
  const [asanaMessage,setAsanaMessage]=useState('');
  useEffect(()=>{setAsanaMessage('');setAddressReceipt('');},[selectedCustomerId]);
  const [loading, setLoading] = useState(true);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [setupMissing, setSetupMissing] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const conversationRequest=useRef(0),threadRequest=useRef(0);

  const loadThreads = useCallback(async () => {
    const generation=++threadRequest.current;
    const client = await getSupabaseClient();
    const { data, error } = await client.rpc("la_chat_threads_v30");
    if(generation!==threadRequest.current)return;
    if (error) {
      setThreads([]);setMessages([]);setNotifications([]);setSetupMissing(true);
      setLoading(false);
      return;
    }
    const nextThreads = ((data as ChatThread[] | null) ?? []).map((thread) => ({
      ...thread,
      unread_count: Number(thread.unread_count ?? 0),
    }));
    setThreads(nextThreads);
    setSetupMissing(false);
    setLoading(false);
    setSelectedCustomerId((current) => nextThreads.some(t=>t.customer_id===current)?current:nextThreads[0]?.customer_id || "");
  }, []);

  const loadConversation = useCallback(async (customerId: string, quiet = false) => {
    if (!customerId) return;
    const generation=++conversationRequest.current;
    if (!quiet) {setConversationLoading(true);setMessages([]);setNotifications([]);}
    const client = await getSupabaseClient();
    const requests = [
      client
        .from("la_chat_messages_v30")
        .select("id,customer_id,sender_id,sender_role,sender_name,body,created_at")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: true })
        .limit(400),
      internalUser
        ? client
            .from("la_system_notifications_v30")
            .select("id,customer_id,event_label,entity_type,entity_id,created_at")
            .eq("customer_id", customerId)
            .order("created_at", { ascending: true })
            .limit(400)
        : Promise.resolve({ data: [], error: null }),
    ] as const;
    const [messageResult, notificationResult] = await Promise.all(requests);
    if(generation!==conversationRequest.current)return;

    if (messageResult.error || notificationResult.error) {
      setMessages([]);setNotifications([]);
      if (!quiet) toast.error("Der Chat konnte nicht vollständig geladen werden.");
      setConversationLoading(false);
      return;
    }

    setMessages((messageResult.data as ChatMessage[] | null) ?? []);
    setNotifications((notificationResult.data as SystemNotification[] | null) ?? []);
    const marked = await client.rpc("la_mark_chat_read_v30", { p_customer_id: customerId });
    if(generation!==conversationRequest.current)return;
    if(!marked.error){
      setThreads((current) => current.map((thread) => thread.customer_id === customerId ? { ...thread, unread_count: 0 } : thread));
      window.dispatchEvent(new Event('la-chat-read'));
    }
    setConversationLoading(false);
  }, [internalUser]);

  useEffect(() => {
    // Initial thread state is loaded once after the authenticated role is known.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (!selectedCustomerId || setupMissing) {setMessages([]);setNotifications([]);return;}
    // Changing the selected customer intentionally replaces the visible thread.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadConversation(selectedCustomerId);
    const interval = window.setInterval(() => {
      void loadConversation(selectedCustomerId, true);
      void loadThreads();
    }, 15_000);
    return () => {conversationRequest.current++;window.clearInterval(interval);};
  }, [loadConversation, loadThreads, selectedCustomerId, setupMissing]);

  useEffect(() => {
    if (!selectedCustomerId || setupMissing) return;
    let mounted = true;
    let channel: RealtimeChannel | undefined;
    void getSupabaseClient().then((client) => {
      if (!mounted) return;
      channel = client
        .channel(`loewenass-chat-v30-${profile.id}-${selectedCustomerId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "la_chat_messages_v30", filter: `customer_id=eq.${selectedCustomerId}` }, () => {
          void loadConversation(selectedCustomerId, true);
          void loadThreads();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "la_system_notifications_v30", filter: `customer_id=eq.${selectedCustomerId}` }, () => {
          void loadConversation(selectedCustomerId, true);
          void loadThreads();
        })
        .subscribe();
    });
    return () => {
      mounted = false;
      if (channel) void channel.unsubscribe();
    };
  }, [loadConversation, loadThreads, profile.id, selectedCustomerId, setupMissing]);

  const timeline = useMemo<TimelineItem[]>(() => [
    ...messages.map((message) => ({ ...message, kind: "message" as const })),
    ...notifications.map((notification) => ({ ...notification, kind: "system" as const })),
  ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()), [messages, notifications]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [timeline.length]);

  const selectedThread = threads.find((thread) => thread.customer_id === selectedCustomerId) ?? null;

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = body.trim();
    if (!message || !selectedCustomerId || message.length > 4000) return;
    setSending(true);
    const client = await getSupabaseClient();
    const { error } = await client.from("la_chat_messages_v30").insert({
      customer_id: selectedCustomerId,
      body: message,
    });
    setSending(false);
    if (error) return toast.error("Die Nachricht konnte nicht gesendet werden.");
    setBody("");
    await loadConversation(selectedCustomerId, true);
    await loadThreads();
  };

  if (setupMissing) {
    return (
      <Card className="border border-[#efd59c] bg-[#fff9ec] shadow-none">
        <CardContent className="p-5 text-sm leading-6 text-[#755c2c]">
          Der geschützte Chat wird nach dem einmaligen Query <strong>LoewenAss_V30_Chat_und_Systemmeldungen.sql</strong> freigeschaltet. Die übrige App bleibt unverändert nutzbar.
        </CardContent>
      </Card>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Direkter Draht</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#092e5d]">Nachrichten</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#718195]">
            {internalUser ? "Kundennachrichten beantworten und Änderungen als interne Systemhinweise nachvollziehen." : "Schreibe deinem LöwenAss-Team direkt und geschützt über die App."}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => { void loadThreads(); if (selectedCustomerId) void loadConversation(selectedCustomerId); }}>
          <RefreshCw className="size-4" /> Aktualisieren
        </Button>
      </div>

      <div className={internalUser ? "grid min-h-[620px] overflow-hidden rounded-[1.4rem] bg-white shadow-[0_12px_40px_rgba(18,59,105,.09)] lg:grid-cols-[330px_1fr]" : "mx-auto min-h-[620px] max-w-4xl overflow-hidden rounded-[1.4rem] bg-white shadow-[0_12px_40px_rgba(18,59,105,.09)]"}>
        {internalUser && (
          <aside className="border-b border-[#e1e8ec] bg-[#f8fafb] lg:border-b-0 lg:border-r">
            <div className="border-b border-[#e1e8ec] px-5 py-4">
              <p className="font-bold text-[#123b69]">Kundenchats</p>
              <p className="mt-1 text-sm text-[#778798]">{profile.role === "advisor" ? "Nur zugeordnete Kunden" : `${threads.length} aktive Kunden`}</p>
            </div>
            <div className="max-h-64 overflow-y-auto p-2 lg:max-h-[552px]">
              {loading ? (
                <div className="flex items-center gap-2 p-4 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Chats werden geladen …</div>
              ) : threads.length === 0 ? (
                <div className="m-2 rounded-xl bg-white p-4 text-sm leading-6 text-[#718195]">Noch kein zugeordneter Kundenchat vorhanden.</div>
              ) : threads.map((thread) => (
                <button
                  key={thread.customer_id}
                  type="button"
                  onClick={() => setSelectedCustomerId(thread.customer_id)}
                  className={`mb-1 flex w-full items-start gap-3 rounded-xl p-3 text-left transition ${thread.customer_id === selectedCustomerId ? "bg-[#eef3f9]" : "hover:bg-white"}`}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#092e5d] text-xs font-bold text-white">{initials(thread.customer_name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <strong className="truncate text-sm text-[#173b64]">{thread.customer_name}</strong>
                      {thread.unread_count > 0 && <Badge className="min-w-5 justify-center border-0 bg-[#d64652] px-1.5 text-white">{thread.unread_count}</Badge>}
                    </span>
                    <span className="mt-1 block truncate text-xs text-[#81909e]">{thread.last_preview || thread.customer_email}</span>
                  </span>
                </button>
              ))}
            </div>
          </aside>
        )}

        <section className="flex min-h-[620px] min-w-0 flex-col">
          <div className="flex items-center gap-3 border-b border-[#e1e8ec] px-4 py-4 sm:px-6">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#eef3f9] text-[#2c4b73]"><UserRound className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-[#123b69]">{internalUser ? selectedThread?.customer_name || "Kundenchat auswählen" : "Löwen Assurance Team"}</p>
              <p className="truncate text-sm text-[#81909e]">{internalUser ? selectedThread?.customer_email || "" : "Persönlich, geschützt und direkt"}</p>
            </div>
            <ShieldCheck className="size-5 text-[#2c4b73]" aria-label="Geschützter Chat" />
          </div>

          <div className="flex-1 overflow-y-auto bg-[#f5f8fa] px-3 py-5 sm:px-6">
            {conversationLoading ? (
              <div className="flex h-full min-h-64 items-center justify-center gap-2 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Nachrichten werden geladen …</div>
            ) : !selectedCustomerId ? (
              <div className="grid h-full min-h-64 place-items-center text-center text-sm text-[#718195]">Bitte links einen Kundenchat auswählen.</div>
            ) : timeline.length === 0 ? (
              <div className="grid h-full min-h-64 place-items-center text-center">
                <div>
                  <MessageCircle className="mx-auto size-9 text-[#6e91b9]" />
                  <p className="mt-3 font-bold text-[#173b64]">Noch keine Nachrichten</p>
                  <p className="mt-1 text-sm text-[#718195]">Schreibe deine erste Nachricht.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {timeline.map((item) => item.kind === "system" ? (
                  <div key={`system-${item.id}`} className="mx-auto flex max-w-2xl items-start gap-2 rounded-xl border border-[#efd59c] bg-[#fff9ec] px-3 py-2.5 text-xs leading-5 text-[#755c2c]">
                    <BellRing className="mt-0.5 size-4 shrink-0" />
                    <span className="flex-1"><strong>Systemhinweis:</strong> {item.event_label}{['admin','backoffice'].includes(profile.role)&&['address_change','master_change'].includes(item.entity_type)&&item.entity_id&&<Button type="button" size="sm" variant="outline" className="mt-2 block" onClick={()=>setAddressReceipt(item.entity_id!)}>Änderung bearbeiten</Button>}</span>
                    <time className="shrink-0 text-[10px] text-[#9a8254]">{formatDateTime(item.created_at)}</time>
                  </div>
                ) : (
                  <div key={`message-${item.id}`} className={`flex ${item.sender_id === profile.id ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[72%] ${item.sender_id === profile.id ? "rounded-br-md bg-[#0b3d70] text-white" : "rounded-bl-md border border-[#e0e7eb] bg-white text-[#294965]"}`}>
                      <p className={`mb-1 text-[10px] font-bold uppercase tracking-[.08em] ${item.sender_id === profile.id ? "text-[#a8c0dc]" : "text-[#2c4b73]"}`}>{item.sender_name}</p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-6">{item.body}</p>
                      {internalUser&&item.sender_role==='customer'&&<Button size="sm" variant="outline" className="mt-2" onClick={()=>setAsanaMessage(item.id)}>Asana-Aufgabe</Button>}
                      <time className={`mt-1.5 block text-right text-[10px] ${item.sender_id === profile.id ? "text-white/48" : "text-[#8493a0]"}`}>{formatDateTime(item.created_at)}</time>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
            )}
          </div>

          <form onSubmit={sendMessage} className="border-t border-[#e1e8ec] bg-white p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value.slice(0, 4000))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                disabled={!selectedCustomerId || sending}
                placeholder="Nachricht schreiben …"
                rows={2}
                className="min-h-11 resize-none"
              />
              <Button type="submit" disabled={!selectedCustomerId || !body.trim() || sending} className="h-11 shrink-0 bg-brand-action px-4 font-bold text-[#052d58] hover:bg-brand-action-hover">
                {sending ? <LoaderCircle className="animate-spin" /> : <Send />} <span className="hidden sm:inline">Senden</span>
              </Button>
            </div>
            <p className="mt-2 text-[10px] text-[#8896a4]">Keine Passwörter oder Gesundheitsdaten senden.</p>
          </form>
        </section>
      </div>
      {addressReceipt&&['admin','backoffice'].includes(profile.role)&&<AddressChangeDialog key={selectedCustomerId+addressReceipt} customerId={selectedCustomerId} receiptId={addressReceipt} onClose={()=>setAddressReceipt('')}/>}
      {asanaMessage&&internalUser&&<CustomerAsanaDialog key={asanaMessage} messageId={asanaMessage} onClose={()=>setAsanaMessage('')}/>}
    </div>
  );
}

function initials(value: string) {
  return value.trim().split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "LA";
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
