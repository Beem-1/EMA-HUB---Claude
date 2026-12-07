# Dashboardin sanasto: tarkistus ja muutosehdotukset

Tarkistettu 2026-12-07, haara `sanasto-FIN-ENG`. Lähde: kaikki käyttäjälle näkyvät tekstit
kansiosta `web-dashboard/src` (noin 1 500 tekstiä). Dashboard on tällä hetkellä vain englanniksi.

**Kenelle teksti on:** tutkijalle. Tutkimusalan termit, jotka tutkija tuntee (Likert, koodikirja,
PI), saavat jäädä. Muutettavaksi ehdotetaan **teknistä kieltä, markkinointikieltä ja kohtia, joissa
samalla asialla on monta nimeä**.

---

## 1. Suurin ongelma: sama asia, monta nimeä

Nämä hämmentävät eniten, koska käyttäjä luulee niiden olevan eri asioita.

| Asia | Nyt käytössä olevat nimet | Ehdotus (EN) | Ehdotus (FI) |
|---|---|---|---|
| Osallistujan oma koodi | Participant ID, Access Code, participant code, anonymous ID, Personal ID | **participant code** | **osallistujakoodi** |
| Tutkimuksen yhteinen koodi | Study Join Code, Participant Join Code, join code, study code | **join code** | **liittymiskoodi** |
| Linkki, jolla liitytään | Magic Link, Personal Magic Join QR, join link | **join link** | **liittymislinkki** |
| Kutsumateriaali | Invite / QR Kit, Invite & QR Poster, QR Flyer, Print Flyer, QR poster | **invite (QR poster)** | **kutsu (QR-juliste)** |
| Vastaus kyselyyn | Responses, Answers, Submissions, check-ins, Logged check-in, Responses Logged | **answers** | **vastaukset** |
| Kyselyn lähettäminen | prompts, sends, Broadcast, Scheduled send, Trigger Date, Send queue | **send / scheduled send** | **lähetys / ajastettu lähetys** |
| Kuinka hyvin vastataan | Adherence, Schedule Adherence, compliance, completion rate, Dropout Watch | **answer rate** | **vastausprosentti** |
| Tutkimus | study, study protocol, Study configuration, Study Settings | **study** | **tutkimus** |
| Testaaminen itse | Test as Participant, Test on me, Test App | **Try as participant** | **Kokeile osallistujana** |
| Uusi kysely | Create Survey, New Survey, Create New Survey | **New survey** | **Uusi kysely** |
| Kirjautuminen | Sign In, Log In, Log Out | **Sign in / Sign out** | **Kirjaudu / Kirjaudu ulos** |
| Vastausaika | Time limit to answer, expiring, Open for … min, Window, Expiry | **time to answer** | **vastausaika** |
| Turvahälytys | Safety alert, Clinical safety trigger, Clinical trigger, Safety threshold, Alert | **safety alert** (ja raja: **alert limit**) | **turvahälytys** / **hälytysraja** |

### Poistamisen sanat sekaisin

Nyt on käytössä Archive, Withdrawn, Remove, Delete Selected ja Erase data (GDPR). Ne tekevät eri
asioita, mutta nimistä ei näe eroa. Ehdotus:

| Toiminto | Ehdotus (EN) | Ehdotus (FI) | Mitä se tekee (näytetään käyttäjälle) |
|---|---|---|---|
| Archive | **Archive** | **Arkistoi** | Ei saa enää kyselyitä, vastaukset säilyvät |
| Withdrawn | **Withdrew** | **Keskeytti** | Osallistuja lopetti itse |
| Delete Selected / Remove | **Remove** | **Poista** | Vain jos vastauksia ei ole |
| Erase data (GDPR) | **Erase permanently** | **Poista pysyvästi** | Kaikki tiedot pois, ei voi perua |

---

## 2. Tekninen kieli, joka kannattaa vaihtaa

| Nyt | Missä | Ehdotus (EN) | Ehdotus (FI) |
|---|---|---|---|
| Creates an isolated RLS-protected study workspace | Uusi tutkimus | Only your research team can see this study. | Vain tutkimusryhmäsi näkee tämän tutkimuksen. |
| GDPR De-Identified · Row-Level Security Enforced | Kirjautuminen | Anonymous participants · Data visible only to your team | Osallistujat anonyymejä · Tiedot vain omalle ryhmälle |
| live telemetry | Etusivu, ei tutkimuksia | live answers | vastaukset reaaliajassa |
| Anchor Event / Anchor Event Name | Aikataulu | Event date / Event name | Tapahtumapäivä / Tapahtuman nimi |
| Recurrence | Lähetys | Repeats | Toistuu |
| Broadcast to all … participants? | Lähetys | Send to all … participants? | Lähetetäänkö kaikille … osallistujalle? |
| Lifecycle | Osallistujan tiedot | Status | Tila |
| Inspect / Close inspector | Osallistujat | Details / Close | Tiedot / Sulje |
| Instruction / Stem, Section Note, Read-only prompt | Kyselyeditori | Info text (no answer) | Ohjeteksti (ei vastausta) |
| Slider (VAS) / Slider (0–100 VAS) | Kyselyeditori | Slider (0–100) | Liukusäädin (0–100) |
| Conditional visibility (Show if...) | Kyselyeditori | Show only if… | Näytä vain jos… |
| Condition source question / operator / value | Kyselyeditori | Based on question / Rule / Value | Kysymys / Ehto / Arvo |
| Safety threshold operator / value | Kyselyeditori | Alert when answer is / Alert limit | Hälytä kun vastaus on / Hälytysraja |
| Lowered after popup | Vastaukset | Changed answer after crisis message | Muutti vastausta kriisiviestin jälkeen |
| (EN fallback) | Kysymykset | (English, no Finnish text) | (englanniksi, suomenkielinen puuttuu) |
| Import JSON / Survey specification JSON | Kyselyeditori | Import from file | Tuo tiedostosta |
| median response latency | Vienti | median time to answer | vastausajan mediaani |
| long-format dataset (one row per question answered) | Vienti | one row per answer | yksi rivi per vastaus |
| UTF-8 with BOM … zero broken characters | Vienti | Opens correctly in Excel, R, SPSS and Python, also with ä and ö. | Aukeaa oikein Excelissä, R:ssä, SPSS:ssä ja Pythonissa, myös ä- ja ö-kirjaimet. |
| Reset event surveys / …event-triggered survey completions… (subject to database data-retention policies) | Osallistujat | Allow event surveys again | Salli tapahtumakyselyt uudelleen |
| Archive and free slot / Hold to archive and free an active license slot | Osallistujat | Archive (frees a place) | Arkistoi (vapauttaa paikan) |
| Dynamic White-Label Theme (Apple 4.3a) | Brändäys | App name and colours | Sovelluksen nimi ja värit |
| Institutional License Tier / slots | Brändäys | Plan / participant places | Paketti / osallistujapaikat |
| Consent Version (IRB Traceability) | Brändäys | Consent version | Suostumuksen versio |
| Data Retention / Auto-Delete Date (GDPR) | Brändäys | Delete data on | Tiedot poistetaan |
| IRB Safety Mode / Option A / Option B | Turvallisuus | Safety mode: Monitored / Anonymous | Turvatila: Seurattu / Anonyymi |
| SSO redirect initiated. Complete sign-in with your institution IdP. | Kirjautuminen | Continue signing in on your university's page. | Jatka kirjautumista yliopistosi sivulla. |
| SAML 2.0 / eduGAIN SSO is not configured on this Supabase project yet. | Kirjautuminen | University sign-in is not set up yet. | Yliopistokirjautumista ei ole vielä otettu käyttöön. |
| Could not reach the database … check the Supabase dashboard. | Kaikkialla | Could not connect. Try again in a moment. | Yhteys ei toimi. Yritä hetken päästä uudelleen. |
| Error fetching participants / Error fetching surveys | Virheet | Could not load participants. | Osallistujia ei voitu ladata. |
| Governance | Valikko | Data & privacy | Tiedot ja tietosuoja |
| Command Menu / Quick jump & actions (⌘K) | Yläpalkki | Search (⌘K) | Haku (⌘K) |
| Layout density: Comfortable / Compact | Asetukset | Spacing: Normal / Tight | Väljyys: Normaali / Tiivis |
| Theme: Botanical Light / Obsidian Dark | Komentovalikko | Light / Dark | Vaalea / Tumma |
| Owner (Legacy) / Collaborator (Legacy) | Tutkimusryhmä | Piilota uusilta valinnoilta | Piilota uusilta valinnoilta |
| De-identified exports & audit logs | Roolit | Data downloads and activity log | Aineiston lataus ja tapahtumaloki |
| Erasures on request | Tutkimuksen tila | Data erased on request | Pyynnöstä poistetut tiedot |

---

## 3. Epäselvät tai harhaanjohtavat kohdat

| Nyt | Ongelma | Ehdotus (EN) | Ehdotus (FI) |
|---|---|---|---|
| Needs Check-in | "Check-in" tarkoittaa muualla kyselyä. Nyt se tarkoittaa "tarvitsee muistutuksen". | Needs a reminder | Tarvitsee muistutuksen |
| Inactive 48h+ / participants quiet for 48 hours | Kaksi muotoa samasta | No answers in 48 h | Ei vastauksia 48 h |
| Waiting for Answers / View Queue | Kortti puhuu vastauksista, nappi jonosta | Not answered yet / See who | Vastaamatta / Katso ketkä |
| Schedule Adherence % | Kuvaus sanoo "answered on time" | Answered on time | Vastattu ajallaan |
| Done / Pending / Missed | Pending voi tarkoittaa "ei vielä lähetetty" | Answered / Waiting / Missed | Vastattu / Odottaa / Jäi väliin |
| Trigger Date | Tekninen | Send date | Lähetyspäivä |
| None (One-off) | Kaksoisilmaus | Once | Kerran |
| Responses (välilehti) vs. Answers (lista) | Sama asia | Answers | Vastaukset |

---

## 4. Markkinointikieli ja liian vahvat lupaukset

Työkalussa nämä vievät huomion pois itse asiasta. Jotkut lupaavat asioita, joita sovellus ei voi
taata.

| Nyt | Ehdotus |
|---|---|
| This page gives you a real-time pulse of your study. | This page shows how your study is going. / Tällä sivulla näet, miten tutkimus etenee. |
| …speed up procurement approval from months to days. | Poista. Lupausta ei voi taata. |
| …making GDPR and university IRB/ethics approval straightforward. | …which helps with GDPR and ethics review. / …mikä helpottaa tietosuoja- ja eettistä arviointia. |
| Start on Enrollment (Most Popular) | When each participant joins (recommended) / Kun osallistuja liittyy (suositus) |
| Generated 100% locally — no third-party tracking. | Made on your computer. No tracking. / Tehdään omalla koneellasi, ei seurantaa. |
| Live Data Preview (First 5 Rows) | Preview: first 5 rows / Esikatselu: 5 ensimmäistä riviä |
| Saved! Participants entering this study code now receive the updated white-label theme and safety protocol dynamically. | Saved. Participants see the changes next time they open the app. / Tallennettu. Osallistujat näkevät muutokset, kun avaavat sovelluksen seuraavan kerran. |

---

## 5. Lyhenteet, jotka kannattaa avata ensimmäisellä kerralla

Tutkija tuntee nämä yleensä, mutta tutkimusavustaja tai opiskelija ei välttämättä.
Ehdotus: kirjoita auki näkyvään tekstiin tai vihjeeseen (tooltip).

- **PI** → Principal Investigator / vastuullinen tutkija
- **RA** → Research Assistant / tutkimusavustaja
- **IRB** → ethics committee / eettinen toimikunta (Suomessa ei puhuta IRB:stä)
- **ESM / EMA** → näytä kerran selitys: "short surveys several times a day" / "lyhyitä kyselyitä useita kertoja päivässä"
- **VAS** → poista (liukusäädin riittää)
- **Likert** → saa jäädä, lisää esimerkki "1 = täysin eri mieltä … 5 = täysin samaa mieltä"
- **DPO** → tietosuojavastaava
- **SSO / Haka / eduGAIN / Entra ID** → näytä yksi teksti: "University sign-in" / "Yliopistotunnuksilla"

---

## 6. Ehdotettu yhteinen sanasto (FI ↔ EN)

Tätä listaa voi käyttää, kun dashboard käännetään suomeksi.

| EN | FI |
|---|---|
| study | tutkimus |
| survey | kysely |
| question | kysymys |
| answer | vastaus |
| participant | osallistuja |
| participant code | osallistujakoodi |
| join code | liittymiskoodi |
| join link | liittymislinkki |
| invite | kutsu |
| schedule | aikataulu |
| send / scheduled send | lähetys / ajastettu lähetys |
| send now | lähetä nyt |
| time to answer | vastausaika |
| answer rate | vastausprosentti |
| missed | jäi väliin |
| reminder | muistutus |
| event date | tapahtumapäivä |
| event survey | tapahtumakysely |
| test participant | testiosallistuja |
| archive | arkistoi |
| erase permanently | poista pysyvästi |
| safety alert | turvahälytys |
| alert limit | hälytysraja |
| crisis message | kriisiviesti |
| consent | suostumus |
| privacy notice | tietosuojaseloste |
| data export | aineiston lataus |
| codebook | koodikirja |
| research team | tutkimusryhmä |
| activity log | tapahtumaloki |
| messages | viestit |
| overview | yleiskatsaus |
| settings | asetukset |
