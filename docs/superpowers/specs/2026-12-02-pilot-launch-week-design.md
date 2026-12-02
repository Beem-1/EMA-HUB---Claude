# EMA Hub — Testipilotin julkaisuviikko (suunnitteludokumentti)

- **Päivämäärä:** 2026-12-02
- **Tila:** Luonnos, odottaa hyväksyntää
- **Aikabudjetti:** Päivä 1–2: 8 h/pv, päivä 3–7: 2 h/pv (yht. ~26 h)

## 1. Tarkoitus ja miksi

Viikon päästä **oikea testipilottiryhmä käyttää EMA Hubia** tuotantoympäristössä
omilla puhelimillaan. Tavoite on löytää todellinen kitka (push-ilmoitukset,
liittyminen, vastaaminen, tutkijan seuranta) ennen kuin alustaa tarjotaan
oikealle tutkimusryhmälle keräämään tutkimusaineistoa.

Pilotti on **testipilotti (vaihtoehto A)**: osallistujat ovat tuttuja/kollegoita,
jotka tietävät testaavansa ohjelmistoa. Dataa ei käytetä tutkimukseen ja se
poistetaan pilotin jälkeen.

## 2. Tavoitteet, ei-tavoitteet, anti-tavoitteet

**Tavoitteet**
1. Kolme sovellusta (osallistujan PWA, tutkijan dashboard, julkinen sivusto)
   tuotannossa Netlifyssä, kytkettynä EU-alueen Supabase-projektiin.
2. Koko polku todennettu oikeilla laitteilla (iPhone + Android):
   tutkija luo tutkimuksen → osallistuja liittyy koodilla → push saapuu →
   vastaus tallentuu → näkyy dashboardilla → CSV + koodikirja vientiin.
3. Simulaatioraportin (`scripts/sim-reports/latest.md`) korkean ja keskitason
   löydöt tarkistettu ja aukot paikattu.
4. Pilotti käynnissä päivästä 3 alkaen; päivittäin luetaan palaute ja
   korjataan tärkein ongelma.
5. Päivän 7 lopussa kirjallinen yhteenveto + lista siitä, mitä oikea
   tutkimuspilotti (B) vaatii.

**Ei-tavoitteet (siirretään pilotin jälkeen)**
- Haka / eduGAIN / Entra ID SAML-SSO
- `organizations`-taso, white-label-brändäys, custom domain per asiakas
- `survey_versions`-skeema, ositettu satunnaisotanta, `pg_cron`-poistoagentti
- Natiivit App Store / Google Play -julkaisut
- Maksaminen, laskutus, pakettirajoitusten pakottaminen
- DPA-pohja, DPIA, WCAG-saavutettavuusseloste (tarvitaan B:ssä)

**Anti-tavoitteet (epäonnistuminen vaikka tekniikka toimisi)**
- Testaajat lakkaavat vastaamasta ensimmäisinä päivinä, koska ilmoitukset
  eivät tule tai liittyminen on kankea.
- Sovellus tai sivusto väittää ominaisuuksia, joita ei ole (esim. "Haka ready").
- Osallistujilta kerätään nimeä, sähköpostia tai puhelinnumeroa.
- RLS-sääntöjä heikennetään "jotta pilotti toimisi".
- Salaisuuksia (`sb_secret_*`, VAPID-yksityisavain, JWT:t) päätyy repoon.

## 3. Rajoitteet

- Kaikki `CLAUDE.md`:n säännöt (RLS, anonymiteetti, ei poistoa datalta, vain
  public-domain-kyselyt, simulaatiokoodi erillään tuotannosta).
- Uudet tietokantamuutokset vain **uusina migraatioina**; vanhoja ei muokata.
  Jokainen skeemamuutos ajetaan `scripts/test-db.sh`:lla.
- Kustannuskatto testipilotille: **0–15 €** (Supabase Free EU, Netlify Free,
  vapaaehtoinen verkkotunnus).
- Supabase Free pysäyttää projektin ~7 päivän käyttämättömyyden jälkeen eikä
  tee varmuuskopioita → hyväksyttävä testidatalle, ei oikealle datalle.
- Vercel Hobby kieltää kaupallisen käytön → käytetään Netlifyä (valmiit
  `netlify.toml`-tiedostot kaikissa kolmessa sovelluksessa).
- iOS-push toimii PWA:ssa vain kun sovellus on lisätty Koti-valikkoon
  (iOS 16.4+). Tämä on testattava ja ohjeistettava testaajille.

## 4. Lähestymistavat

| | Kuvaus | Plussat | Miinukset |
|---|---|---|---|
| **1. Tuotanto ensin (valittu)** | Pv 1 tuotanto + puhelintesti, pv 2 hiominen + pilotin valmistelu, pv 3 pilotti alkaa | Suurin riski (PWA/push oikeilla laitteilla) selviää heti; 5 päivää pilottia ja korjauksia | Ensimmäinen päivä on konfiguraatiota |
| 2. Hiominen ensin | Korjaukset paikallisesti, tuotanto viikon lopussa | Pilotti näkee heti viimeistellyn version | Tuotanto- ja push-yllätykset löytyvät liian myöhään |
| 3. Pilotti heti | Julkaisu vähimmäisasetuksin pv 1–2 | Palautetta aikaisin | Huono ensivaikutelma, testaajat väsyvät |

Käyttäjä valitsi vaihtoehdon 1. Kahden 8 h päivän ansiosta pilotti siirtyy
alkamaan päivänä 3 (alun perin päivä 5).

## 5. Päätetty toteutus

### Päivä 1 (8 h) — Tuotanto ja oikea puhelin
0. Työkalut koneelle (puuttuvat nyt): Supabase CLI (`brew install supabase/tap/supabase`)
   ja Postgres 16 (`brew install postgresql@16`) `test-db.sh`:ta varten.
   Käyttäjä luo itse Supabase- ja Netlify-tilit ja kirjautuu (Claude ei luo
   tilejä eikä syötä salasanoja). Netlify kytketään GitHub-repoon
   `Beem-1/EMA-HUB---Claude` web-käyttöliittymästä → automaattinen julkaisu
   jokaisesta `main`-pushista; Netlify CLI:tä ei tarvita.
1. Lähtötarkistus: `tsc --noEmit` + build kaikille kolmelle, `test-db.sh`.
2. Supabase-projekti EU-alueelle (Frankfurt tai Tukholma), migraatiot
   `supabase db push`, Auth: Anonymous (osallistujat) + Email (tutkijat),
   redirect-URL:t, `pg_cron` + `pg_net`.
3. VAPID-avainpari, salaisuudet `supabase secrets set`, `push-scheduler`-funktion
   julkaisu ja 5 min `pg_cron`-ajastus.
4. Ensimmäinen tutkija (käyttäjä itse) `researchers`-tauluun.
5. Netlify: kolme sivustoa, ympäristömuuttujat `.env.example`-pohjien mukaan.
6. Päästä päähän -testi käyttäjän iPhonella (+ Android jos saatavilla).
7. Löydettyjen estävien virheiden korjaus samana päivänä.

### Päivä 2 (8 h) — Hiominen ja pilotin valmistelu
1. Simulaatiolöydöt — **tarkista ensin mitä on jo olemassa**, paikkaa aukot:
   - Hälytystulva: `safety_alerts.status` (open/acknowledged) on jo olemassa →
     varmista ryhmittely per osallistuja ja kuittausnappi dashboardilla.
   - Kriisimodaalin cooldown: 12 h cooldown on jo `survey/[id].tsx`:ssä →
     varmista toiminta.
   - Vanhenevat kyselyt: `expiry_minutes` on jo protokollassa → pilotin
     oletukseksi 120 min; lisää 15 min jälkimuistutus jos push-scheduler sen
     sallii kohtuutyöllä; näytä seuraava kysely etusivulla.
   - 48 h -suodatin: `inactive_48h` on jo osallistujasivulla → varmista.
   - Kieliriippumaton CSV: monivalinnat optioindekseinä codebookissa.
2. Poista/korjaa harhaanjohtavat väitteet: "Haka / eduGAIN / Entra ID ready"
   dashboardin kirjautumis- ja compliance-sivuilta sekä sivustolta → muotoon
   "tulossa" tai poistetaan.
3. Käyttöliittymäläpikäynti (osallistujan liittymis- ja vastauspolku, tutkijan
   etusivu) ja tärkeimpien löydösten korjaus.
4. Pilottimateriaali: testaajan ohje (fi, 1 sivu: liittyminen, Koti-valikko,
   ilmoitusluvat, mitä palautetta halutaan), tietosuojaseloste testipilotille,
   valmis pilottitutkimus (esim. lyhyt päivittäinen mieliala/energia +
   PHQ-8-esimerkki seed.sql:stä), palautekanava.

### Päivät 3–7 (2 h/pv) — Pilotti käynnissä
- **Pv 3:** testaajat liittyvät; seurataan liittymiset ja ensimmäiset pushit.
- **Pv 4–6:** päivittäin: compliance-luvut + palaute → korjataan yksi
  tärkein ongelma → julkaisu.
- **Pv 7:** pilotin yhteenveto (compliance, vanhentuneet, palaute, bugit) +
  lista oikean tutkimuspilotin (B) vaatimuksista: Supabase Pro, DPA,
  alikäsittelijät, tietosuojaseloste, poistokäytäntö, WCAG-seloste, MFA.
  Testidatan poisto.

### Työtapa jokaisessa muutoksessa
- Feature-haara + PR, CI vihreä ennen yhdistämistä.
- Skeemamuutos → uusi migraatio + `smoke.sql`-testi + `test-db.sh`.
- UI-teksti → sekä `fi.json` että `en.json`.

## 6. Oletukset (Clauden tekemiä, korjattavissa)
- Testaajia alle 10, sekalaisesti iPhone ja Android.
- Käyttäjä on itse pilotin tutkija ja ainoa dashboard-käyttäjä.
- Netlifyn oletusverkkotunnukset (`*.netlify.app`) riittävät; oma domain
  vapaaehtoinen.
- Supabase-alue: Tukholma (`eu-north-1`), lähin Suomea.
- Netlify julkaisee GitHub-integraation kautta (ei CLI:tä).
- Jos päivän 1 puhelintesti paljastaa, ettei iOS-push toimi PWA:na, päivän 2
  hiominen väistyy ja korjataan push ensin — pilotti ei ala ilman toimivia
  muistutuksia.
- Palautekanava: yksinkertainen (sähköposti tai jaettu lomake), ei rakenneta
  sovellukseen.

## 7. Jätetään toteuttajalle
- Kunkin korjauksen tarkka UI-toteutus.
- Jälkimuistutuksen toteutustapa (push-scheduler vs. erillinen ajastus).
- Pilottitutkimuksen kysymysten tarkka sisältö (public-domain-rajoissa).
