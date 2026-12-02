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

| Kohta | Tulos | Huomio |
|---|---|---|
| 1 Liittyminen koodilla | | |
| 2 Ilmoituslupa + push-tilaus kantaan | | |
| 3 Testipush heti | | |
| 4 Ilmoitus lukitulle puhelimelle | | |
| 5 Ilmoituksesta suoraan kyselyyn | | |
| 6 Vastaus tallentuu ja näkyy dashboardilla | | |
| 7 Ajat Helsingin aikana | | |
| 8 Sulkeminen/avaaminen säilyttää kirjautumisen | | |
| 9 Uudelleenliittyminen osallistujakoodilla | | |
| 10 Estetyt ilmoitukset / iPhone ilman Koti-valikkoa: sovellus kertoo | | |
