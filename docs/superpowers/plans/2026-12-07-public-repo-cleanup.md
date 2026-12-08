# Repositorion julkaisu: pilottitietojen siivous – toteutussuunnitelma

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Poistaa käynnissä olevan pilotin tunnisteet repositorion nykyisistä tiedostoista, vaihtaa pilotin liittymiskoodi ja muuttaa repositorio julkiseksi.

**Architecture:** Muistiinpanot siirretään repositorion ulkopuolelle, viittaukset korjataan, `docs/pilot/` lisätään `.gitignore`en, ja uusi liittymiskoodi asetetaan pilotin tietokantaan. Historiaa ei kirjoiteta uudelleen.

**Tech Stack:** git, Supabase CLI (`npx supabase`), GitHub CLI (`gh`).

**Spec:** `docs/superpowers/specs/2026-12-07-public-repo-cleanup-design.md`

## Global Constraints

- Muistiinpanojen uusi paikka: `~/Desktop/EMA-HUB-pilotti-muistiinpanot/`.
- Uuden liittymiskoodin muoto: `PILOT-` + 8 merkkiä aakkostosta `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, arvottu vahvalla satunnaislähteellä.
- Uutta koodia, Supabase-projektin tunnusta, Netlify-sivujen ID:itä ja Netlify-tiimin nimeä ei kirjoiteta repositorioon eikä commit-viesteihin.
- Netlify-sivujen osoitteet (`*.netlify.app`) saavat jäädä.
- Työ tehdään haarassa `public-release-cleanup`, joka tehdään `main`ista.
- Repositorion näkyvyys muutetaan vasta, kun käyttäjä antaa siihen erillisen luvan.

## Review Focus

- Tunniste jää johonkin tiedostoon, jota ei osattu katsoa → tehtävän 1 `git grep` -tarkistus kattaa koko repositorion.
- Muistiinpanot katoavat siirrossa → tehtävä 1 vertaa kopion tiedostot ennen poistoa.
- `docs/pilot/` commitoidaan myöhemmin uudelleen (vanha pilottisuunnitelma käskee kirjoittaa sinne) → `.gitignore`-rivi ja `git check-ignore` -tarkistus.
- Liittymiskoodin vaihto osuu väärään tutkimukseen → tehtävän 2 päivitys rajataan vanhaan koodiin ja tarkistetaan rivimäärä (täsmälleen 1).
- Uusi koodi ei täytä 8–40 merkin sääntöä → tehtävän 2 tarkistus regexillä `^[A-Z0-9-]{8,40}$`.

---

### Task 1: Pilottitiedot pois repositoriosta

**Files:**
- Move out: `docs/pilot/status.md`, `docs/pilot/day1-findings.md`, `docs/pilot/testaajan-ohje.md` → `~/Desktop/EMA-HUB-pilotti-muistiinpanot/`
- Modify: `CLAUDE_HANDOFF.md` (rivit 8, 14, 15, 19, 31, 52, 72: tunnus ja koodi pois, viittaukset `docs/pilot/`iin → "yksityiset pilottimuistiinpanot (repositorion ulkopuolella)")
- Modify: `.gitignore` (lisää `docs/pilot/`)

- [ ] **Step 1:** Kopioi kolme tiedostoa kohdekansioon ja varmista `cmp`:llä, että kopiot ovat identtiset.
- [ ] **Step 2:** `git rm -r docs/pilot`, lisää `docs/pilot/` `.gitignore`en, muokkaa `CLAUDE_HANDOFF.md`.
- [ ] **Step 3: Tarkistus.** Run: tarkistusskripti työtilassa (`.superpowers/sdd/…/check.sh`, git-ignoroitu), joka etsii `git grep`illä vanhan koodin, Supabase-tunnuksen, Netlify-ID:t ja tiimin nimen → Expected: ei osumia. Run: `git check-ignore docs/pilot/x.md` → Expected: polku tulostuu.
- [ ] **Step 4: Commit** `chore: move private pilot notes out of the repository`.

### Task 2: Uusi liittymiskoodi pilottiin

**Files:** ei repositoriotiedostoja. Muokataan `~/Desktop/EMA-HUB-pilotti-muistiinpanot/testaajan-ohje.md` ja `status.md` (vanha koodi → uusi).

- [ ] **Step 1:** Arvo koodi (Node `crypto.randomInt`), tarkista regex `^PILOT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$`.
- [ ] **Step 2:** Tarkista Supabase CLI:n kirjautuminen (`npx supabase projects list`). Jos ei kirjautunut: anna koodi käyttäjälle ja ohje vaihtaa `studies.clinic_code` taulueditorissa, ja jatka tehtävään 3.
- [ ] **Step 3:** `update public.studies set clinic_code = '<uusi>' where clinic_code = '<vanha koodi>' returning id;` etänä → Expected: täsmälleen 1 rivi.
- [ ] **Step 4:** `select count(*) from public.studies where clinic_code = '<vanha koodi>'` → Expected: 0. Päivitä uusi koodi yksityisiin muistiinpanoihin.

### Task 3: PR ja julkaisu

- [ ] **Step 1:** Push haara, `gh pr create --base main` (kuvauksessa ei tunnisteita).
- [ ] **Step 2:** Kun PR on yhdistetty: kysy käyttäjältä lupa, sitten `gh repo edit Beem-1/EMA-HUB---Claude --visibility public --accept-visibility-change-consequences`.
- [ ] **Step 3:** Aja CodeQL uudelleen PR 14:ssä (`gh run rerun`) ja tarkista, että se menee läpi.
