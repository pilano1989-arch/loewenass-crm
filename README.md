# vinext-starter

A clean full-stack starter running on
[vinext](https://github.com/cloudflare/vinext), with optional Cloudflare D1 and
Drizzle support.

## Prerequisites

- Node.js `>=22.13.0`
- Linux with `flock`, `curl`, and GNU `timeout`

## Sites Lifecycle

The Sites lifecycle CLI runs the locked dependency install before returning this checkout. Edit the source under `app/`, then checkpoint when a coherent milestone is ready to inspect or share. The remote Sites builder runs `npm run build` against the pushed commit. Do not repeat install or build as a normal pre-checkpoint step.

This starter does not use `wrangler.jsonc`.

`install:ci` is intentionally a single, non-retrying `npm ci`. It refuses a concurrent install for the same project, consumes a matching image-seeded npm cache with `--prefer-offline` while retaining registry fallback for a missing cache object, otherwise downloads and verifies the complete vinext tarball recorded in `package-lock.json`, limits npm to one socket, and terminates a stalled install. `build` applies a short timeout. These helpers target Linux and use GNU `timeout`; they are not native macOS scripts.

Scripts that need writable project-scoped home, npm, XDG, and temporary paths use `scripts/sites-env.sh`. The `dev` and `start` scripts honor the caller's runtime environment and keep Wrangler logs inside the checkout. The generated `.sites-runtime/` directory is disposable and ignored by Git.

## Included Shape

- edit site code under `app/`
- `app/chatgpt-auth.ts` provides optional dispatch-owned ChatGPT sign-in helpers
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `db/index.ts` reads the D1 binding from the Cloudflare Worker environment
- `db/schema.ts` starts intentionally empty
- `examples/d1/` contains an optional D1 example surface
- `drizzle.config.ts` supports local migration generation when needed

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- In a Server Component, start sign-in with
  `<a href={chatGPTSignInPath(returnTo)} target="_top">`. The auth helper
  module is server-only; do not import it into a Client Component.
- Do not use `fetch`, XHR, a client-side router, or a framework link that can
  prefetch the sign-in route. SIWC must start as a top-level navigation.
- Never request the AuthAPI authorization endpoint directly. The dispatch-owned
  `/signin-with-chatgpt` route must start the SIWC flow.
- Use `chatGPTSignOutPath(returnTo)` for browser sign-out links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Diagnostic Commands

- `npm run install:ci`: perform the one bounded lockfile install
- `npm run dev`: start the Vite/Vinext development server
- `npm run build`: build the deployable Sites artifact
- `npm run start`: start the built Vinext application
- `npm test`: build and verify the rendered development-preview metadata
- `npm run db:generate`: generate Drizzle migrations after schema changes

Use build commands for targeted diagnosis after a remote failure, not as part of the normal checkpoint path.

The timeout defaults can be overridden for a controlled canary with `SITES_INSTALL_TIMEOUT`, `SITES_INSTALL_KILL_AFTER`, `SITES_BUILD_TIMEOUT`, and `SITES_BUILD_KILL_AFTER`. A timeout fails the command; the helpers never retry an unchanged install or build.

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)

## V75 · Gemeinsamer CRM-Arbeitsbereich

- `/` ist der Kundeneinstieg, `/crm` der interne Einstieg. Die Rolle entscheidet über die richtige Ansicht; bisherige Mitarbeiterlinks mit `?page=…` werden mit ihrem Vorgangsbezug in das CRM weitergeleitet.
- Ein Supabase-Client, ein vorhandenes Mitarbeiterkonto und dieselben Kunden-, Vertrags-, Investment-, Dokumenten-, Nachrichten- und Löschfunktionen. Keine zweite Kundenverwaltung und keine Kopie von Kundendaten.
- Der direkte CRM-Einstieg verwendet E-Mail, vorhandenes App-Passwort und zusätzliche PIN. Bereits angemeldete Mitarbeiter geben beim CRM-Einstieg nur die PIN ein. Die PIN wird über den bisherigen CRM-Host mit bestehendem D1-Rate-Limiter geprüft; keine neuen Supabase-Tabellen, Funktionen, Schlüssel oder Sicherheitsrechte. Das getrennte Vorschau-Passwort wird nicht übernommen.
- Team-Unterpunkte „Mein Team“, „Teamnachrichten“ und vorhandene Mitarbeiterverwaltung. Acht fiktive Partner, manuelle Stufen FA/FB/TL/OL/DL/RL/VD/VD+/GM, umschaltbare Teamstruktur, eigene Empfängerauswahl und Weiterleitung mit neuem Bestätigungsstand. Die Teamdemo bleibt im jeweiligen Browser; keine neuen Partnerzugänge oder echten Teamnachrichten.
- Qualitätsmanagement ist nur für Admin/Backoffice sichtbar. Manuelle Stichproben und verknüpfte Nachprüfungen nutzen die vorhandenen passwortgeschützten Journal-RPCs. Kriterien, Nachweise, Feststellungen, Maßnahmen und Verantwortliche werden mit serverseitigem Akteur/Zeitpunkt als neue unveränderbare Einträge gespeichert. Kein Fristenimport oder automatische QM-Auswertung aus Asana. Fachliche Kriterien und Verfahren sind als Teil des QM-Systems freizugeben.
- „Anbindungen“ zeigt den tatsächlichen Status. Asana und VO sind noch nicht aktiv verbunden. Keine Webhooks oder Aufgabenübertragung eingerichtet. Dokumentenlenkung und weitere QM-Verfahren folgen später.
- Der Abmeldeknopf steht einmal im Kopfbereich. Interne Navigation verwendet die Bildmarke ohne Schriftzug.

Validierung V75: TypeScript und Produktionsbuild; Rollenweiterleitung, neun Stufen, eigene Teamzuordnung, Empfängerauswahl, Weiterleitung, QM-Validierung, PIN-Proxy und bestehende Journal-Persistenz werden mit synthetischen Daten geprüft. Die lokale Browserroute war in dieser Umgebung nicht erreichbar; visuelle Prüfung des angemeldeten Mitarbeiterbereichs ist dadurch eingeschränkt. Keine produktiven Kundendaten für Tests geändert.


## V76 · Zentrale Pflege und gemeinsamer Qualitätsnachweis

Die interne Verwaltung erfolgt unter `/crm`; die Kunden-App unter `/` verwendet dieselben fachlichen Daten und bestehenden Berechtigungen. Mitarbeitende werden aus dem Kundeneinstieg ins CRM weitergeleitet. Vorgesehene Selbstbedienungsfunktionen der Kunden bleiben erhalten. Es entsteht keine zweite Kundendatenbank und keine parallele interne Verwaltung.

Das vorhandene Betriebstagebuch ist die gemeinsame Ereignisquelle. Die 24 V35-Änderungstrigger sowie die ergänzenden Lösch- und Aufbewahrungsnachweise wurden anhand der produktiven Datenbankstruktur als aktiv bestätigt, ohne Kundeninhalte auszulesen oder zu verändern. Änderungen werden am gemeinsamen Datenbestand erfasst, unabhängig davon, welche der beiden Ansichten sie auslöst. Die Anzeige unterscheidet anhand des zum Ereignis gespeicherten Kontotyps CRM, Kunden-App und System/nicht zugeordnet; sie behauptet keine nachträglich rekonstruierte technische Herkunft. Nachrichten- und Dokumentinhalte werden durch die Änderungstrigger nicht ins Journal kopiert. Downloads und Kontoverwaltung verwenden weiterhin die vorhandenen geprüften Ereignisschnittstellen.

- Im Betriebstagebuch lassen sich Arbeitsbereich und Fachbereich filtern. Ältere Ereignisse werden mit serverseitigem Offset nachgeladen, auch jenseits von 1.000 Einträgen. Suche und Filter gelten für die geladenen Ereignisse. QM-Vermerke erscheinen lesbar statt als JSON.
- „Stichprobe dazu erfassen“ übernimmt ausschließlich den Bezug zum ausgewählten Journalereignis in einen Entwurf. Auswahl, tatsächliches Prüfdatum, fachliche Prüfung und Bewertung erfolgen durch die verantwortliche Person. Es werden weder automatisch Stichproben durchgeführt noch Prüfergebnisse vorgegeben. Ohne bewertete anwendbare Kriterien und Nachweis kann kein Prüfvermerk gespeichert werden.
- Bei Abweichungen sind Maßnahme und verantwortliche Person erforderlich. Nachprüfungen sind neue Einträge mit Bezug auf den ursprünglichen Prüfvermerk und dessen Journalereignis. Frühere Nachweise werden nicht überschrieben.
- Qualitätssicherung und Betriebstagebuch teilen ihre zusätzliche Freigabe nur im Arbeitsspeicher des angemeldeten Kontos. Ein Sperren betrifft beide Bereiche; Abmeldung, Kontowechsel oder Neuladen verwirft diese Freigabe. Das bestehende Journalpasswort und die serverseitige Prüfung jedes Aufrufs bleiben erhalten.
- Teamfunktionen bleiben eine ausdrücklich gekennzeichnete lokale Demo. Asana und VO sind nicht aktiv angebunden. Dokumentenlenkung und weitere QM-Verfahren sind noch kein vollständiges Zertifizierungssystem.

Validierung V76: 26 bestandene Tests ohne übersprungene Datenbanktests, TypeScript und Produktionsbuild. Isoliertes PostgreSQL prüft gemeinsame Kunden-/CRM-Ereignisse, serverseitige Akteurzuordnung, manuellen QM-Vermerk, Nachprüfung, Zugriffsschutz und Unveränderbarkeit. Browserprüfung mit ausschließlich synthetischem RPC-Client: Herkunftsfilter, Übernahme ins Formular, tatsächliches Prüfdatum, Abweichungsvalidierung, Speicherung und lesbare Rückanzeige, leere Nachprüfung, gemeinsame Sperre und namentliche Demo-Empfänger. Es wurden keine produktiven Stichproben oder Teamnachrichten angelegt.


## V77 · Links für alle internen Konten

Der Navigationspunkt „Links“ steht aktiven Beratern, Backoffice und Admins zur Verfügung. Kunden sehen diesen Bereich nicht. Die zentrale, ausschließlich serverseitig importierte Linkkonfiguration enthält vier Ziele unter „Portale“ (Barmenia VO, Alpha Energie/Profina, Profina Cloud, Cloud Wohlstandskollektiv), genau einen vorläufigen Wohlstandskollektiv-Linktree unter „Weitere Links“ sowie die Barmenia Lernwelt unter „Qualifikation“. Der einzelne Linktree bleibt bis zur späteren ausdrücklichen Änderung eine gemeinsame Sammlung; seine Unterlinks werden nicht als weitere Buttons übernommen.

Alle Ziele werden durch normale Anker mit `target="_blank"`, `rel="noopener noreferrer"` und ohne Referrer geöffnet. Es gibt keine Popup-Steuerung, keine Navigation des aktuellen CRM-Tabs und kein Schließen von Tabs. Der Browser verwendet dafür seine normale Einstellung zum Öffnen neuer Tabs.

Cloud-Freigabelinks werden nicht in öffentliche Client-Bundles eingebettet. Der schreibgeschützte Endpunkt `/api/crm/links` validiert die bestehende Supabase-Sitzung und das aktuelle eigene Profil unter RLS; nur aktive interne Rollen erhalten die Links. Die Antwort wird nicht zwischengespeichert. Keine Datenbank-, Rollen-, Anmelde- oder Zugangsdatenänderungen und kein SSO oder Datenaustausch mit den Zielportalen. Die Anmeldung erfolgt auf der jeweiligen Zielseite.

Validierung V77: TypeScript, Produktionsbuild und 17 bestandene Tests, darunter Freigabe für alle drei internen Rollen sowie Ablehnung von Kundenkonten, inaktiven Konten, ungültigen Sitzungen und fremden Ursprüngen. Browserprüfung der sechs Buttons und drei Gruppen; ein Klick öffnet das Barmenia VO-Portal in einem separaten Tab, die Übersicht bleibt geöffnet. Cloud-Freigabelinks sind nicht in öffentlichen Client-JavaScript-Dateien enthalten. Temporäre Layoutprüfungen werden nicht veröffentlicht.

## V78 · Ausarbeitung & Beratung

Die bisherige Linkgruppe „Weitere Links“ heißt „Ausarbeitung & Beratung“. Die sechs bestehenden Portal-, Cloud-, Linktree- und Lernwelt-Ziele bleiben erhalten. In der Beratungsgruppe steht ein nativer Beratungsbogen als Kundenkurzakte oder Selbstauskunft bereit: Blankovorlage, Online-Bearbeitung, Übernahme aus einer berechtigten Kundenakte, Speicherung und erneutes Öffnen sowie PDF-Vorschau, Download und Druck über einen separaten Tab. Die Kundenverwaltung bietet einen direkten Einstieg zur Kurzakte; strukturierte Bögen können auch aus den vorhandenen Beratungsnotizen wieder geöffnet werden.

- Der Bogen übernimmt nur Kontakt-, Berufs- und ausgewählte Haushaltsangaben, Ziele sowie einen ausdrücklich gekennzeichneten Vertragsauszug. Bank- und Ausweisdaten werden nicht übernommen; finanzielle Angaben bleiben freiwillige manuelle Felder. Änderungen am Bogen verändern keine Stammdaten.
- Die RPC `la_advice_workspace_v78` prüft serverseitig das aktive interne Konto und für jeden Kundenbezug die vorhandene Zuständigkeitszuordnung. Berater erhalten nur ihre zugeordneten aktiven Kunden und die neuen strukturierten Bögen. Admin und Backoffice behalten ihren vorhandenen Kundenumfang. Der direkte Zugriff auf historische interne Beratungsnotizen wird nicht für Berater geöffnet. Die öffentliche Funktion ist Security Invoker; die eng begrenzte private Implementierung verwendet einen leeren Suchpfad.
- Gespeichert wird lesbarer Text in den bestehenden Beratungsnotizen. Dadurch greifen die vorhandenen Änderungstrigger, das Betriebstagebuch, Kundenübergabe und Löschabläufe weiter. Parallele Änderungen werden anhand des letzten serverseitigen Änderungszeitpunkts abgewiesen; identische Wiederholungen sind idempotent. Die PDF-Erzeugung vermerkt nur Ereignismetadaten im Journal. Die PDF-Datei entsteht im Browser, ohne zusätzliche Ablage von Kundeninhalten in einem neuen Dienst oder lokalem Browserspeicher.
- Die PDF verwendet die bestehende Löwen-Bildmarke, Navy/Teal und eingebettete Unicode-Schriften. Die Blankovorlage passt auf eine A4-Seite; ausgefüllte Bögen umfassen maximal zwei Seiten. Zu umfangreiche Texte werden mit einem Hinweis abgewiesen, statt Inhalte abzuschneiden oder eine dritte Seite zu erzeugen. Eine Selbstauskunft ist als zu prüfende Fassung gekennzeichnet und hat Unterschriftsfelder.
- Eigene Beratungsvorlagen wurden noch nicht bereitgestellt. Der Bereich weist darauf hin; es werden keine angeblich vorhandenen Dateien angezeigt. Die nativen Online-Felder können nach Erhalt an die tatsächlichen Vorlagen angepasst werden. Es gibt keinen universellen Editor für beliebige Word- oder PDF-Dateien.

Datenbankmigration: `20261103222234_advice_workspace_v78.sql`, über den nativen Migrationsweg angewendet. Keine neuen Tabellen, Storage-Buckets oder direkten Tabellenfreigaben. Zeitzone für den bestehenden Notiz-Datumsabgleich: Europe/Berlin.

Validierung V78: TypeScript, Produktionsbuild und 13 gezielte Tests für Zuordnung und Rollengrenzen, unveränderte historische Notizrechte, serverseitige Akteurzuordnung, idempotente Speicherung, Konflikterkennung, Journalmetadaten, lesbare Serialisierung und A4-PDF mit maximal zwei Seiten. Browserprüfung ausschließlich mit isoliertem synthetischem RPC-Client: Umbenennung, Blanko-PDF, Übernahme der Testkundenangaben, Bearbeitung, Speicherung, PDF-Vorschau und separater Druck-Tab. Der native Download-Link ist mit Dateiname vorhanden; ein abgeschlossenes Download-Ereignis ließ sich in dieser Browserumgebung nicht bestätigen. Layout zusätzlich anhand gerenderter PDFs geprüft. Keine produktiven Kundeninhalte für Tests gelesen oder verändert und keine QM-Stichproben durchgeführt. Temporäre Browser-Prüfseiten werden nicht veröffentlicht.

## V79 · Echte Beratungsunterlagen und Rollenhandbücher

Die vorläufige Kundenkurzakte und Selbstauskunft sind auf Wunsch des Inhabers aus dem aktiven CRM entfernt. Einstiege aus Kundenverwaltung und Beratungsnotizen sowie der eigene Assistent entfallen. Die dafür eingeführte RPC wird durch eine schmale Rechte-Rücknahme deaktiviert. Historische Beratungsnotizen und die vorhandenen Lösch-, Journal- und Aufbewahrungsabläufe werden nicht gelöscht oder geändert; sie bleiben in der bisherigen staffseitigen Notizverwaltung erhalten.

Unter „Links → Ausarbeitung & Beratung“ liegen jetzt die fünf tatsächlich bereitgestellten PDF-Unterlagen: Vertragsbestandsaufnahme, Antragserfassungsbogen, vollständige Maklerunterlagen, Bedürfnispyramide und Core-Satellite-Grafik. Die 22 bisherigen Versicherungssparten der Bestandsaufnahme sind in einer dreiseitigen Löwen-Fassung mit Bestandsstatus, Betreuungswunsch und offenen Punkten erhalten. Der Bogen hat 184 kanonische Formularfelder und 188 zugehörige Widgets; Name und Stand verwenden auf allen Seiten denselben Feldwert. Dokumentkennung: LA-FO-BER-002, Version 1.0, 04.11.2026.

- Blanko-Downloads von Antragserfassungsbogen, Maklerunterlagen und beiden Grafiken behalten die bereitgestellten Originalbytes. Die Bestandsaufnahme verwendet die überarbeitete Löwen-Fassung. Die Maklertexte und ihre Parteien wurden nicht umgeschrieben.
- Die drei Formulare lassen sich über bereichsweise Eingabefelder online ausfüllen und nach PDF-Download später über „Gespeicherte PDF laden“ fortsetzen. Vorhandene namenlose Makler-Widgets wurden ausschließlich für die bearbeitbare Ableitung eindeutig benannt und in den kanonischen Feldbaum aufgenommen; Signaturfelder bleiben bestehen. Der Antragserfassungsbogen erhält eine zusätzliche technisch bearbeitbare Ableitung ohne Änderung seiner gedruckten Inhalte.
- Wiedergeladen werden nur passende Feldwerte, nicht der Inhalt oder das Layout einer beliebigen hochgeladenen PDF. Die Ausgabe verwendet die gewählte aktuelle Vorlage. Es gibt keine elektronische Unterzeichnung, keinen automatischen Vertragsabschluss, keine Anlage einer Kundenakte und keinen Stammdatenimport. Die bearbeitete PDF ist im vorgesehenen Kundenvorgang abzulegen. Bearbeitung erfolgt im Browser ohne Übertragung der eingegebenen Werte an eine neue Datenschnittstelle und ohne lokalen Dauerspeicher.
- Überlange oder nicht darstellbare Inhalte werden abgewiesen. Die heruntergeladene PDF bleibt interaktiv; die separate Vorschau ist schreibgeschützt, damit Eingaben im Viewer nicht mit der herunterladbaren Ausfertigung verwechselt werden. Eine erneute Downloadmöglichkeit steht nach dem ersten Blanko-Download bereit.
- Die Templates liegen ausschließlich im serverseitigen Modul. `/api/crm/consulting-documents/:id` prüft die bestehende Sitzung und das aktuelle eigene Profil unter RLS. Nur aktive interne Rollen erhalten die fünf bekannten Dateien oder ihre Formschemas. Keine Dateipfade, frei wählbaren Ziele, Kundeninhalte oder Service-Role-Schlüssel werden darüber exponiert. Antworten sind privat und nicht cachebar. Die bestehenden sechs externen Links bleiben unverändert.

Das aktualisierte Handbuch wird als vertrauliche Admin-Gesamtausgabe mit klar getrennten Rollenabschnitten sowie als getrennte Backoffice- und Vertriebsausgabe bereitgestellt. Das vom Inhaber genannte Passwort und die PIN werden ausschließlich über stdin in die private Admin-Datei geschrieben. Handbücher entstehen außerhalb des Checkouts und werden nicht in die Website, öffentliche Assets oder Git aufgenommen. `scripts/build-handbooks-v79.py` enthält nur Inhalt und Platzhalter, keine Zugangsdaten. Die bisherige allgemeine Anleitung wird als Backoffice-Ausgabe fortgeschrieben; die vertrauliche Admin-Ausgabe wird separat angelegt. Es werden keine Zugangsdaten verändert.

Validierung V79: TypeScript und Produktionsbuild; neun gezielte Tests für Dokumentzugriff, Rollen, Original-PDFs, Feldwerte, wieder bearbeitbare Ausgaben, schreibgeschützte Vorschau, Überlängen und entfernte UI-Einstiege; zusätzlich bestehende Journalregression. Die neuen Bestandsfelder wurden auch unabhängig mit pypdf auf kanonische Werte, Elternbeziehungen und Erscheinungsbilder geprüft. Der statische Wortlaut aller 16 Maklerseiten stimmt mit dem Original überein. Browserprüfung mit Blankovorlagen und ausschließlich synthetischen Werten: Bereichsauswahl, Wiederladen einer ausgefüllten PDF, Änderung einer Vertragssparte und dreiseitige Vorschau. Produktions-Kundenakten, Signaturen und QM-Prüfungen wurden dabei nicht angelegt oder verändert. Der abgeschlossene Browser-Dateitransfer bleibt separat zu prüfen; API-Dateibytes und Downloadanker sind getestet. Temporäre Browser-Prüfseiten werden nicht veröffentlicht.

### Zurückgestellt: Vorqualifikation / Selbstauskunft

Der Inhaber möchte diesen Teil des Kundenprozesses zunächst neu planen. Keine eigenständige Kurzakte und kein aktiver Selbstauskunft-Assistent. Später zu klären: Zeitpunkt der Vorqualifikation, benötigte Angaben, Zuständigkeit, Prüfschritt, Kundenfreigabe, Ablage und Übernahme in das CRM. Erst nach dieser Prozessentscheidung eine passende Selbstauskunft einführen.

## V80 · Persönlicher Ruhemodus und zwölfstündige CRM-Sitzung

Die Linkbereiche erscheinen in der Reihenfolge „Portale“, „Qualifikation“, „Ausarbeitung & Beratung“. Ziele und Beratungsunterlagen bleiben gleich. Der Button „Ruhemodus“ steht im internen Kopfbereich und zusätzlich in geöffneten Dialogen. Er verdeckt sofort den gesamten CRM-Inhalt einschließlich Formularen und weiteren offenen Tabs desselben Kontos, ohne abzumelden. Bereits geöffnete Formulare bleiben montiert und behalten ihre Eingaben. Seit V82 wird zusätzlich nach einer Stunde ohne Aktivität automatisch gesperrt.

Jedes aktive interne Konto richtet einmalig eine eigene vierstellige PIN ein. Bis dahin dient die bestehende gemeinsame CRM-PIN nur als Einstieg in die Ersteinrichtung; danach wird ausschließlich die persönliche PIN beim CRM-Einstieg und Entsperren verwendet. Setzen oder Zurücksetzen verlangt eine kürzlich bestätigte Passwortanmeldung. Die Datenbank speichert gesalzene bcrypt-Hashes und begrenzt die PIN-Prüfung nach fünf Fehlversuchen für 15 Minuten, ohne dadurch abzumelden. PINs und Passwörter erscheinen weder im Journal noch im Browser-Speicher. Der Browser speichert nur Sperrmetadaten; ein Entsperrsignal aus einem anderen Tab genügt nicht zur Freigabe.

Die serverseitig bestätigte auth.sessions.created_at bestimmt das Ende zwölf Stunden nach der vollständigen Anmeldung. Token-Refresh und PIN-Entsperren verlängern diese Zeit nicht. Die Oberfläche prüft den Status regelmäßig und beim Zurückkehren in einen Tab; am Ablauf wird automatisch abgemeldet. Eine explizite neue Passwortanmeldung beginnt eine neue Sitzung. Manuelle Abmeldung bleibt jederzeit möglich. Kundenkonten verwenden ihren bisherigen Ablauf. Die rollenbezogenen Handbücher dokumentieren Bedienung, PIN-Wiederherstellung und Sitzungsdauer; private Zugangsdaten werden weiterhin ausschließlich außerhalb dieses Repositorys erzeugt.

Der Worker liefert kompilierte JavaScript- und CSS-Dateien unter `/assets/` für GET/HEAD ausdrücklich über seine bestehende ASSETS-Bindung aus. Diese Dateien sind nicht Teil der vinext-Liste für Dateien aus `public`; ohne die eigene Route endet die Auslieferung beim Worker mit 404, obwohl die Dateien im Paket vorhanden sind. APIs und geschützte Beratungsunterlagen behalten ihre bisherigen Prüfungen.

## V82 · Inaktivitätssperre, PDF-Vorschau und direkte Downloads

Die Inaktivitätssperre wird nach 60 Minuten ohne echte Maus-, Tastatur-, Scroll- oder Touch-Bedienung ausgelöst. Nur Aktivitätszeitpunkte derselben internen Sitzung werden zwischen Tabs geteilt; Token-Refresh und Hintergrundabfragen verlängern die Stunde nicht. Nach Standby und bei Rückkehr in einen Tab wird erneut geprüft. Eine erfolgreiche PIN-Bestätigung startet die Inaktivitätszeit neu, lässt aber das serverseitige Ende der zwölfstündigen Sitzung unverändert.

Alle fünf Blanko-PDFs werden über eine authentifizierte POST-Anfrage mit einer nativen Attachment-Antwort direkt heruntergeladen. Blanko-PDF öffnet keinen sichtbaren Dialog und keinen Tab. Das bestehende Sitzungstoken wird nur im Request-Body an die eigene Anwendung gesendet; es erscheint nicht in einer URL. Der Server prüft Herkunft, bestehende Sitzung und aktive interne Rolle vor der Ausgabe. Ausgefüllte PDFs werden an dieselbe eigene Anwendung gesendet und unverändert zurückgegeben, ohne Datenbank- oder Dateispeicherung. Eingaben und tatsächlich gelesene Request-Bodies sind größenbegrenzt. Ein Fehler erscheint in der Oberfläche.

Ein eigenständiger Vorschau-Button zeigt bei Bedarf Seiten und Zoom. Der lokal ausgelieferte PDF.js-Betrachter rendert die PDF innerhalb der Seite auf Canvas; er benötigt kein eingebautes PDF-Plugin, keinen externen CDN und keine Übertragung von PDF-Inhalten an Dritte. Die Vorschau ist schreibgeschützt; Downloads bleiben interaktiv und enthalten die exakten Formularwerte.

Die Vertragsbestandsaufnahme 1.1 folgt dem vorhandenen Löwen-QM-Layout: dunkelblauer Kopfbereich, echte Bildmarke, türkise Abschnittsmarkierungen und Dokumentenfußzeile. Alle 22 Sparten, 184 kanonischen Felder und 188 Widgets bleiben kompatibel zur bisherigen dreiseitigen Fassung. Die Generatoren unter scripts bilden Hintergrund, Schema und Formular nach. Die Handbücher enthalten die Bedienung der Seite, Download und Vorschau sowie eine eigene Seite zur Bestandsaufnahme. Private Admin-Zugangsdaten bleiben ausschließlich in der vertraulichen Ausgabe außerhalb des Website-Repositorys.
