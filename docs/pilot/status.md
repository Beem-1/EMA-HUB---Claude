# Pilottiviikon tilanne (päivitetty 2026-12-02, päivä 1)

Suunnitelma: `docs/superpowers/plans/2026-12-02-pilot-launch-week.md`
Spec: `docs/superpowers/specs/2026-12-02-pilot-launch-week-design.md`
Haara: `pilot/day1-setup` (pushattu, ei vielä PR:ää / mergeä mainiin)

## Valmis
- **1.0** Lähtötarkistus: tsc ×3 + build ×3 vihreä. Homebrew puuttuu → Supabase CLI
  ajetaan `npx supabase` (v3.5), `test-db.sh` ajetaan vain CI:ssä (ei paikallista Postgresia).
- **1.1** Supabase-projekti `ema-hub-pilot`, ref `asbwmluxtvezzfubvdxc`, eu-north-1,
  Postgres 17. Repo linkitetty. 7/7 migraatiota ajettu. Anonymous + Email -kirjautuminen päällä.
  Kyselyt etänä: `npx supabase db query --remote [--read-only] "<sql>"`.
- **1.2** Supabase-salaisuudet: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
  VAPID_SUBJECT=https://ema-pilot-app.netlify.app, PUSH_SCHEDULER_SECRET (myös Vaultissa
  nimellä `push_scheduler_secret`). `push-scheduler` julkaistu (--no-verify-jwt).
  pg_cron `invoke-push-scheduler` 5 min välein → vastaa 200. README:n cron-ohje korjattu.
- **1.3** Netlify (tiimi `danielbyym`, CLI kirjautunut). Sivustot ja ID:t:
  - ema-pilot-app → https://ema-pilot-app.netlify.app (1731927f-d074-4e01-b487-6a1e711b88bc)
  - ema-pilot-dashboard → https://ema-pilot-dashboard.netlify.app (24df20aa-dd5e-4e86-ab00-8a1ae61d5d57)
  - ema-pilot-site → https://ema-pilot-site.netlify.app (b92c85c9-1c9c-42d4-9897-cb96de8c9005)
  Ympäristömuuttujat asetettu. **Julkaisu käsin** kansiosta käsin:
  `cd <app-kansio> && npx netlify-cli@latest deploy --prod --site <ID>` (käytä ID:tä, ei nimeä).
  GitHub-automaattijulkaisua ei ole kytketty. mobile-appin build käyttää `--clear`
  (Metro-välimuisti upotti muuten vanhan Supabase-URL:n).
  Supabase Auth: Site URL = dashboard, redirect URLs = dashboard/** ja app/**.
- **1.4 osittain** Tutkija `danielbyym@gmail.com` rekisteröity, vahvistettu ja lisätty
  `public.researchers`-tauluun.

## Seuraavaksi
- **1.4 loppuun:** luo testitutkimus dashboardin kautta (käyttäjä kirjautuu itse Chromessa;
  Claude ei syötä salasanoja): päivittäinen kysely (mieliala 0–10, energia 0–10, vapaa
  teksti), 3 kehotetta/pv klo 9–21 Europe/Helsinki, vastausikkuna 120 min. Anna liittymiskoodi.
- **1.5** Puhelintesti (10 kohdan lista suunnitelmassa) → `docs/pilot/day1-findings.md`.
- **1.6** Estävien virheiden korjaus.

## Huomiot
- Supabase sisäänrakennettu sähköposti: max 2 viestiä/h.
- Koneen kello näyttää eri aikavyöhykettä kuin UTC+2 — tarkista ajat Helsingin ajassa.
