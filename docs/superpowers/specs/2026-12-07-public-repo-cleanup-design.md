# Repositorion julkaisu: pilottitietojen siivous

Päivä: 2026-12-07. Koko: pieni muutos.

## Tarkoitus

EMA Hub tehdään Konstan kanssa yhdessä avoimen lähdekoodin projektina, joten
GitHub-repositorio muutetaan yksityisestä julkiseksi. Projekti on jo valmis
siihen (AGPL-3.0, `CLA.md`, `CONTRIBUTING.md`). Gitleaks ei löytänyt historiasta
avaimia. Ennen julkaisua repositoriosta poistetaan käynnissä olevan pilotin
tiedot, joita ei ole tarkoitettu julkisiksi.

## Tavoitteet

- Repositorion nykyisissä tiedostoissa ei ole pilotin liittymiskoodia,
  Supabase-projektin tunnusta, Netlify-sivujen tunnuksia eikä Netlify-tiimin nimeä.
- Pilotin liittymiskoodi vaihdetaan, joten historiaan jäävä vanha koodi ei enää toimi.
- Pilottimuistiinpanot säilyvät käyttäjällä, mutta repositorion ulkopuolella.
- Lopuksi repositorio muutetaan julkiseksi.

## Ei tavoitteita

- Historiaa ei kirjoiteta uudelleen. Tunnukset jäävät vanhoihin committeihin, mutta
  ilman avaimia niillä ei pääse mihinkään, ja vanha koodi on vaihdettu.
- Pilotin infrastruktuuria (Supabase, Netlify) ei muuteta liittymiskoodia lukuun ottamatta.

## Huonoja lopputuloksia

- Pilotin nykyiset osallistujat menettävät pääsyn. Näin ei käy, koska he
  käyttävät omia osallistujakoodejaan; liittymiskoodia tarvitaan vain liittymiseen.
- Muistiinpanot katoavat kokonaan.

## Tavat (valittu: 1)

1. **Siivous ja koodin vaihto (valittu).** Nopea, ei haittaa Konstan työtä.
   Tunnukset jäävät historiaan, mutta niillä ei pääse mihinkään.
2. **Historian uudelleenkirjoitus.** Siistein, mutta jokaisen commitin tunniste
   muuttuu, Konstan täytyy kloonata uudelleen ja avoimet haarat (esim. PR 14)
   menevät sekaisin.
3. **Julkaisu sellaisenaan.** Kuka tahansa voisi liittyä pilottiin.

## Toteutus

1. Uusi haara `main`ista (ei sekoiteta tietoturva-PR:ään 14).
2. Siirretään `docs/pilot/` (tilanne, päivän 1 löydöt, testaajan ohje)
   repositorion ulkopuolelle kansioon `~/Desktop/EMA-HUB-pilotti-muistiinpanot/`
   ja poistetaan ne repositoriosta.
3. `CLAUDE_HANDOFF.md`: Supabase-projektin tunnus ja liittymiskoodi korvataan
   maininnalla, että tiedot ovat yksityisissä muistiinpanoissa. Viittaukset
   `docs/pilot/`-tiedostoihin korjataan muualtakin, ettei jää rikkinäisiä linkkejä.
4. Netlify-sivujen osoitteet (`*.netlify.app`) saavat jäädä: osallistujasovelluksen
   osoite annetaan osallistujille joka tapauksessa, ja dashboard vaatii
   kirjautumisen ja kaksivaiheisen tunnistuksen. *(Clauden päätös.)*
5. Uusi liittymiskoodi arvotaan muodossa `PILOT-` + 8 satunnaista merkkiä
   (täyttää uuden 8–40 merkin säännön). Koodi vaihdetaan pilotin tietokantaan
   Supabase CLI:llä, jos kirjautuminen on voimassa; muuten käyttäjä vaihtaa sen
   Supabasen taulueditorissa (`studies.clinic_code`). Uusi koodi kirjataan
   yksityiseen testaajan ohjeeseen, ei repositorioon.
6. Tarkistus: `git grep` ei löydä vanhaa koodia eikä tunnuksia nykyisistä tiedostoista.
7. PR, ja kun se on yhdistetty, repositorio muutetaan julkiseksi. Claude kysyy
   erikseen luvan juuri ennen näkyvyyden muuttamista.

## Jää toteuttajalle

- Testaajat, joilla on vanha koodi mutta jotka eivät ole vielä liittyneet,
  tarvitsevat uuden koodin. Käyttäjä välittää sen heille.
