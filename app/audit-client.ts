import { getSupabaseClient } from "./supabase";

export type AuditClientEvent =
  | "contract_document_downloaded"
  | "mandate_document_downloaded"
  | "consultation_note_pdf_downloaded"
  | "consultation_attachment_downloaded"
  | "deletion_archive_exported"
  | "deletion_archive_mandate_downloaded"
  | "app_installed";

export async function recordClientActivity(eventType: AuditClientEvent, subjectId?: string | null) {
  try {
    const client = await getSupabaseClient();
    await client.rpc("la_record_client_activity_v35", {
      p_event_type: eventType,
      p_subject_id: subjectId ?? null,
    });
  } catch {
    // Das eigentliche Herunterladen oder Installieren darf nicht blockiert
    // werden, falls das additive V35-Query noch nicht ausgeführt wurde.
  }
}
