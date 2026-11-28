# V70 – Terminanzeige in Löschanträgen

16.10.2026. Unter „Antrag bestätigt“ zeigt die Arbeitsliste „Geplantes Zugangsende“ mit Datum/Uhrzeit Europe/Berlin. Das ist die tatsächliche 24-Stunden-Zugangssperre, nicht die spätere Jahreslöschung. Die Terminanzeige gilt gleichermaßen für von Kunden und Mitarbeitern eingeleitete Anträge.

Die rein lesende RPC la_deletion_schedules_v70 liefert ausschließlich request_id, due_at, scheduled und close_state unerledigter Anträge. Der Termin wird nur nach gespeichertem Sperrauftrag und Versandannahme der Fristmail angezeigt. Grundlage ist close_due_at, nicht das frühere deletion_due_at der Antragsfreigabe. Pro Antrag gilt das neueste Paket. Ohne Auftrag, bei noch ausstehender Mail, angehaltener Ausführung, überschrittenem Termin oder Lesefehler gibt es einen zutreffenden kurzen Hinweis ohne erfundenes Datum.

Private SECURITY-DEFINER-Implementierung mit leerem search_path und aktueller aktiver Admin-/Backoffice-Prüfung; öffentliche SECURITY-INVOKER-Hülle; kein anonymer Funktionszugriff. Die Offboarding-Tabelle bleibt für Browserrollen gesperrt. Keine Änderung an Daten, Fristen, Löschjobs oder E-Mail-Versand.

Prüfung: zwei Tests bestanden, null übersprungen. Geprüft sind Sommer-/Winterzeit, ausstehender Versand, noch nicht erteilter Auftrag, blockierte/überfällige Ausführung und Ladefehler sowie die tatsächliche neue SQL-Funktion in einer isolierten PGlite-Datenbank: Admin/Backoffice erlaubt, Kunde/Berater/gesperrtes Backoffice/anon abgewiesen, keine Tabellenfreigabe, neuestes Paket und Ausschluss abgeschlossener Vorgänge. Produktionsbuild erfolgreich. Migration produktiv angewandt; Funktionsrechte und fehlende Autorisierung live geprüft, ohne Kundendaten abzurufen. Sicherheitsberater vor/nach unverändert (bestehende Hinweise sind keine Gesamtfreigabe).

Keine interaktive Browserprüfung verfügbar. Anzeige wird beim Öffnen bzw. nach Bearbeitung des Vorgangs neu geladen.
