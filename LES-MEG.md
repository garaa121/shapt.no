# SHAPT – versjon 5

Denne pakken inneholder kildekoden og den ferdig bygde serverkoden for utgaven som ble publisert på https://shapt.novelwoodpecker128.chatgpt.site.

## Åpne administrasjonen

Gå til https://shapt.novelwoodpecker128.chatgpt.site/admin og logg inn med eierens ChatGPT-konto. Ved første innlogging velger du et eget adminpassord på minst 15 tegn. Bruk samme nettleser og enhet som før for å kryptere eksisterende oppdrag.

Oppdrag lagres i nettleseren og følger ikke med i ZIP-filen. Adminpassord, databaser og hemmelige nøkler følger heller ikke med.

## Kjør på egen maskin

Bruk Node.js 24 med npm og Bash. På Windows kan du bruke WSL. Åpne en terminal i mappen som inneholder package.json.

- Kjør `npm test` for å bygge og kjøre sikkerhetstestene i en separat testdatabase.
- Kjør `npm run dev` for å se den offentlige delen lokalt på http://127.0.0.1:5173. Stopp med Ctrl+C.
- Kjør `npm run build` for å bygge serverkoden i `dist/server/index.js`.

Prosjektet har ingen eksterne npm-avhengigheter. Lokal forhåndsvisning har ingen tilkobling til eierkontoen eller produksjonsdatabasen.

## Filene

- `assets/index.html`, `assets/style.css`, `assets/app.js` og `assets/icon.svg` utgjør den offentlige nettsiden.
- `assets/admin.html` er en mal som serveren sender etter godkjent innlogging. `assets/admin.js` håndterer blant annet kryptering av lokale oppdrag.
- `worker/index.js` kontrollerer identitet, passord og antall forsøk.
- `drizzle/0000_admin.sql` oppretter tabellen for innlogging.
- `.openai/hosting.json` inneholder den eksisterende prosjekt-ID-en og navnet på databasekoblingen.
- `scripts/` inneholder bygging, forhåndsvisning og validering. `test/` inneholder sikkerhetstestene.
- `dist/` er den ferdig bygde utgaven. Endre kildefilene og bygg på nytt hvis du vil gjøre endringer.

## Publisering og sikkerhet

Adminbeskyttelsen krever en server. Ikke publiser assets-mappen som et statisk nettsted. Den publiserte utgaven bruker ChatGPT Sites, en Cloudflare Worker og en D1-database med navnet DB. Sites setter verifiserte identitetsopplysninger på serveren. Ved flytting til en annen tjeneste må du først sette opp tilsvarende sikker innlogging. Du kan ikke stole på identitetsfelter sendt direkte fra besøkende.

På det eksisterende nettstedet ligger SHAPT_OWNER_EMAIL og SHAPT_SECRET som hemmeligheter i servermiljøet. Behold de eksisterende verdiene. Hvis SHAPT_SECRET erstattes, slutter passordkontrollen å virke og krypterte oppdrag kan bli utilgjengelige. En ny, separat installasjon trenger egen prosjekt-ID, egen database, eierens e-postadresse og en egen tilfeldig hemmelighet på minst 32 byte. Legg aldri hemmelighetene i kildekoden.
