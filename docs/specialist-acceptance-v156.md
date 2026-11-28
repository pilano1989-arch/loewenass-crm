# Spezialistenübergabe: Annahme im Vorgang

Die tatsächliche Annahme einer Spezialistenübergabe wird direkt im Kundenvorgang mit Annahmedatum und Ansprechpartner dokumentiert. Die Kundenbetreuung bleibt beim bisherigen VP. Der Vermerk überträgt weder den Vorgang noch Zugriffsrechte und verschickt keine Nachricht.

Eigenständiger optionaler Vermerk an einem Kunden- oder Schadenfall, gespeichert in der privaten Tabelle la_specialist_acceptances_v156 (ein aktueller Vermerk je Vorgang). Kein neues Navigationsmenü und keine zusätzlichen Pflichtpunkte für Fälle ohne Spezialistenübergabe. Fachliche Bestätigung ausschließlich durch tatsächliche Eingabe und Bestätigungscheckbox; kein automatisch gesetztes Annahmedatum.

Aktive interne Rolle, echte entsperrte CRM-Sitzung/PIN, aktuelle Vorgangsrechte und Ausschluss reiner Schrittvertretungen werden serverseitig geprüft. Leserechte bleiben lesend; geschlossene Vorgänge nur lesend. Vollständige Spezialisteninformationen werden nicht durch neue allgemeine Workflow-Spalten an eingeschränkte Vertreter oder Kundenexporte angehängt.

Versionen schützen vor gleichzeitigen Änderungen. Fehlende oder zukünftige Datumsangaben, fehlende Ansprechpartner und fehlende ausdrückliche Bestätigung werden zurückgewiesen. Falsche Bestätigung kann mit Begründung zurückgenommen und bewusst neu bestätigt werden.

Bestehendes Geschäftsjournal erfasst Feldnamen und tatsächlichen Akteur, keine Namen oder Begründungen als Rohwerte. Geschäftstabelle mit RLS und ohne direkte Clientrechte; öffentliche API SECURITY INVOKER mit privater autorisierter Implementierung. Vorgangsverlauf dokumentiert die fachlichen Aktionen. Kein externer Versand, keine Berechtigungsvergabe oder Änderung des Kundenbetreuers.

Testdaten sind synthetisch. Kein produktiver Kundenkontakt/Testversand. Privater Rollen-/Browserdurchlauf bleibt offen. Quellen der Rollenhandbücher und Onlinehilfe aktualisiert, Rollen-PDFs nicht neu erzeugt.

## Veröffentlichung und Prüfung

35 relevante Tests bestanden, keine übersprungen. TypeScript, Handbuchsyntax, diff-Prüfung und Produktionsbuild bestanden. Native Migration 20261122143710; RLS, Geschäftsjournal und verweigerte direkte Clientrechte geprüft. Öffentliche API nur für authentifizierte Aufrufe, aktuelle Rollen-/CRM-PIN-/Vorgangsrechte serverseitig geprüft. Warnkategorien vor/nach unverändert. Keine produktive Annahme angelegt und keine echte Person angeschrieben.

Website-Version 155, Commit 971e4dc9c714be4bdd52f521a9ca683738cac77b, Deployment appgdep_6b02ff37c2708191966353480b650afa erfolgreich am 22.11.2026 14:42:16 UTC, Runtime-Revision 2 unverändert. Öffentlicher CRM-Einstieg zur Kundenverwaltung erreicht die reguläre Anmeldung. Privater Rollen-/Browserdurchlauf bleibt offen.
