# EMA Hub — Siirto- ja julkaisudokumentti Claudelle (Virallinen versio)

Tämä kansio (`virallinen EMA HUB`) on puhdas, Git-versioitu lähtöpiste EMA Hubin **virallisen tuotantoversion** rakentamiseen ja julkaisuun Claude Desktopilla.

## 1. Lähtötila (tarkistettu siirtohetkellä)

- **Tyyppitarkistus (`npx tsc --noEmit`)**: Läpäisty virheittä kaikissa kolmessa sovelluksessa (`mobile-app`, `web-dashboard`, `website`).
- **Salaisuustarkistus**: Ei kovakoodattuja API-avaimia, JWT-tokeneita tai VAPID-avaimia lähdekoodissa. Paikalliset `.env`-tiedostot jätettiin tarkoituksella pois tästä kansiosta — tuotantoympäristöä varten luodaan uudet `.env.example`-pohjien mukaisesti.
- **Riippuvuudet (`node_modules`)**: Jätetty pois puhtaasta kopiosta. Aja `npm ci` kansioissa `mobile-app`, `web-dashboard` ja `website` ennen paikallista ajoa tai buildia.
- **Tietokantamigraatiot (`supabase/migrations/`)**: 7 migraatiota valmiina (`20261201000000_initial_schema.sql` → `20261207000000_security_and_correctness_fixes.sql`).
- **Käyttäjäsimulaatio (`scripts/sim-reports/latest.md`)**: PASS (12 käyttäjää, 7 virtuaalipäivää, 0 duplikaattia, 0 haamuvastausta, 0 API-virhettä).

## 2. Virallisen version julkaisulista (Roadmap)

### Vaihe A — Ympäristö ja CI kuntoon
- [ ] Asenna riippuvuudet: `npm ci` (`mobile-app`, `web-dashboard`, `website`).
- [ ] Yhdistä tämä Git-repo GitHubiin (yksityinen tai julkinen).
- [ ] Laajenna `.github/workflows/ci.yml` ajamaan myös `website`-kansion `npm ci`, `npx tsc --noEmit` ja `npm run build`.
- [ ] Varmista, että kaikki 3 buildia (`expo export --platform web`, `web-dashboard` build, `website` build) onnistuvat puhtaasti.

### Vaihe B — UX- ja kliiniset parannukset (simulaatioraportin `scripts/sim-reports/latest.md` pohjalta)
- [ ] **Korkea — Turvahälytysten kuormitus (alert fatigue)**:
  - Dashboardille osallistujakohtainen hälytysten ryhmittely ja kuittaustila.
  - Mobiilisovellukseen kriisiapu-modaalin cooldown-sääntö.
- [ ] **Korkea — Kyselyikkunoiden vanheneminen kiireisillä käyttäjillä**:
  - Harkitse 120 min vastausikkunaa tai 15 min jälkimuistutusta.
  - Näytä seuraavan kyselyn ajankohta osallistujasovelluksen etusivulla.
- [ ] **Keskitaso — Varhaisen keskeyttämisen tunnistus**:
  - Compliance-näkymään "Ei vastauksia 48 h" -suodatin.
  - Vapaaehtoinen keskeytyksen syykysely (tietokantamigraatio `20261206000000_withdrawal_reason.sql` on jo pohjana).
- [ ] **Matala — Kielenvaihto kesken tutkimuksen**:
  - Varmista CSV/codebook-viennissä kieliriippumaton monivalintojen mäppäys optioindekseihin (fi ↔ en).

### Vaihe C — Tuotannon Supabase-pystytys
- [ ] Luo tuotannon Supabase-projekti ja linkitä: `supabase link --project-ref <ref>`.
- [ ] Aja migraatiot: `supabase db push` ja testaa RLS-säännöt oikeaa Postgresia vasten (`scripts/test-db.sh`).
- [ ] Ota käyttöön Auth-asetukset: **Anonymous sign-ins** (osallistujat) + **Email** (tutkijat) + Dashboardin redirect URL:t.
- [ ] Ota käyttöön laajennukset: `pg_cron` ja `pg_net`.
- [ ] Luo VAPID-avainpari (`npx web-push generate-vapid-keys`), aseta salaisuudet (`supabase secrets set ...`), julkaise `push-scheduler` (`supabase functions deploy push-scheduler --no-verify-jwt`) ja ajasta `pg_cron` 5 minuutin välein.
- [ ] Lisää ensimmäinen tutkija `public.researchers`-tauluun.

### Vaihe D — Julkaisu (Netlify / tuotantodomainit)
- [ ] Luo Netlify-sivustot:
  1. `mobile-app` (ympäristömuuttujat: `mobile-app/.env.example`)
  2. `web-dashboard` (ympäristömuuttujat: `web-dashboard/.env.example`)
  3. `website` (ympäristömuuttujat: `website/.env.example`)
- [ ] Tee lopputestaus oikealla puhelimella (myös iOS "Add to Home Screen" + Web Push).

---

## 3. Valmis aloitusprompti Claude Desktopiin

Kopioi ja liitä tämä ensimmäiseksi viestiksi Claude Desktopiin, kun olet valinnut kansion `virallinen EMA HUB`:

> Lue ensin `CLAUDE.md` ja `CLAUDE_HANDOFF.md`. Rakennamme tästä EMA Hubin virallisen tuotantoversion. Käy läpi `CLAUDE_HANDOFF.md`:n julkaisulista, tarkista projektin rakenne ja ehdota konkreettinen toteutusjärjestys aloittaen Vaiheesta A ja Vaiheen B kriittisimmistä parannuksista. Älä muokkaa tiedostoja vielä ennen kuin hyväksyn suunnitelman.
