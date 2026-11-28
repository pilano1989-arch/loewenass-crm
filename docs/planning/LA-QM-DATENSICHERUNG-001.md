# Datensicherung auf dem iMac

Stand: 16.11.2026. Vereinbarter Ablauf, noch nicht installiert oder aktiviert.
Auf Wunsch der Geschäftsführung zurückgestellt, da aktuell am Laptop gearbeitet
wird. Später am iMac nachholen; Laufwerk, Wochenrhythmus und Aufbewahrungsregel
bleiben vereinbart. Keine automatische Einrichtung oder Erinnerung aktiviert.

Die externe Festplatte wird zunächst als Sicherungsziel verwendet. Eine NAS ist
weiterhin nur geplant. Der iMac ist täglich eingeschaltet und wird gelegentlich
vollständig ausgeschaltet. Die Festplatte kann angeschlossen werden.

## Bestätigte Festlegung

Ein vollständiger Sicherungsstand pro Woche. Nach erfolgreicher Erstellung und
Prüfung des neuen Stands wird der vorherige Stand entfernt. Es wird dauerhaft nur
der neueste bestätigte vollständige Stand aufbewahrt. Während des Austauschs muss
für beide Stände ausreichend Platz vorhanden sein. Fremde Dateien auf der
Festplatte gehören nicht zur Bereinigung.

Eine fehlgeschlagene, unvollständige oder nicht geprüfte neue Sicherung ersetzt
den bisherigen Stand nicht. Eine reine Dateierstellung ist keine bestätigte
Wiederherstellung. Im Störungsfall fehlen alle Änderungen seit der letzten
erfolgreichen Sicherung; bei ausgefallenen Läufen kann dieser Zeitraum länger
als eine Woche sein. Frühere Wochenstände stehen nach erfolgreichem Austausch
nicht mehr zur Verfügung.

## Vorbereiteter technischer Ablauf

1. Das bei der Einrichtung ausgewählte externe Laufwerk eindeutig identifizieren.
   Fehlt es, keine Ersatzablage im internen Ordner /Volumes erzeugen. Den Lauf
   als ausstehend führen.
2. Die Fälligkeit anhand der letzten erfolgreichen Sicherung prüfen. Geplant ist
   ein Abstand von sieben Tagen. Nach ausgeschaltetem Rechner oder fehlender
   Festplatte bei der nächsten geeigneten Gelegenheit nachholen; nicht als
   erfolgreich oder erledigt ausgeben.
3. Einen neuen vollständigen Stand getrennt vom bisherigen Stand erstellen.
   Einschließen: Datenbankschema und Daten einschließlich Konten und Rechten,
   tatsächliche CRM-/App-Dateien aus allen verwendeten Speicherbereichen,
   zugehörige Dateizuordnungen sowie benötigte Quellstände, Serverfunktionen und
   Systemkonfiguration. Zugangsschlüssel geschützt getrennt von der Anleitung
   verwalten. Asana-Originalbestände werden dadurch nicht automatisch gesichert.
4. Das Paket verschlüsseln. Vollständigkeit, Datei-Prüfsummen, Entschlüsselbarkeit
   und Lesbarkeit prüfen. Datenbank- und Dateiübernahme müssen zusammenpassen;
   ein während des Exports veränderter oder fehlender Inhalt darf nicht still
   übergangen werden.
5. Erst nach erfolgreicher technischer Prüfung den neuen Stand als gültig
   übernehmen. Danach ausschließlich den vorherigen, zum selben Sicherungsziel
   gehörenden Stand entfernen. Unterbrechungen dürfen den bisherigen Stand nicht
   vorzeitig löschen. Parallele Läufe verhindern.
6. Ergebnis, Zeitpunkt, Sicherungsumfang, Ziel und Fehlerstatus ohne Inhalte oder
   Zugangsdaten nachweisen. Technische Sicherungsläufe gehören nicht als
   Systemaktualisierung ins geschäftliche Betriebstagebuch.

## Noch einzurichten und tatsächlich nachzuweisen

- Laufwerkname, eindeutige Laufwerkkennung und Sicherungsordner festlegen.
- Verbindung für den lesenden Datenbank-/Dateiexport und lokale
  Schlüsselverwaltung auf dem iMac einrichten. Keine Geheimnisse im Chat oder
  Rollenhandbuch eintragen.
- Den Wochenlauf und das Nachholen auf dem iMac installieren. Die vorliegende
  Vereinbarung aktiviert keine Automatik.
- Erste vollständige Sicherung erstellen und in einer isolierten Umgebung
  tatsächlich wiederherstellen. Dort Anmeldung, Kundenakte, PDF-Dateien und
  Rollenrechte prüfen. Keine Wiederherstellung über das Produktivsystem.
- Verantwortliche Person, angestrebte Wiederanlaufzeit und Intervall für weitere
  Wiederherstellungsprüfungen festlegen. Der Wochenrhythmus ist bestätigt; eine
  Wiederanlaufzeit oder ein wiederkehrender Testtermin wurde noch nicht bestätigt.

Eine externe Festplatte mit einem einzigen Stand ist zunächst der vereinbarte
Sicherungsweg. P03 bleibt bis zur erfolgreichen Einrichtung und dokumentierten
Wiederherstellung offen.

## Technische Grundlage

Supabase dokumentiert, dass Datenbank-Backups die tatsächlichen Storage-Dateien
nicht enthalten. Diese müssen zusätzlich gesichert werden. Bei einer
Wiederherstellung sind Serverfunktionen, Auth-/E-Mail-Einstellungen und weitere
Projektkonfiguration ebenfalls gesondert zu berücksichtigen.

- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
