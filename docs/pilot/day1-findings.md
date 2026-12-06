# Päivän 1 löydöt

Tilanne: 2026-12-02. Luokat: **E** = estää pilotin, **K** = kitka, **H** = havainto.

## 1.4 Dashboard: testitutkimuksen luonti

Tutkimus `Testipilotti 2026` luotu dashboardin kautta (Chrome). Liittymiskoodi **PILOT-2026**.
Kysely `Daily check-in` (FI + EN): mieliala 0–10, energia 0–10 (sliderit), vapaa teksti (ei pakollinen).
Sääntö: alkaa liittymisestä, satunnainen 09:00–21:00 (local), 3×/pv, väli väh. 90 min, 14 pv,
vastausikkuna 180 min.

| # | Luokka | Havainto | Ehdotus |
|---|---|---|---|
| D1 | K | Vastausikkunassa ei ole 120 min (30/60/90/180/ei vanhene), suunnitelma vaati 120. Käytössä 180 min. | Lisää 120 min -vaihtoehto (kuuluu suunnitelman 2.1 c -kohtaan). |
| D2 | K | Ei 0–10 -asteikkoa valmiina: Quick Rating tarjoaa vain 1–4/5/7/10, Likert 1–5/1–7. 0–10 syntyy vain Slider-kysymyksellä, jonka Min/Max muutetaan käsin. | Lisää "0–10 numeroasteikko" -tyyppi tai ohje. |
| D3 | K | Uusi tutkimus näytti hetken kortissa "Created Invalid Date"; korjaantui sivun latauksen jälkeen. | Kosmeettinen, tarkista päivämäärän jäsennys luonnin jälkeen. |
| D4 | K | Aikataulusääntö on "Participant Local Time", ei Europe/Helsinki. Kierros 1.5 kohdassa 7 varmistaa, näkyvätkö ajat oikein. | Tarkista push-schedulerin aikavyöhykelogiikka. |
| D5 | K | FI-kielen ankkurit esitäyttyvät ("Matala/Korkea") eivätkä käänny EN-teksteistä; FI-esikatselu näyttää EN-kysymykset, kunnes FI täytetään. | Muista täyttää molemmat kielet. |
| D6 | H | Tutkimuksen asetussivulla on näkyvä punainen "Delete Study" -painike, vaikka tietokanta estää tutkimusten poiston. Ei painettu. | Piilota tai muuta "Deactivate". |
| D7 | H | Tutkimuksen luontilomake tarjoaa valmiit pohjat (Mood & Stress Diary, Sleep Diary, Weekly Wellbeing). Pilotissa käytettiin Blank study. | – |
| D8 | H | "Run Push Engine" -painike löytyy Scheduling-sivulta; käytetään testipushiin kohdassa 1.5. | – |

## 1.5 Puhelintesti (täytetään testin aikana)

Testattu 4.12. mobiiliappilla `9914fc2` (haara `Mobiilinäkymän-Appledesign`, ei vielä pushattu).

| Kohta | Tulos | Huomio |
|---|---|---|
| 1 Liittyminen koodilla | OK | |
| 2 Ilmoituslupa + push-tilaus kantaan | OK | |
| 3 Testipush heti | OK | |
| 4 Ilmoitus lukitulle puhelimelle | Osittain (K) | Kyselyilmoitus toimi. Viesteistä ei tule ilmoitusta, ja yksi viesti ei näkynyt. |
| 5 Ilmoituksesta suoraan kyselyyn | **Ei toimi** (K) | Avaa kyselyjen etusivun. |
| 6 Vastaus tallentuu ja näkyy dashboardilla | Osittain (K) | Vastattu-tila näkyy, vastausten sisältöä testaaja ei löytänyt. |
| 7 Ajat Helsingin aikana | OK | Ajat osallistujan paikallista aikaa (aikataulusääntö, vrt. D4). |
| 8 Sulkeminen/avaaminen säilyttää kirjautumisen | OK | |
| 9 Uudelleenliittyminen osallistujakoodilla | OK | |
| 10 Estetyt ilmoitukset / iPhone ilman Koti-valikkoa: sovellus kertoo | **Ei toimi** (K) | Sovellus ei kerro estetyistä ilmoituksista. |

### Selvitys 4.12. (koodi ja lukukyselyt, ei korjauksia)

- **4, viesti-ilmoitus:** toimintoa ei ole. `push-scheduler` lähettää vain kyselyilmoituksia.
- **4, näkymätön viesti (todennäköinen syy, ei toistettu):** viestit ovat kannassa. `mobile-app/app/(app)/chat.tsx` hakee historian vain näkymän latautuessa eikä uudelleen, kun appi palaa taustalta, joten katkon aikana tullut viesti jää näkymättä.
- **5 (syy avoin):** kyselyn suora osoite avautuu oikein julkaistussa apissa työpöytäselaimessa. Epäily: puhelimen ilmoitusklikkauksen polku `mobile-app/public/sw.js` → `hooks/usePushNotifications.ts` hukkaa kohdeosoitteen.
- **6:** vastaukset ovat kannassa arvoineen. Julkaistussa dashboardissa sisältö näkyy kyselyn sivulla (Surveys → kysely); osallistujalistassa näkyy vain tilasto.
- **10:** `mobile-app/utils/webPush.ts` palaa hiljaa, kun lupaa ei myönnetä.

### Uusintatesti 4.12. (korjaukset haarassa `fix/pilot-phone-findings`, julkaistu, ei commitoitu)

| Testi | Tulos | Huomio |
|---|---|---|
| Päivitys uuteen versioon | OK | |
| Ilmoitus → kysely, appi suljettuna | OK | Kohta 5 korjattu. |
| Ilmoitus → kysely, appi taustalla | OK | Kohta 5 korjattu. |
| Viesti näkyy chatissa taustalta palatessa | OK | Viesti-ilmoitus puuttuu yhä (uusi toiminto, vaatii Supabase-muutoksia). |
| Huomautus estetyistä ilmoituksista | **Ei näy** | iPhone, esto tehty Asetuksista; appi ei todennäköisesti näe sitä. Päätös 4.12.: ei sovellusmuutosta, ohje testaajan ohjeeseen (`testaajan-ohje.md`). |
