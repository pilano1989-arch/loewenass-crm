"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Download,
  Eye,
  FileText,
  LoaderCircle,
  NotebookPen,
  Paperclip,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { getSupabaseClient } from "./supabase";
import { recordClientActivity } from "./audit-client";

const CONSULTATION_BUCKET = "loewenass-consultation-files";
const MAX_FILE_SIZE = 10 * 1024 * 1024;

type ConsultationNote = {
  id: string;
  customer_id: string;
  note_date: string;
  title: string | null;
  note: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

type ConsultationFile = {
  id: string;
  note_id: string;
  customer_id: string;
  display_name: string;
  file_name: string;
  storage_path: string;
  mime_type: "application/pdf";
  file_size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
};

type NoteDraft = {
  noteDate: string;
  title: string;
  note: string;
};

export function ConsultationNotes({
  customerId,
  customerName,
  customerEmail,
  actorId,
}: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  actorId: string;
}) {
  const [notes, setNotes] = useState<ConsultationNote[]>([]);
  const [files, setFiles] = useState<ConsultationFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupMissing, setSetupMissing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<ConsultationNote | null>(null);
  const [draft, setDraft] = useState<NoteDraft>(() => emptyDraft());
  const [saving, setSaving] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState("");
  const [deleteNote, setDeleteNote] = useState<ConsultationNote | null>(null);
  const [pendingFileId, setPendingFileId] = useState("");
  const [deleteFile, setDeleteFile] = useState<ConsultationFile | null>(null);
  const [previewFile, setPreviewFile] = useState<ConsultationFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);

  const filesByNote = useMemo(() => {
    const grouped = new Map<string, ConsultationFile[]>();
    for (const file of files) grouped.set(file.note_id, [...(grouped.get(file.note_id) ?? []), file]);
    return grouped;
  }, [files]);

  const load = async () => {
    const client = await getSupabaseClient();
    const [noteResult, fileResult] = await Promise.all([
      client
        .from("la_consultation_notes_v32")
        .select("id,customer_id,note_date,title,note,created_by,updated_by,created_at,updated_at")
        .eq("customer_id", customerId)
        .order("note_date", { ascending: false })
        .order("created_at", { ascending: false }),
      client
        .from("la_consultation_note_files_v32")
        .select("id,note_id,customer_id,display_name,file_name,storage_path,mime_type,file_size_bytes,uploaded_by,created_at")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false }),
    ]);

    if (noteResult.error || fileResult.error) {
      const error = noteResult.error ?? fileResult.error;
      setSetupMissing(isMissingConsultationSetup(error));
      throw error;
    }

    setSetupMissing(false);
    setNotes((noteResult.data as ConsultationNote[] | null) ?? []);
    setFiles((fileResult.data as ConsultationFile[] | null) ?? []);
  };

  useEffect(() => {
    let active = true;
    void load()
      .catch((error) => {
        if (active && !isMissingConsultationSetup(error)) toast.error("Die Beratungsnotizen konnten nicht geladen werden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
    // load intentionally follows the selected customer only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const openNew = () => {
    setEditingNote(null);
    setDraft(emptyDraft());
    setEditorOpen(true);
  };

  const openEdit = (note: ConsultationNote) => {
    setEditingNote(note);
    setDraft({ noteDate: note.note_date, title: note.title ?? "", note: note.note });
    setEditorOpen(true);
  };

  const saveNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const noteText = draft.note.trim();
    if (!noteText) return toast.error("Bitte eine Gesprächsnotiz eingeben.");
    if (!draft.noteDate) return toast.error("Bitte das Gesprächsdatum angeben.");
    if (draft.noteDate > todayValue()) return toast.error("Das Gesprächsdatum darf nicht in der Zukunft liegen.");

    setSaving(true);
    const client = await getSupabaseClient();
    const payload = {
      customer_id: customerId,
      note_date: draft.noteDate,
      title: draft.title.trim() || null,
      note: noteText,
      updated_by: actorId,
    };
    const result = editingNote
      ? await client.from("la_consultation_notes_v32").update(payload).eq("id", editingNote.id).eq("customer_id", customerId)
      : await client.from("la_consultation_notes_v32").insert({ ...payload, created_by: actorId });
    setSaving(false);

    if (result.error) {
      setSetupMissing(isMissingConsultationSetup(result.error));
      return toast.error("Die Beratungsnotiz konnte nicht gespeichert werden.");
    }

    setEditorOpen(false);
    await load();
    toast.success(editingNote ? "Beratungsnotiz aktualisiert." : "Beratungsnotiz gespeichert.");
  };

  const uploadFile = async (note: ConsultationNote, file: File) => {
    if (!validatePdf(file)) return;
    const fileId = crypto.randomUUID();
    const storagePath = `${customerId}/${note.id}/${fileId}.pdf`;
    setPendingFileId(`new:${note.id}`);
    const client = await getSupabaseClient();
    const uploadResult = await client.storage.from(CONSULTATION_BUCKET).upload(storagePath, file, {
      contentType: "application/pdf",
      upsert: false,
    });
    if (uploadResult.error) {
      setPendingFileId("");
      return toast.error("Die PDF-Datei konnte nicht hochgeladen werden.");
    }

    const displayName = file.name.replace(/\.pdf$/i, "").trim() || "Gesprächsunterlage";
    const { error } = await client.from("la_consultation_note_files_v32").insert({
      id: fileId,
      note_id: note.id,
      customer_id: customerId,
      display_name: displayName.slice(0, 160),
      file_name: file.name.slice(0, 255),
      storage_path: storagePath,
      mime_type: "application/pdf",
      file_size_bytes: file.size,
      uploaded_by: actorId,
    });
    if (error) {
      await client.storage.from(CONSULTATION_BUCKET).remove([storagePath]);
      setPendingFileId("");
      return toast.error("Die PDF-Datei konnte der Beratungsnotiz nicht zugeordnet werden.");
    }

    await load();
    setPendingFileId("");
    toast.success("Gesprächsunterlage hochgeladen.");
  };

  const openPreview = async (file: ConsultationFile) => {
    setPreviewFile(file);
    setPreviewUrl("");
    setPreviewLoading(true);
    const client = await getSupabaseClient();
    const { data, error } = await client.storage.from(CONSULTATION_BUCKET).createSignedUrl(file.storage_path, 300);
    setPreviewLoading(false);
    if (error || !data?.signedUrl) {
      setPreviewFile(null);
      return toast.error("Die Vorschau konnte nicht geöffnet werden.");
    }
    setPreviewUrl(data.signedUrl);
  };

  const downloadFile = async (file: ConsultationFile) => {
    setPendingFileId(file.id);
    const client = await getSupabaseClient();
    const { data, error } = await client.storage.from(CONSULTATION_BUCKET).createSignedUrl(file.storage_path, 60, { download: file.file_name });
    setPendingFileId("");
    if (error || !data?.signedUrl) return toast.error("Die Gesprächsunterlage konnte nicht heruntergeladen werden.");
    await recordClientActivity("consultation_attachment_downloaded", file.id);
    window.location.assign(data.signedUrl);
  };

  const removeFile = async () => {
    if (!deleteFile) return;
    const file = deleteFile;
    setDeleteFile(null);
    setPendingFileId(file.id);
    const client = await getSupabaseClient();
    const storageResult = await client.storage.from(CONSULTATION_BUCKET).remove([file.storage_path]);
    if (storageResult.error) {
      setPendingFileId("");
      return toast.error("Die private Speicherdatei konnte nicht gelöscht werden.");
    }
    const { error } = await client.from("la_consultation_note_files_v32").delete().eq("id", file.id).eq("customer_id", customerId);
    if (error) {
      setPendingFileId("");
      return toast.warning("Die Datei wurde gelöscht, der Listeneintrag muss aber technisch nachbereinigt werden.");
    }
    await load();
    setPendingFileId("");
    toast.success("Gesprächsunterlage gelöscht.");
  };

  const removeNote = async () => {
    if (!deleteNote) return;
    const note = deleteNote;
    const attachments = filesByNote.get(note.id) ?? [];
    setDeleteNote(null);
    setDeletingNoteId(note.id);
    const client = await getSupabaseClient();

    if (attachments.length > 0) {
      const storageResult = await client.storage
        .from(CONSULTATION_BUCKET)
        .remove(attachments.map((file) => file.storage_path));
      if (storageResult.error) {
        setDeletingNoteId("");
        return toast.error("Die Beratungsnotiz wurde nicht gelöscht, weil zugehörige PDF-Dateien nicht entfernt werden konnten.");
      }
    }

    const { error } = await client
      .from("la_consultation_notes_v32")
      .delete()
      .eq("id", note.id)
      .eq("customer_id", customerId);
    if (error) {
      setDeletingNoteId("");
      return attachments.length > 0
        ? toast.warning("Die PDF-Dateien wurden entfernt. Der Notizeintrag muss technisch nachbereinigt werden.")
        : toast.error("Die Beratungsnotiz konnte nicht gelöscht werden.");
    }

    await load();
    setDeletingNoteId("");
    toast.success("Beratungsnotiz und zugehörige Unterlagen gelöscht.");
  };

  const downloadNote = async (note: ConsultationNote) => {
    try {
      downloadPdfFile(`Beratungsnotiz_${safeFilePart(customerName || customerEmail)}_${note.note_date}.pdf`,createConsultationPdf(note,customerName,customerEmail));
      void recordClientActivity("consultation_note_pdf_downloaded", note.id);
    } catch(failure) {toast.error(failure instanceof Error?failure.message:'Die PDF konnte nicht erstellt werden.');}
  };

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]">
        <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-[#092e5d]"><NotebookPen className="size-5 text-[#2c4b73]" /> Beratungs-/Gesprächsnotizen</CardTitle>
            <CardDescription className="mt-2">Interne Notizen und PDFs.</CardDescription>
          </div>
          <Button type="button" onClick={openNew} disabled={setupMissing} className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover"><Plus /> Neue Notiz</Button>
        </CardHeader>
        <CardContent>
          {setupMissing ? (
            <p role="alert" className="rounded-xl border border-[#f0d4a3] bg-[#fff8e9] px-4 py-3 text-sm leading-6 text-[#7c5a1c]">Notizbereich derzeit nicht verfügbar.</p>
          ) : loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Beratungsnotizen werden geladen …</div>
          ) : notes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#cddbe2] bg-[#f7fafb] px-5 py-10 text-center">
              <NotebookPen className="mx-auto size-8 text-[#2c4b73]" />
              <p className="mt-3 font-bold text-[#173b64]">Noch keine Gesprächsnotiz</p>

            </div>
          ) : (
            <div className="grid gap-3">
              {notes.map((note) => {
                const attachments = filesByNote.get(note.id) ?? [];
                return (
                  <article key={note.id} className="rounded-2xl border border-[#dfe8ed] bg-[#fbfcfd] p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="border-0 bg-[#eef3f9] text-[#2c4b73]"><CalendarDays className="size-3.5" /> {formatDate(note.note_date)}</Badge>
                          {note.title && <p className="font-bold text-[#173b64]">{note.title}</p>}
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#405b73]">{note.note}</p>
                        <p className="mt-3 text-xs text-[#82909e]">Zuletzt bearbeitet: {formatDateTime(note.updated_at)}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => openEdit(note)}><Pencil /> Bearbeiten</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => void downloadNote(note)}><Download /> PDF herunterladen</Button>
                        <Button type="button" size="sm" variant="outline" disabled={deletingNoteId === note.id} onClick={() => setDeleteNote(note)} className="text-[#9a343d] hover:text-[#9a343d]">{deletingNoteId === note.id ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Löschen</Button>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#e2e9ed] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-2 text-sm font-bold text-[#173b64]"><Paperclip className="size-4 text-[#2c4b73]" /> Gesprächsunterlagen</p>
                        <Button asChild type="button" size="sm" variant="outline" disabled={pendingFileId === `new:${note.id}`}>
                          <label className="cursor-pointer">
                            {pendingFileId === `new:${note.id}` ? <LoaderCircle className="animate-spin" /> : <Upload />} PDF hochladen
                            <input
                              className="sr-only"
                              type="file"
                              accept="application/pdf,.pdf"
                              disabled={pendingFileId === `new:${note.id}`}
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.currentTarget.value = "";
                                if (file) void uploadFile(note, file);
                              }}
                            />
                          </label>
                        </Button>
                      </div>
                      {attachments.length === 0 ? (
                        <p className="mt-2 text-xs text-[#82909e]">Noch keine PDF-Unterlage hinterlegt.</p>
                      ) : (
                        <div className="mt-3 grid gap-2">
                          {attachments.map((file) => (
                            <div key={file.id} className="flex flex-col gap-3 rounded-xl border border-[#e2e9ed] bg-white p-3 sm:flex-row sm:items-center">
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#eef3f9] text-[#2c4b73]"><FileText className="size-4" /></span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-[#173b64]">{file.display_name}</p>
                                <p className="mt-0.5 text-xs text-[#82909e]">{formatFileSize(file.file_size_bytes)} · {formatDateTime(file.created_at)}</p>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" variant="outline" onClick={() => void openPreview(file)}><Eye /> Vorschau</Button>
                                <Button type="button" size="sm" variant="outline" disabled={pendingFileId === file.id} onClick={() => void downloadFile(file)}>{pendingFileId === file.id ? <LoaderCircle className="animate-spin" /> : <Download />} Laden</Button>
                                <Button type="button" size="icon-sm" variant="outline" disabled={pendingFileId === file.id} onClick={() => setDeleteFile(file)} aria-label={`${file.display_name} löschen`} className="text-[#9a343d] hover:text-[#9a343d]"><Trash2 /></Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-[#092e5d]">{editingNote ? "Beratungsnotiz bearbeiten" : "Beratungsnotiz anlegen"}</DialogTitle>
            <DialogDescription>Nur für Admin und Backoffice.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveNote} className="grid gap-4">
            <label className="field-label">Gesprächsdatum<Input type="date" value={draft.noteDate} max={todayValue()} onChange={(event) => setDraft({ ...draft, noteDate: event.target.value })} required /></label>
            <label className="field-label">Anlass (optional)<Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={160} placeholder="z. B. Erstgespräch oder Jahresgespräch" /></label>
            <label className="field-label">Notiz<Textarea value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} rows={9} maxLength={20000} placeholder="Gesprächsinhalt, Vereinbarungen und nächste Schritte …" required /></label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>Abbrechen</Button>
              <Button type="submit" disabled={saving} className="bg-brand-action font-bold text-[#052d58] hover:bg-brand-action-hover">{saving ? <LoaderCircle className="animate-spin" /> : <Save />} {editingNote ? "Änderungen speichern" : "Notiz speichern"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteFile)} onOpenChange={(open) => { if (!open) setDeleteFile(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Gesprächsunterlage löschen?</AlertDialogTitle>
            <AlertDialogDescription>„{deleteFile?.display_name}“ wird dauerhaft aus dem privaten Speicher entfernt. Die Beratungsnotiz selbst bleibt bestehen.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void removeFile()}>Endgültig löschen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(deleteNote)} onOpenChange={(open) => { if (!open) setDeleteNote(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Beratungsnotiz endgültig löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Die Notiz vom {deleteNote ? formatDate(deleteNote.note_date) : ""} und alle zugehörigen PDFs unwiderruflich löschen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void removeNote()}>Notiz endgültig löschen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(previewFile)} onOpenChange={(open) => { if (!open) { setPreviewFile(null); setPreviewUrl(""); setPreviewLoading(false); } }}>
        <DialogContent className="max-h-[92dvh] overflow-hidden p-4 sm:max-w-5xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="pr-8 text-[#092e5d]">{previewFile?.display_name || "Gesprächsunterlage"}</DialogTitle>
            <DialogDescription>Geschützte Vorschau der internen PDF-Unterlage.</DialogDescription>
          </DialogHeader>
          <div className="grid h-[70dvh] place-items-center overflow-hidden rounded-xl border border-[#dce6eb] bg-[#eef3f6]">
            {previewLoading || !previewUrl ? <div className="flex items-center gap-2 text-sm text-[#718195]"><LoaderCircle className="size-4 animate-spin" /> Vorschau wird geladen …</div> : <iframe className="size-full bg-white" src={previewUrl} title={`Vorschau: ${previewFile?.display_name || "Gesprächsunterlage"}`} />}
          </div>
          {previewFile && <div className="flex justify-end"><Button type="button" variant="outline" onClick={() => void downloadFile(previewFile)}><Download /> PDF herunterladen</Button></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function emptyDraft(): NoteDraft {
  return { noteDate: todayValue(), title: "", note: "" };
}

function todayValue() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function validatePdf(file: File) {
  const validType = !file.type || file.type === "application/pdf";
  if (!file.name.toLowerCase().endsWith(".pdf") || !validType) {
    toast.error("Bitte ausschließlich eine PDF-Datei auswählen.");
    return false;
  }
  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    toast.error("Die PDF muss größer als 0 Byte und höchstens 10 MB groß sein.");
    return false;
  }
  return true;
}

function downloadPdfFile(fileName: string, content: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(content)], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PdfLine = { text: string; bold?: boolean; muted?: boolean; spaceAfter?: number };

function createConsultationPdf(note: ConsultationNote, customerName: string, customerEmail: string) {
  const lines: PdfLine[] = [
    { text: `Kunde: ${customerName || "Name noch nicht gepflegt"}`, bold: true },
    { text: `E-Mail: ${customerEmail}` },
    { text: `Gesprächsdatum: ${formatDate(note.note_date)}` },
    ...(note.title ? [{ text: `Anlass: ${note.title}` }] : []),
    { text: `Zuletzt bearbeitet: ${formatDateTime(note.updated_at)}`, spaceAfter: 10 },
    { text: "Notiz", bold: true, spaceAfter: 4 },
    ...wrapPdfParagraphs(note.note, 88).map((text) => ({ text })),
    { text: "", spaceAfter: 8 },
    { text: "Interne Unterlage – nicht für das Kundenportal freigegeben.", muted: true },
  ];
  return buildPdf(lines);
}

function wrapPdfParagraphs(value: string, maxLength: number): string[] {
  return value.replace(/\r\n/g, "\n").split("\n").flatMap((paragraph) => {
    if (!paragraph.trim()) return [""];
    const words = paragraph.trim().split(/\s+/);
    const result: string[] = [];
    let line = "";
    for (const word of words) {
      if (word.length > maxLength) {
        if (line) result.push(line);
        for (let index = 0; index < word.length; index += maxLength) result.push(word.slice(index, index + maxLength));
        line = "";
      } else if (!line || line.length + word.length + 1 <= maxLength) {
        line = line ? `${line} ${word}` : word;
      } else {
        result.push(line);
        line = word;
      }
    }
    if (line) result.push(line);
    return result;
  });
}

function buildPdf(lines: PdfLine[]) {
  const pageLines: PdfLine[][] = [];
  let current: PdfLine[] = [];
  let usedHeight = 0;
  for (const line of lines) {
    const lineHeight = 14 + (line.spaceAfter ?? 0);
    if (current.length > 0 && usedHeight + lineHeight > 640) {
      pageLines.push(current);
      current = [];
      usedHeight = 0;
    }
    current.push(line);
    usedHeight += lineHeight;
  }
  if (current.length || pageLines.length === 0) pageLines.push(current);

  const objectCount = 4 + pageLines.length * 2;
  const objects = new Array<string>(objectCount + 1);
  const pageIds = pageLines.map((_, index) => 5 + index * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  pageLines.forEach((page, index) => {
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    const commands = [
      "q 0.035 0.180 0.365 rg 0 760 595 82 re f Q",
      `BT /F2 17 Tf 1 1 1 rg 48 806 Td (${pdfText("Löwen Assurance GmbH")}) Tj ET`,
      `BT /F1 11 Tf 0.78 0.91 0.94 rg 48 783 Td (${pdfText("Beratungs-/Gesprächsnotiz")}) Tj ET`,
    ];
    let y = 730;
    for (const line of page) {
      if (line.text) {
        const font = line.bold ? "F2" : "F1";
        const size = line.bold ? 11 : 10.5;
        const color = line.muted ? "0.40 0.48 0.55" : "0.10 0.22 0.36";
        commands.push(`BT /${font} ${size} Tf ${color} rg 48 ${y} Td (${pdfText(line.text)}) Tj ET`);
      }
      y -= 14 + (line.spaceAfter ?? 0);
    }
    commands.push(`BT /F1 8.5 Tf 0.45 0.52 0.59 rg 48 35 Td (${pdfText(`Seite ${index + 1} von ${pageLines.length}`)}) Tj ET`);
    const stream = commands.join("\n");
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = "%PDF-1.4\n%âãÏÓ\n";
  const offsets = new Array<number>(objectCount + 1).fill(0);
  for (let index = 1; index <= objectCount; index += 1) {
    offsets[index] = pdf.length;
    pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objectCount + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objectCount; index += 1) pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Uint8Array.from(pdf, (character) => character.charCodeAt(0) & 0xff);
}

function pdfText(value: string) {
  const winAnsi: Record<string, number> = {
    "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135,
    "ˆ": 136, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145,
    "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152,
    "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159,
  };
  let result = "";
  for (const character of value) {
    const code = winAnsi[character] ?? character.charCodeAt(0);
    if (code === 40 || code === 41 || code === 92) result += `\\${String.fromCharCode(code)}`;
    else if (code < 32 || code > 126) result += `\\${Math.min(code, 255).toString(8).padStart(3, "0")}`;
    else result += character;
  }
  return result;
}

function safeFilePart(value: string) {
  return value.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "Kunde";
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function isMissingConsultationSetup(error: { code?: string; message?: string } | null | undefined) {
  return error?.code === "42P01" || error?.code === "PGRST205" || /la_consultation_(notes|note_files)_v32|schema cache|relation/i.test(error?.message ?? "");
}
