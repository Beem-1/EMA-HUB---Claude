# EMA Hub — Siirtodokumentti (handoff)

**Päivitetty:** 2026-12-03 · **Vaihe:** testipilotin julkaisuviikko, päivä 1 kesken (puhelintesti tekemättä)

Yksityiskohdat:
- Spec: `docs/superpowers/specs/2026-12-02-pilot-launch-week-design.md`
- Suunnitelma ja päivittäiset komennot: `docs/superpowers/plans/2026-12-02-pilot-launch-week.md`
- Päivän 1 tilanne (2.12.), löydöt ja testaajan ohje: yksityiset pilottimuistiinpanot (repositorion ulkopuolella, `~/Desktop/EMA-HUB-pilotti-muistiinpanot/`)

## 1. Missä ollaan

- **Git:** PR #1 (CI-pohja) ja PR #2 (`pilot/day1-setup`) on yhdistetty `main`iin. `origin/main` = `c5856c1`, CI vihreä. Paikallinen `main` on 24 committia jäljessä.
- **Tarkistukset 3.12.:** `tsc --noEmit` läpi kaikissa kolmessa sovelluksessa, `node scripts/lint-tokens.mjs` läpi. Buildeja ja `test-db.sh`:ta ei ajettu paikallisesti (CI ajaa ne).
- **Supabase:** `ema-hub-pilot` (eu-north-1, Postgres 17; projektin tunnus pilottimuistiinpanoissa). `push-scheduler` versio 1 aktiivinen, pg_cron 5 min välein (2.12. tilanne).
- **Netlify:** julkaisu käsin (`cd <app-kansio> && npx netlify-cli@latest deploy --prod --site <ID>`), ID:t pilottimuistiinpanoissa. Kaikki kolme osoitetta vastaavat 200:
  - https://ema-pilot-app.netlify.app
  - https://ema-pilot-dashboard.netlify.app
  - https://ema-pilot-site.netlify.app
- **Testitutkimus:** `Testipilotti 2026`, liittymiskoodi pilottimuistiinpanoissa (vaihdettu 7.12. ennen repositorion julkaisua). Tuotantokannassa **0 osallistujaa ja 0 ajastettua kyselyä** (lukukysely 3.12.).

## 2. Tuotanto on repoa jäljessä (korjaa ennen puhelintestiä)

- [ ] **Migraatio `20261208000000_recurrence_once_per_schedule.sql` puuttuu tuotannosta** (siellä 7/8).
- [ ] **Push-uudelleenyrityskorjaus (`beb8980`) ei ole julkaistu:** funktio on julkaistu 2.12. ennen committia. Epäonnistunut push jää tuotannossa merkityksi lähetetyksi.
  - Julkaise vasta, kun haaran `fix/pilot-timing-bugs` korjaukset on yhdistetty: `beb8980` sellaisenaan merkitsee epäonnistuneen pushin kyselyn "missed" 60 min jälkeen, vaikka vastausikkuna olisi yhä auki. Haara tuo myös migraation `20261209000000_recurrence_chain_and_min_gap.sql`.
  - Järjestys: ensin `npx supabase db push`, sitten `npx supabase functions deploy push-scheduler --no-verify-jwt`. Migraatio estää uudelleenyrityksiä luomasta toistuvia aikatauluja.
- [ ] **Netlify:** design token- ja UI-muutokset (`2d3d76c`…`a923048`) on tehty käsinjulkaisun käyttöönoton jälkeen. Julkaisusta niiden jälkeen ei ole merkintää → julkaise kaikki kolme `main`ista.

## 3. Seuraavaksi (suunnitelman tehtävät)

- [ ] **1.5** Puhelintesti, 10 kohtaa → päivän 1 löydöt pilottimuistiinpanoissa (taulukko tyhjä).
- [ ] **1.6** Estävien virheiden korjaus.
- [ ] **2.1** Simulaatiolöytöjen aukot (alla).
- [ ] **2.2** Harhaanjohtavat SSO-väitteet pois: `web-dashboard/src/app/compliance/page.tsx` (Haka/eduGAIN/Entra ID "ready") ja `web-dashboard/src/components/AuthGate/AuthGate.tsx` (SAML-nappi, "Demo SSO").
- [ ] **2.3** UI-läpikäynti: osa korjauksista on jo yhdistetty (`5e8740c`…`a923048`); vertaa suunnitelman tehtävään ennen uutta kierrosta.
- [ ] **2.4** Pilottimateriaali: testaajan ohje, tietosuojaseloste, lopullinen pilottitutkimus.
- [ ] **3.1–7.1** Pilotti käyntiin, päivittäinen korjaussykli, yhteenveto.

### Simulaatiolöydöt: tila koodin perusteella (ei ajettu sovelluksessa)

| Löytö | Tila |
| --- | --- |
| Kriisimodaalin cooldown | Koodissa, oletus 12 h (`mobile-app/app/(app)/survey/[id].tsx`) |
| Hälytysten kuittaus | Skeema, RLS ja kuittaus osallistujasivulla olemassa; ryhmittely osallistujittain tarkistamatta |
| "Ei vastauksia 48 h" -suodatin | Koodissa (`participants/page.tsx`, linkki etusivulta) |
| Seuraavan kyselyn aika etusivulla | Koodissa (`dashboard.next_survey`); aikavyöhyke todennettava puhelimella |
| 120 min vastausikkuna | **Puuttuu**: valikossa 30/60/90/180/ei vanhene, oletus 90 (`protocols/[id]/page.tsx`) |
| 15 min jälkimuistutus | Ei löytynyt `supabase/functions/`-hausta; todennäköisesti puuttuu |
| Keskeytyksen syy | Koodissa (mobiili tallentaa, dashboard näyttää) |
| Monivalinnat optioindekseinä CSV:ssä | Koodissa (`web-dashboard/src/utils/exportStudy.ts`); fi/en-vienti todennettava |

### Päivän 1 kitkalöydöt (D1–D8, pilottimuistiinpanoissa)

Avoinna ainakin D1 (120 min), D2 (0–10-asteikko), D6 ("Delete Study" -painike näkyy yhä). D3–D5 tarkistettava uudelleen.

## 4. Huomioitavaa

- Paikallinen haara `fix/push-retry-failed-delivery` (worktree `.worktrees/pr1`, commitit `08044f1`, `f8ef587`) ei jaa historiaa `origin/main`in kanssa, eikä sitä ole originissa. Se on sama korjausaihe eri pohjalla. Älä yhdistä sitä tähän repoon; älä myöskään poista ennen kuin sen tarkoitus on varmistettu.
- Homebrew puuttuu: Supabase CLI ajetaan `npx supabase`, etäkyselyt `npx supabase db query --remote --read-only "<sql>"`.
- Aikataulutaulu on `public.schedules`.
- Supabasen sisäänrakennettu sähköposti: max 2 viestiä/h. Free-projekti pysähtyy noin 7 päivän hiljaisuuteen.
- Koneen kello on eri aikavyöhykkeellä (UTC+8) kuin pilotti: tarkista ajat Helsingin ajassa.

## 5. Pilotin jälkeen (oikea tutkimuspilotti)

Supabase Pro + PITR, DPA ja alikäsittelijälista, lopullinen tietosuojaseloste, poistokäytäntö ja automaatio, WCAG 2.1 AA -seloste, tutkijoiden MFA, SSO (Haka/eduGAIN), GitHub-automaattijulkaisu Netlifyyn.

---

## 6. Aloitusprompti uuteen istuntoon

> Lue `CLAUDE.md`, `CLAUDE_HANDOFF.md`, `docs/superpowers/plans/2026-12-02-pilot-launch-week.md` ja pilottimuistiinpanot (`~/Desktop/EMA-HUB-pilotti-muistiinpanot/`). Aloita handoffin kohdasta 2 (tuotanto repon tasalle) ja jatka tehtävään 1.5. Kysy lupa ennen jokaista tuotantoon kohdistuvaa muutosta.
