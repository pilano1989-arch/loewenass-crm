# V51 — Kundenverwaltung, Zugang und Löschung

Stand: 13.10.2026. Projekt: `appgprj_6a9218d5b4a48191a399a1eeb9c7fd11`.

## Änderungen

- „Stammdaten & Zugang“ wählt den Stammdatenreiter, scrollt dorthin und setzt den Fokus auch dann, wenn der Reiter bereits ausgewählt ist. Die generierte ARIA-Verknüpfung der Reiter bleibt erhalten.
- „Anmeldekonto & Zugriff“ steht unterhalb der Stammdaten in der Kundenverwaltung. Ein Sprunglink führt direkt zu diesem Abschnitt. Der doppelte Versandbutton im Kundenkopf entfällt.
- Der Zugangslink verwendet den vorhandenen, in V50 getesteten administrativen Mailweg. Fehlgeschlagene oder wirkungslose Statusänderungen werden nicht als Erfolg gemeldet.
- „Kunden löschen“ ist ausschließlich für aktive Admin-/Backoffice-Konten eingebunden. Aktuelle Rollen werden zusätzlich in der Datenbank geprüft; keine Autorisierung aus vom Nutzer veränderbaren Metadaten.
- Leere Kundenkonten können nach E-Mail-Bestätigung und Begründung endgültig entfernt werden. Auth, Profil und Zugangszuordnungen verschwinden; Sitzungen und Refresh-Tokens werden zuerst entfernt. Das Betriebstagebuch bleibt erhalten.
- Weitere Kundendaten, Fremdschlüsselverweise, Dateien und laufende Uploads blockieren die direkte Löschung. Auch neue Tabellen mit Kundenbezug werden berücksichtigt. Daten werden bei Ausführung erneut geprüft.
- Bei vorhandenen Daten wird der bestehende Ablauf für Unterlagen, Kunden-/Beraterbenachrichtigung und Aufbewahrungsprüfung geöffnet. Neue Verwaltungsanträge dokumentieren den tatsächlichen Mitarbeiter; Kundenbestätigungen werden nicht erfunden. Ein vorhandener Vorgang wird weiterverwendet. Mandate werden dadurch nicht automatisch gekündigt.
- Löschung und expliziter Betriebstagebucheintrag erfolgen atomar. Ein Fehler beim Protokollieren rollt auch die Löschung zurück.

## Prüfung

1. 60 automatisierte Tests erfolgreich: neue Löschfunktion, bisheriger Löschablauf, Offboarding-Datenbankgrenzen, administrativer Mailversand und Benutzerverwaltungsrechte.
2. Sieben öffentliche HTML-Routen erfolgreich gerendert.
3. Produktionsbuild erfolgreich. Bereits bekannte Hinweise zu Chunkgröße und Vinext-Routenklassifizierung bleiben bestehen.
4. Migration `20261013200855_customer_access_deletion_v51.sql` erfolgreich auf dem bestehenden Supabase-Projekt angewendet.
5. Live-Grants geprüft: anonyme Aufrufe ausgeschlossen; öffentlicher RPC ist SECURITY INVOKER; private Funktion prüft aktuelle aktive Admin-/Backoffice-Rolle. Browserrollen dürfen weder Profile direkt löschen noch Löschanträge direkt einfügen.
6. Live-Funktion mit ausschließlich synthetischem Konto in einer zurückgerollten Transaktion geprüft: Prüfung leerer Konten, vollständige Entfernung von Auth und Profil, genau ein expliziter Tagebucheintrag mit tatsächlichem Bearbeiter. Alle Teständerungen anschließend zurückgerollt.
7. Sicherheitsberater: keine zusätzlichen Hinweise gegenüber V50. Vorhandene Hinweise bleiben separat zu bearbeiten; dies ist keine vollständige Sicherheits- oder Datenschutzfreigabe.

## Grenzen und nächste Abnahme

- Kein verfügbarer Browser-QA-Kanal: Scrollen, Fokus und Dialog müssen noch im echten Admin-/Backoffice-Zugang visuell geprüft werden.
- Frische Selbstregistrierung nach dem gezielten, vom Nutzer autorisierten Testkonto-Reset ist noch durch den Nutzer zu bestätigen. Funktionierender administrativer Zugangslink belegt nicht den Versand der nativen Supabase-Registrierungsbestätigung.
- Der bestehende Abschluss für Konten mit aufzubewahrenden Daten deaktiviert den Zugang nach geprüftem Export/Versand. Die spätere vollständige Löschung solcher Bestandsdaten und ihrer Auth-Konten ist damit nicht bestätigt. Sie bleibt eine gesonderte Aufgabe nach Aufbewahrungsprüfung. Die direkte Löschung in V51 ist ausdrücklich auf leere Konten beschränkt.
- Access-JWTs können kryptografisch bis zu ihrem Ablauf gültig bleiben. Gelöschte Profile verhindern den App-Zugriff, Refresh-Tokens und Sitzungen werden entfernt; es wird keine sofortige kryptografische Token-Ungültigkeit behauptet.
- Kein neuer Mailversand durch diese Abnahme. Keine echten Kundenkonten als Funktionstest gelöscht. Der ausdrücklich benannte Testkonto-Reset wurde zuvor separat ausgeführt und geprüft.

Nutzerablauf: App neu laden → Kundenverwaltung → Kunde auswählen → „Stammdaten & Zugang“ → „Zum Anmeldekonto & Zugriff“ → Löschdialog prüfen. Danach in einem privaten Browserfenster `/registrieren` mit der freigegebenen Testadresse öffnen, Bestätigungsmail anklicken und anmelden.
