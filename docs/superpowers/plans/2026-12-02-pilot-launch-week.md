# EMA Hub — testipilotin julkaisuviikko: toteutussuunnitelma

> **Agenteille:** Pakollinen lisätaito: superpowers:executing-plans (tai
> superpowers:subagent-driven-development). Etene tehtävä kerrallaan ja merkitse
> `- [ ]` → `- [x]` kun tehtävä on valmis.

**Tavoite:** Viikon päästä testipilottiryhmä käyttää EMA Hubia tuotannossa omilla
puhelimillaan, ja jokainen löydetty kitka on joko korjattu tai kirjattu.

**Arkkitehtuuri:** Olemassa oleva pino sellaisenaan: Supabase (EU, Free) +
`push-scheduler` Edge Function + `pg_cron`. Kolme Netlify-sivustoa GitHub-integraatiolla
(`mobile-app` PWA, `web-dashboard`, `website`). Uusia palveluita ei tuoda.

**Teknologiat:** Expo 54 / RN 0.81 (web export), Next.js 16.2.4, Supabase
Postgres + RLS, Deno Edge Functions, Web Push (VAPID), Netlify.

**Spec:** [docs/superpowers/specs/2026-12-02-pilot-launch-week-design.md](../specs/2026-12-02-pilot-launch-week-design.md)

## Näin käytät tätä

Jokainen päivä alkaa **aloitusviestillä**. Kopioi se Claudelle uuteen istuntoon tai
jatka samassa. Sen jälkeen kopioi tehtävien **komennot** yksi kerrallaan. Siirry
seuraavaan vasta, kun **Valmis kun** -ehto täyttyy. Tehtävät, joissa lukee
**👤 Sinä**, teet itse selaimessa. Claude ei luo tilejä, syötä salasanoja eikä
hyväksy käyttöehtoja puolestasi.

## Yleiset rajoitteet (koskevat jokaista tehtävää)

- `CLAUDE.md`:n säännöt: RLS:ää ei heikennetä, osallistujilta ei kerätä nimeä,
  sähköpostia eikä puhelinnumeroa, dataa ei poisteta (deaktivoidaan), repoon
  menee vain public-domain-kyselyitä, simulaatiokoodi pidetään erillään tuotannosta.
- Vanhoja migraatioita ei muokata. Skeemamuutos tehdään uutena migraationa,
  testi lisätään `supabase/tests/smoke.sql`:iin ja ajetaan `scripts/test-db.sh`.
- Uusi UI-teksti lisätään sekä `mobile-app/locales/fi.json`:iin että `en.json`:iin.
  Dashboardin tekstit lisätään sen omaan rakenteeseen.
- Repoon ei commitoida salaisuuksia (`sb_secret_*`, VAPID-yksityisavain, JWT:t,
  `.env*` paitsi `.env.example`).
- Jokainen muutos tehdään feature-haaraan, PR:n CI:n pitää olla vihreä, ja
  yhdistäminen `main`iin julkaisee Netlifyyn automaattisesti.
- Kustannuskatto on 0–15 € (Supabase Free, Netlify Free).
- Supabase-alue on `eu-north-1` (Tukholma).

## Riskikohdat, joita yksikään tehtävä ei automaattisesti testaa

1. **iPhone, jolla PWA:ta ei ole lisätty Koti-valikkoon:** push ei voi toimia.
   Sovelluksen pitää kertoa tämä testaajalle selvästi (Tehtävä 1.5 ja 2.4).
2. **Ilmoituslupa evätty tai peruttu:** osallistuja ei saa muistutuksia eikä
   tiedä sitä. Etusivun pitää näyttää tila (Tehtävä 1.5).
3. **Testaaja on eri aikavyöhykkeellä tai kello siirtyy:** kyselyiden pitää tulla
   paikallisena aikana, `Europe/Helsinki` (Tehtävä 1.5: tarkista ajat).
4. **Sama osallistujakoodi kahdella laitteella tai selaimen data tyhjennetty:**
   osallistujan pitää päästä takaisin koodilla ilman uutta liittymistä (Tehtävä 1.5).
5. **Supabase Free pysähtyy 7 päivän hiljaisuuden jälkeen:** pilotti pitää sen
   aktiivisena, mutta päivän 7 jälkeen se pysähtyy. Tämä kirjataan yhteenvetoon (Tehtävä 7.1).

---

# PÄIVÄ 1 (8 h): tuotanto ja oikea puhelin

**Aloitusviesti:**
```
Lue CLAUDE.md, docs/superpowers/specs/2026-12-02-pilot-launch-week-design.md ja
docs/superpowers/plans/2026-12-02-pilot-launch-week.md. Tänään on PÄIVÄ 1.
Toimi superpowers:executing-plans -taidolla. Odota seuraavaa komentoani.
```

### Tehtävä 1.0: työkalut ja tilit (noin 30 min)

- [x] **👤 Sinä:** Luo tili osoitteessa supabase.com, jos sitä ei vielä ole
  (GitHub-kirjautuminen käy), ja osoitteessa netlify.com (samoin).
- [x] **Komento:**
```
Asenna Supabase CLI ja Postgres 16 Homebrew'lla (supabase/tap/supabase ja
postgresql@16). Käynnistä Postgres, luo tyhjä tietokanta ema_test ja aja
scripts/test-db.sh sitä vasten. Aja lisäksi tsc --noEmit ja production build
kaikille kolmelle sovellukselle. Raportoi tulokset. Älä korjaa mitään vielä.
```
- **Valmis kun:** `test-db.sh` ja kaikki kuusi tarkistusta (3 × tsc, 3 × build) ovat vihreitä,
  tai Claude on listannut, mikä epäonnistui.

### Tehtävä 1.1: Supabase-tuotantoprojekti (noin 1 h)

- [x] **👤 Sinä:** Luo Supabaseen projekti nimellä `ema-hub-pilot` alueelle
  **North EU (Stockholm)**. Tallenna tietokannan salasana salasanamanageriin.
- [x] **👤 Sinä:** Aja terminaalissa `supabase login` ja hyväksy kirjautuminen selaimessa.
- [x] **Komento:**
```
Supabase-projektini ref on <REF> (löytyy Project Settings → General). Linkitä
repo siihen (supabase link), aja migraatiot (supabase db push) ja tarkista, että
kaikki 7 migraatiota menivät läpi. Kerro sitten tarkalleen, mitkä asetukset minun
pitää laittaa päälle Supabasen hallintapaneelissa: Anonymous sign-ins, Email-
kirjautuminen tutkijoille, pg_cron- ja pg_net-laajennukset sekä Auth redirect URL:t
(Netlify-osoitteet tulevat myöhemmin, joten anna paikkamerkit). Älä aja
seed.sql:ää tuotantoon.
```
- [x] **👤 Sinä:** Tee asetukset Clauden ohjeen mukaan.
- **Valmis kun:** `supabase migration list` näyttää 7/7 sekä paikallisesti että etänä.

### Tehtävä 1.2: push-scheduler ja ajastus (noin 1 h)

- [x] **Komento:**
```
Pystytä Web Push tuotantoon. Generoi VAPID-avainpari (npx web-push
generate-vapid-keys) ja generoi satunnainen PUSH_SCHEDULER_SECRET. ÄLÄ tulosta
yksityisavainta tai salaisuutta chattiin äläkä tallenna niitä repoon: aseta ne
suoraan komennolla supabase secrets set (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
VAPID_SUBJECT=mailto:<oma osoitteeni>, PUSH_SCHEDULER_SECRET). Julkaise
push-scheduler komennolla --no-verify-jwt. Kirjoita sitten pg_cron-ajastus, joka
kutsuu funktiota 5 minuutin välein salaisuuden kanssa, ja kerro, ajanko sen SQL
Editorissa itse vai ajatko sen sinä. Anna lopuksi pelkkä VAPID-julkinen avain,
koska tarvitsen sen Netlifyyn.
```
- **Valmis kun:** `supabase functions list` näyttää push-schedulerin, ja
  `select * from cron.job` näyttää 5 min ajastuksen.

### Tehtävä 1.3: Netlify-sivustot (noin 1 h)

- [x] **Komento:**
```
Anna minulle tarkat ohjeet kolmen Netlify-sivuston luomiseen GitHub-reposta
Beem-1/EMA-HUB---Claude: base directory, build command, publish directory ja
Node-versio (.nvmrc) jokaiselle sekä ympäristömuuttujat .env.example-pohjien
mukaan. Supabase URL ja publishable key löytyvät Project Settings → API Keys.
Tarkista samalla, toimivatko netlify.toml-tiedostot sellaisenaan base directoryn
kanssa (esim. mobile-appin "npx expo export" ja publish "dist").
```
- [x] **👤 Sinä:** Luo sivustot ohjeen mukaan. Anna niille nimet, esim.
  `ema-pilot-app`, `ema-pilot-dashboard` ja `ema-pilot-site`.
- [x] **Komento:**
```
Netlify-osoitteet ovat: app <URL>, dashboard <URL>, site <URL>. Päivitä kaikki
repossa olevat viittaukset näihin tarvittaessa (esim. sivuston demo-linkki), ja
kerro, mitkä redirect URL:t lisään Supabase Authiin. Tee muutokset haaraan,
avaa PR ja varmista, että CI menee läpi.
```
- **Valmis kun:** kaikki kolme osoitetta avautuvat selaimessa ilman virheitä.

### Tehtävä 1.4: ensimmäinen tutkija ja testitutkimus (noin 30 min)

- [ ] **👤 Sinä:** Rekisteröidy dashboardiin omalla sähköpostillasi.
- [ ] **Komento:**
```
Rekisteröidyin dashboardiin. Kerro, miten lisään itseni public.researchers-
tauluun ja liitän itseni tutkimukseen (SQL, jonka ajan SQL Editorissa). Luo
sitten dashboardin kautta tai SQL:llä pieni testitutkimus: yksi päivittäinen
kysely (mieliala 0–10, energia 0–10, vapaa teksti), kolme kehotetta päivässä
klo 9–21 Europe/Helsinki ja vastausikkuna 120 min. Anna liittymiskoodi.
```
- **Valmis kun:** dashboard näyttää tutkimuksen, ja sinulla on liittymiskoodi.

### Tehtävä 1.5: päästä päähän -testi oikealla puhelimella (noin 2 h)

- [ ] **👤 Sinä (iPhone):** Avaa app-osoite Safarissa → Jaa → Lisää Koti-valikkoon →
  avaa kotivalikosta → liity koodilla → salli ilmoitukset. Toista Androidilla, jos sellainen on.
- [ ] **Komento:**
```
Testaa kanssani päästä päähän. Käy läpi tämä tarkistuslista ja kysy minulta
jokaisen kohdan tulos:
1) liittyminen koodilla onnistuu, 2) ilmoituslupa myönnetään ja push-tilaus
tallentuu kantaan (tarkista taulusta), 3) lähetä testipush heti (anna tapa
käynnistää push-scheduler käsin tai luoda heti erääntyvä schedule),
4) ilmoitus saapuu lukitulle puhelimelle, 5) ilmoituksesta pääsee suoraan
kyselyyn, 6) vastaus tallentuu ja näkyy dashboardilla, 7) ajat näkyvät
Helsingin aikana, 8) sovelluksen sulkeminen ja avaaminen säilyttää
kirjautumisen, 9) poistettuani sovelluksen ja liityttyäni uudelleen
osallistujakoodilla pääsen takaisin samaan osallistujaan, 10) jos ilmoitukset
ovat estetty tai iPhonessa ei ole käytetty Koti-valikkoa, sovellus kertoo sen.
Kirjaa jokainen epäonnistunut kohta tiedostoon docs/pilot/day1-findings.md.
```
- **Valmis kun:** kaikki 10 kohtaa on testattu, ja tulokset on kirjattu.

### Tehtävä 1.6: estävien virheiden korjaus (loput päivästä)

- [ ] **Komento:**
```
Lue docs/pilot/day1-findings.md. Korjaa ensin kaikki, mikä estää pilotin
(liittyminen, push, vastauksen tallennus), käyttäen superpowers:systematic-
debugging -taitoa. Yksi korjaus per haara ja PR, CI vihreä, ja yhdistä vasta kun
olen testannut puhelimella. Jos iOS-push ei toimi PWA:na, keskity siihen
kokonaan: specin mukaan pilotti ei ala ilman toimivia muistutuksia.
```
- **Valmis kun:** testilistan kohdat 1–6 toimivat sekä iPhonella että Androidilla.
- [ ] **Päivän lopetus:**
```
Päivitä suunnitelmatiedoston valintaruudut tämän päivän osalta, commitoi ja
kerro, mitä huomiselle jäi.
```

---

# PÄIVÄ 2 (8 h): hiominen ja pilotin valmistelu

**Aloitusviesti:**
```
Lue CLAUDE.md, spec ja docs/superpowers/plans/2026-12-02-pilot-launch-week.md
sekä docs/pilot/day1-findings.md. Tänään on PÄIVÄ 2. Jos päivän 1 estäviä
virheitä on vielä auki, aloitetaan niistä. Odota komentoani.
```

### Tehtävä 2.1: simulaatiolöydöt, tarkistus ennen rakentamista (noin 3 h)

- [ ] **Komento:**
```
Käy läpi scripts/sim-reports/latest.md:n neljä löytöä. Monet on jo osittain
tehty: safety_alerts.status (open/acknowledged), 12 h kriisicooldown
mobile-app/app/(app)/survey/[id].tsx:ssä, inactive_48h-suodatin
osallistujasivulla ja expiry_minutes protokollissa. Tarkista jokainen
ajamalla sovellusta (mock-supabase riittää), ja raportoi taulukkona:
toimii / osittain / puuttuu. Älä muokkaa vielä.
```
- [ ] **Komento:**
```
Toteuta puuttuvat ja osittaiset kohdat tässä järjestyksessä, kukin omaksi
PR:kseen TDD:llä, jos logiikkaa on testattavissa:
(a) dashboard: avoimet hälytykset ryhmiteltynä osallistujittain + kuittausnappi,
joka kirjaa acknowledged_by/at ja audit_login,
(b) osallistujan etusivu: "Seuraava kysely klo HH:MM" Helsingin ajassa,
(c) uusien protokollien expiry_minutes-oletukseksi 120,
(d) CSV/codebook: monivalinnat optioindekseinä kielestä riippumatta.
15 min jälkimuistutus vain, jos push-schedulerin rakenne sallii sen alle
tunnissa. Muuten kirjaa se pilotin jälkeiseen listaan.
```
- **Valmis kun:** jokainen kohta on joko yhdistetty `main`iin vihreällä CI:llä tai
  kirjattu perusteluineen siirretyksi.

### Tehtävä 2.2: harhaanjohtavat väitteet pois (noin 30 min)

- [ ] **Komento:**
```
Etsi kaikista kolmesta sovelluksesta väitteet ominaisuuksista, joita ei ole
toteutettu: Haka / eduGAIN / Entra ID / SAML "ready", Demo SSO, white-label,
custom domain, App Store -sovellus ja vastaavat. Näytä lista. Ehdota jokaiselle:
poista tai muuta muotoon "tulossa". Tee muutokset hyväksyntäni jälkeen yhteen PR:ään.
```
- **Valmis kun:** `grep -ri "ready" | grep -i "haka\|saml"` ei löydä mitään
  käyttäjälle näkyvää.

### Tehtävä 2.3: käyttöliittymän läpikäynti (noin 2 h)

- [ ] **Komento:**
```
Käytä ui-design-review:ui-review -taitoa osallistujan polkuun (login → liittyminen
→ suostumus → etusivu → kysely → valmis) mobiilikoossa sekä tutkijan etusivuun
ja osallistujasivuun. Anna 10 tärkeintä korjausta järjestyksessä.
```
- [ ] **Komento:**
```
Korjaa listan 5 tärkeintä ui-design-review:ui-polish -taidolla. Muut kirjaa
docs/pilot/backlog.md:hen.
```
- **Valmis kun:** korjaukset ovat tuotannossa, ja muut löydöt on kirjattu backlogiin.

### Tehtävä 2.4: pilottimateriaali (noin 1,5 h)

- [ ] **Komento:**
```
Tee kansioon docs/pilot/:
1) testaajan-ohje.md (suomeksi, 1 sivu): mikä pilotti on, liittyminen
koodilla, iPhonen Koti-valikko kuvailtuna vaihe vaiheelta, ilmoitusluvat,
pilotin kesto (pv 3–7), mitä palautetta haluan ja minne (oma sähköpostini),
ja että data poistetaan pilotin jälkeen,
2) tietosuojaseloste-testipilotti.md: rekisterinpitäjä minä, mitä kerätään
(anonyymi koodi, vastaukset, push-tilaus, ei nimeä/sähköpostia/puhelinta),
missä (Supabase EU, Tukholma; Netlify), kuinka kauan (poisto pilotin jälkeen),
oikeudet,
3) pilottitutkimuksen lopullinen kokoonpano: muokkaa Tehtävän 1.4 tutkimusta
tarvittaessa ja lisää PHQ-8 seed.sql:n mallin mukaan viikkokyselyksi.
Laita tietosuojaseloste myös sovelluksen privacy-sivulle studyn tietosuojateksti-
kenttään.
```
- [ ] **👤 Sinä:** Lue ohje ja seloste. Lähetä testaajille kutsu ohjeineen,
  pilotti alkaa huomenna.
- **Valmis kun:** testaajilla on ohje ja liittymiskoodi.
- [ ] **Päivän lopetus:** sama kuin päivänä 1.

---

# PÄIVÄT 3–7 (2 h/pv): pilotti käynnissä

**Aloitusviesti (joka päivä, vaihda päivän numero):**
```
Lue spec, suunnitelma, docs/pilot/backlog.md ja docs/pilot/pilot-log.md (jos on).
Tänään on PÄIVÄ <N>, ja pilotti on käynnissä. Odota komentoani.
```

### Tehtävä 3.1 (päivä 3): liittymisten seuranta

- [ ] **Komento:**
```
Anna SQL-kysely, jonka ajan Supabasen SQL Editorissa ja joka näyttää per
osallistuja: liittymisaika, push-tilaus olemassa (kyllä/ei), lähetetyt /
vastatut / vanhentuneet kyselyt tähän mennessä. Ei henkilötietoja, vain
osallistujakoodit. Luon docs/pilot/pilot-log.md:n, ja sinä kirjaat sinne tulokset,
kun liitän ne.
```
- [ ] **👤 Sinä:** Aja kysely ja liitä tulos Claudelle. Jos joku testaaja ei ole
  liittynyt tai push-tilaus puuttuu, ota häneen yhteyttä.

### Tehtävä 3.2–6.x (päivät 3–6): päivittäinen korjaussykli

- [ ] **Komento (joka päivä):**
```
Tässä tämän päivän palaute ja seurantakyselyn tulos: <liitä>. Kirjaa ne
pilot-log.md:hen. Valitse yksi tärkein ongelma (kriteerit: estääkö
vastaamista > aiheuttaako vanhenemisia > hämmentääkö), selitä valinta
yhdellä lauseella ja korjaa se superpowers:systematic-debugging-taidolla omaan
PR:äänsä. Muut ongelmat backlogiin.
```
- **Valmis kun:** korjaus on tuotannossa, ja pilot-log on päivitetty.

### Tehtävä 7.1 (päivä 7): yhteenveto ja seuraava askel

- [ ] **Komento:**
```
Kirjoita docs/pilot/yhteenveto.md: compliance-%, vanhentuneiden osuus,
push-onnistuminen iPhone vs Android, löydetyt ja korjatut bugit,
backlogin 10 tärkeintä. Kirjoita sitten osio "Mitä oikea tutkimuspilotti (B)
vaatii": Supabase Pro + PITR, DPA-pohja ja alikäsittelijälista, lopullinen
tietosuojaseloste, poistokäytäntö (retention_delete_at + automaatio), WCAG 2.1 AA
-seloste, tutkijoiden MFA ja huomio siitä, että Supabase Free pysähtyy noin
7 päivän hiljaisuuden jälkeen. Anna lisäksi lyhyt arvio, mitkä Geminin
arkkitehtuuridokumentin kohdat (organizations, survey_versions, ositettu
otanta, Haka) kannattaa tehdä seuraavaksi ja missä järjestyksessä.
```
- [ ] **Komento:**
```
Kerro, miten testidata poistetaan tuotannosta CLAUDE.md:n sääntöjä rikkomatta
(tutkimuksia ei voi poistaa). Vaihtoehdot: uusi puhdas Supabase-projekti B:lle
vai deaktivointi. Suosittele yhtä.
```
- **Valmis kun:** yhteenveto on commitoitu, ja seuraavan vaiheen päätös on tehty.
