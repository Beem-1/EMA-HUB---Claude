# EMA Hub — Käyttäjäsimulaation raportti

- **Aika**: 2026-12-02T05:24:50.334Z
- **Profiili**: `smoke` (12 käyttäjää, 7 virtuaalipäivää, seed `42`)
- **Tila**: Normaali
- **Kohde**: `http://127.0.0.1:62054`
- **Kesto**: **215 ms**
- **Tulos**: PASS (kaikki tarkistukset läpäisty)

## Yhteenveto

| Mittari | Arvo |
| --- | ---: |
| Osallistujat (keskeyttäneet) | 12 (1) |
| Aikataulut yhteensä | 316 |
| Suoritetut / Vanhentuneet / Avoimet | 245 / 63 / 8 |
| Kokonais-compliance | 77.5 % |
| Tallennetut vastaukset | 854 |
| Tapahtumapohjaiset kirjaukset | 16 |
| Kliiniset turvahälytykset | 35 |
| Chat-viestit | 18 |
| API-pyynnöt (p50 / p95 / max) | 763 (0.56 / 1.6 / 4 ms) |
| Kaaoshäiriöt / Uudelleenyritykset | 0 / 0 |

## UX- ja kitkaraportti

| Osa-alue | Arvosana |
| --- | ---: |
| Osallistujakokemus | **76 / 100** |
| Tutkijakokemus | **80 / 100** |
| Tekninen luotettavuus | **100 / 100** |

### Havaitut kitkakohdat

- **🔴 Korkea — Kliinisten turvahälytysten kuormitus (alert fatigue)** (*Tutkija & Osallistuja*): 35 hälytystä (5.0/pv, keskim. 11.7/kuormittunut käyttäjä). **Suositus:** Lisää dashboardille osallistujakohtainen hälytysten ryhmittely, kuittaustila ja mobiilisovellukseen kriisiapu-modaalin cooldown-sääntö.
- **🔴 Korkea — Kyselyikkunoiden vanheneminen kiireisillä käyttäjillä** (*Osallistuja*): Kokonaisvanheneminen 19.9 %, kiireisillä 53.8 %. **Suositus:** Harkitse 120 min vastausikkunaa tai kevyttä 15 min jälkimuistutusta sekä seuraavan kyselyn ajankohdan näyttämistä etusivulla.
- **🟡 Keskitaso — Varhaisen keskeyttämisen tunnistus** (*Tutkija*): 1 keskeyttäjää (1 merkitty withdrawn). **Suositus:** Lisää Compliance-näkymään automaattinen "Ei vastauksia 48 h" -suodatin ja vapaaehtoinen keskeytyksen syykysely.
- **🔵 Matala — Kielenvaihto kesken tutkimuksen** (*Tutkija*): 1 käyttäjää vaihtoi kieltä (fi ↔ en) tutkimuksen aikana. **Suositus:** Varmista CSV-viennissä, että monivalinnat mäpätään kieliriippumattomasti optioindekseihin (codebook) molemmilla kielillä.

### Simuloitu käyttäjäpalaute persoonittain

- **Tunnollinen vastaaja (4.8/5 ★)**: Sujuva arjessa (98 % suoritettu, 10 omaa havaintoa). Lyhyet kyselyt ja anonyymi liittyminen toimivat hyvin.
- **Kiireinen / unohtelias (2.6/5 ★)**: 54 % kyselyistä vanheni ennen vastaamista (28 kpl) — vastausikkuna tuntuu kiireessä tiukalta.
- **Offline-matkustaja (4.4/5 ★)**: 7 offline-erää synkronoitui ilman duplikaatteja; näkyvä synkronoinnin tila parantaisi luottamusta.
- **Korkean kuormituksen käyttäjä (3.8/5 ★)**: Kriisiapu ja chat tavoitettavissa (35 hälytystä), mutta toistuva modaali hyötyisi cooldown-säännöstä.
- **Keskeyttäjä (3/5 ★)**: Aktiivisuus hiipui alun jälkeen (4 valmista, 1 keskeytti) — kaipaisi kevyempää muistutusrytmiä.
- **Reunatapauskäyttäjä (4.3/5 ★)**: Erikoismerkit, kielenvaihto ja kaksoislähetykset toimivat virheettä (16 valmista, 0 kaatumista).

## Persoonakohtainen käyttäytyminen

| Persoona | Käyttäjiä | Valmiit | Vanhentuneet | Tapahtumat | Offline-erät | Turvahälytykset | Chat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tunnollinen vastaaja (`compliant`) | 4 | 109 | 2 | 10 | 0 | 0 | 0 |
| Kiireinen / unohtelias (`intermittent`) | 2 | 24 | 28 | 0 | 0 | 0 | 0 |
| Offline-matkustaja (`offline_sync`) | 1 | 21 | 6 | 0 | 7 | 0 | 0 |
| Korkean kuormituksen käyttäjä (`high_distress`) | 3 | 71 | 11 | 4 | 0 | 35 | 3 |
| Keskeyttäjä (`early_dropout`) | 1 | 4 | 4 | 1 | 0 | 0 | 0 |
| Reunatapauskäyttäjä (`edge_case`) | 1 | 16 | 12 | 1 | 0 | 0 | 0 |

## Eheystarkistukset

- [x] **Ei duplikaattivastauksia (upsert-idempotenssi)**: 854 vastausta tarkistettu, 0 duplikaattia.
- [x] **Valmiiden aikataulujen ja vastausten täsmäys**: Kaikilla 245 suoritetulla aikataululla on tallennetut vastaukset.
- [x] **Ehdollisten kysymysten (show_if) eheys**: 261 kyselysuoritusta tarkistettu, 0 haamuvastausta.
- [x] **Kliinisten turvahälytysten (safety_alerts) kattavuus**: 35 turvahälytystä kirjattu (35 raja-arvon ylitystä).
- [x] **CSV/Codebook-vientikelpoisuus (monivalinnat)**: Kaikki 75 monivalintavastausta vastaavat määriteltyjä vaihtoehtoja.
- [x] **Tutkijan chat-vastaukset ja audit-loki**: Osallistujaviestejä: 3, tutkijan vastauksia: 3, audit-merkintöjä: 2.
- [x] **Virheellisten klinikkakoodien hylkäys**: 1/1 virheellistä liittymisyritystä hylättiin oikein.
- [x] **Ei odottamattomia API-virheitä**: 0 odottamatonta virhettä (763 pyyntöä, 0 kaaoshäiriötä, 0 onnistunutta uudelleenyritystä).
