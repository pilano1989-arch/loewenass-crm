# LöwenAss E-Mail-Vorlagen

In Supabase unter **Authentication → Email Templates** einfügen:

- `Bestaetigung.html` in **Confirm signup**, Betreff: `Bitte bestätige deinen LöwenAss-Zugang`
- `Einladung.html` in **Invite user**, Betreff: `Dein Zugang zur LöwenAss-App`
- `Passwort_zuruecksetzen.html` in **Reset password**, Betreff: `Dein neuer LöwenAss-Zugangslink`

Die Variable `{{ .ConfirmationURL }}` muss unverändert bleiben. Sie enthält den einmaligen Supabase-Link und die in der App übergebene Weiterleitungsadresse.

Unter **Authentication → URL Configuration** hinterlegen:

- Site URL: `https://loewenass-kundenportal.xandi8911.chatgpt.site`
- Redirect URL: `https://loewenass-kundenportal.xandi8911.chatgpt.site/auth/bestaetigen`
- Redirect URL: `https://loewenass-kundenportal.xandi8911.chatgpt.site/aktivieren`
- Redirect URL: `https://loewenass-kundenportal.xandi8911.chatgpt.site/passwort-neu`
