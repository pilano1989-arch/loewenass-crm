"use client";

import { useEffect, useState } from "react";
import { Download, Eye, FileText, LoaderCircle, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSupabaseClient } from "./supabase";
import { recordClientActivity } from "./audit-client";

const DOCUMENT_BUCKET = "loewenass-contract-documents";
const MAX_FILE_SIZE = 10 * 1024 * 1024;

type ContractDocument = {
  id: string;
  contract_id: string;
  customer_id: string;
  display_name: string;
  file_name: string;
  storage_path: string;
  mime_type: "application/pdf";
  file_size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

export function ContractDocuments({
  contractId,
  customerId,
  actorId,
  canManage,
  hideWhenEmpty=false,
}: {
  contractId: string;
  customerId: string;
  actorId: string;
  canManage: boolean;
  hideWhenEmpty?:boolean;
}) {
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState("");
  const [deleteCandidate, setDeleteCandidate] = useState<ContractDocument | null>(null);
  const [previewDocument, setPreviewDocument] = useState<ContractDocument | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);

  const load = async () => {
    const client = await getSupabaseClient();
    const { data, error } = await client
      .from("contract_documents")
      .select("id,contract_id,customer_id,display_name,file_name,storage_path,mime_type,file_size_bytes,uploaded_by,created_at,updated_at")
      .eq("contract_id", contractId)
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    setDocuments((data as ContractDocument[] | null) ?? []);
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client
          .from("contract_documents")
          .select("id,contract_id,customer_id,display_name,file_name,storage_path,mime_type,file_size_bytes,uploaded_by,created_at,updated_at")
          .eq("contract_id", contractId)
          .eq("customer_id", customerId)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (active) setDocuments((data as ContractDocument[] | null) ?? []);
      } catch {
        if (active) toast.error("Die Vertragsdokumente konnten nicht geladen werden.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [contractId, customerId]);

  const validatePdf = (file: File) => {
    const hasPdfExtension = file.name.toLowerCase().endsWith(".pdf");
    const hasPdfMimeType = !file.type || file.type === "application/pdf";
    if (!hasPdfExtension || !hasPdfMimeType) {
      toast.error("Bitte ausschließlich eine PDF-Datei auswählen.");
      return false;
    }
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      toast.error("Die PDF muss größer als 0 Byte und höchstens 10 MB groß sein.");
      return false;
    }
    return true;
  };

  const uploadNew = async (file: File) => {
    if (!canManage || !validatePdf(file)) return;
    const documentId = crypto.randomUUID();
    const storagePath = `${customerId}/${contractId}/${documentId}.pdf`;
    setPendingId("new");
    const client = await getSupabaseClient();
    const uploadResult = await client.storage.from(DOCUMENT_BUCKET).upload(storagePath, file, {
      contentType: "application/pdf",
      upsert: false,
    });
    if (uploadResult.error) {
      setPendingId("");
      return toast.error("Die PDF konnte nicht hochgeladen werden.");
    }

    const displayName = file.name.replace(/\.pdf$/i, "").trim() || "Vertragsdokument";
    const { error } = await client.from("contract_documents").insert({
      id: documentId,
      contract_id: contractId,
      customer_id: customerId,
      display_name: displayName.slice(0, 160),
      file_name: file.name.slice(0, 255),
      storage_path: storagePath,
      mime_type: "application/pdf",
      file_size_bytes: file.size,
      uploaded_by: actorId,
    });

    if (error) {
      await client.storage.from(DOCUMENT_BUCKET).remove([storagePath]);
      setPendingId("");
      return toast.error("Die PDF konnte dem Vertrag nicht zugeordnet werden.");
    }

    await load();
    setPendingId("");
    toast.success("Vertragsdokument hochgeladen.");
  };

  const replace = async (document: ContractDocument, file: File) => {
    if (!canManage || !validatePdf(file)) return;
    setPendingId(document.id);
    const client = await getSupabaseClient();
    const uploadResult = await client.storage.from(DOCUMENT_BUCKET).upload(document.storage_path, file, {
      contentType: "application/pdf",
      upsert: true,
    });
    if (uploadResult.error) {
      setPendingId("");
      return toast.error("Die PDF konnte nicht ausgetauscht werden.");
    }

    const displayName = file.name.replace(/\.pdf$/i, "").trim() || "Vertragsdokument";
    const { error } = await client
      .from("contract_documents")
      .update({
        display_name: displayName.slice(0, 160),
        file_name: file.name.slice(0, 255),
        file_size_bytes: file.size,
        mime_type: "application/pdf",
      })
      .eq("id", document.id)
      .eq("contract_id", contractId);

    if (error) {
      setPendingId("");
      return toast.error("Die neue PDF wurde gespeichert, aber ihre Dateiangaben konnten nicht aktualisiert werden.");
    }
    await load();
    setPendingId("");
    toast.success("Vertragsdokument ausgetauscht.");
  };

  const download = async (document: ContractDocument) => {
    setPendingId(document.id);
    const client = await getSupabaseClient();
    const { data, error } = await client.storage
      .from(DOCUMENT_BUCKET)
      .createSignedUrl(document.storage_path, 60, { download: document.file_name });
    setPendingId("");
    if (error || !data?.signedUrl) return toast.error("Das Vertragsdokument konnte nicht heruntergeladen werden.");
    await recordClientActivity("contract_document_downloaded", document.id);
    window.location.assign(data.signedUrl);
  };

  const preview = async (document: ContractDocument) => {
    setPreviewDocument(document);
    setPreviewUrl("");
    setPreviewLoading(true);
    const client = await getSupabaseClient();
    const { data, error } = await client.storage
      .from(DOCUMENT_BUCKET)
      .createSignedUrl(document.storage_path, 300);
    setPreviewLoading(false);
    if (error || !data?.signedUrl) {
      setPreviewDocument(null);
      return toast.error("Die Vorschau konnte nicht geöffnet werden.");
    }
    setPreviewUrl(data.signedUrl);
  };

  const remove = async () => {
    if (!canManage || !deleteCandidate) return;
    const document = deleteCandidate;
    setDeleteCandidate(null);
    setPendingId(document.id);
    const client = await getSupabaseClient();
    const { error } = await client
      .from("contract_documents")
      .delete()
      .eq("id", document.id)
      .eq("contract_id", contractId);
    if (error) {
      setPendingId("");
      return toast.error("Das Vertragsdokument konnte nicht gelöscht werden.");
    }

    const storageResult = await client.storage.from(DOCUMENT_BUCKET).remove([document.storage_path]);
    await load();
    setPendingId("");
    if (storageResult.error) {
      return toast.warning("Der Dokumenteintrag wurde entfernt. Die private Speicherdatei muss technisch nachbereinigt werden.");
    }
    toast.success("Vertragsdokument gelöscht.");
  };

  if(hideWhenEmpty&&!loading&&!documents.length)return null;
  return (
    <div className="mt-5 border-t border-[#e2e9ed] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#173b64]">Vertragsdokumente</p>
          <p className="mt-0.5 text-xs text-[#82909e]">Private PDF-Dateien, maximal 10 MB pro Dokument.</p>
        </div>
        {canManage && (
          <Button asChild size="sm" variant="outline" disabled={pendingId === "new"}>
            <label className="cursor-pointer">
              {pendingId === "new" ? <LoaderCircle className="animate-spin" /> : <Upload />}
              PDF hochladen
              <input
                className="sr-only"
                type="file"
                accept="application/pdf,.pdf"
                disabled={pendingId === "new"}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void uploadNew(file);
                }}
              />
            </label>
          </Button>
        )}
      </div>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#f4f8fa] px-4 py-3 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Dokumente werden geladen …</div>
      ) : documents.length === 0 ? (
        <div className="mt-3 rounded-xl bg-[#f4f8fa] px-4 py-3 text-sm text-[#718195]">Für diesen Vertrag ist noch kein PDF hinterlegt.</div>
      ) : (
        <div className="mt-3 grid gap-2">
          {documents.map((document) => (
            <div key={document.id} className="flex flex-col gap-3 rounded-xl border border-[#e2e9ed] bg-[#f9fbfc] p-3 sm:flex-row sm:items-center">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eef3f9] text-[#2c4b73]"><FileText className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-[#173b64]">{document.display_name}</p>
                <p className="mt-0.5 text-xs text-[#82909e]">{formatFileSize(document.file_size_bytes)} · Stand {formatDocumentDate(document.updated_at)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={previewLoading && previewDocument?.id === document.id} onClick={() => void preview(document)}>
                  {previewLoading && previewDocument?.id === document.id ? <LoaderCircle className="animate-spin" /> : <Eye />}
                  Vorschau
                </Button>
                <Button size="sm" variant="outline" disabled={pendingId === document.id} onClick={() => void download(document)}>
                  {pendingId === document.id ? <LoaderCircle className="animate-spin" /> : <Download />}
                  Herunterladen
                </Button>
                {canManage && (
                  <>
                    <Button asChild size="sm" variant="outline" disabled={pendingId === document.id}>
                      <label className="cursor-pointer">
                        <RefreshCw /> Austauschen
                        <input
                          className="sr-only"
                          type="file"
                          accept="application/pdf,.pdf"
                          disabled={pendingId === document.id}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.currentTarget.value = "";
                            if (file) void replace(document, file);
                          }}
                        />
                      </label>
                    </Button>
                    <Button size="icon-sm" variant="outline" disabled={pendingId === document.id} onClick={() => setDeleteCandidate(document)} aria-label={`${document.display_name} löschen`} className="text-[#9a343d] hover:text-[#9a343d]">
                      <Trash2 />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <AlertDialog open={Boolean(deleteCandidate)} onOpenChange={(open) => { if (!open) setDeleteCandidate(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Vertragsdokument löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              „{deleteCandidate?.display_name}“ wird aus dem Kundenkonto und aus dem privaten Speicher entfernt. Dieser Vorgang kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void remove()}>Endgültig löschen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={Boolean(previewDocument)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewDocument(null);
            setPreviewUrl("");
            setPreviewLoading(false);
          }
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-hidden p-4 sm:max-w-5xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="pr-8 text-[#092e5d]">{previewDocument?.display_name || "Vertragsdokument"}</DialogTitle>
            <DialogDescription>PDF-Vorschau.</DialogDescription>
          </DialogHeader>
          <div className="grid h-[70dvh] place-items-center overflow-hidden rounded-xl border border-[#dce6eb] bg-[#eef3f6]">
            {previewLoading || !previewUrl ? (
              <div className="flex items-center gap-2 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Vorschau wird geladen …</div>
            ) : (
              <iframe className="size-full bg-white" src={previewUrl} title={`Vorschau: ${previewDocument?.display_name || "Vertragsdokument"}`} />
            )}
          </div>
          {previewDocument && (
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => void download(previewDocument)}><Download /> PDF herunterladen</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function formatDocumentDate(value: string) {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
}
