# Architektūros dokumentas

**Projektas** – treniruoklių rezervavimo sistema. Sporto klubų nariai gali rezervuoti treniruoklius, peržiūrėti ir atšaukti savo rezervacijas.

## Projektavimas galutinėje sistemoje

**Naudotojo veiksmas.** A klubo administratorius padidina vienos rezervacijos ribą nuo 30 iki 45 min. Narys `club-a-member` siunčia `POST /reservations` su `member-1`, `equipment-1`, laisvu laiku rytoj ir 40 min. trukme. Jei narys dar turi 60 min., rezervacija patvirtinama (201). Tą dieną lieka 20 min.

### Sistemos schema

```mermaid
flowchart TD
  P[Postman] -->|Basic ir rezervacijos JSON| A[Fastify]
  A -->|vardas ir slaptažodis| U[authenticate]
  U -->|paskyros paieška| D[(SQLite)]
  U -->|klubas, narys, rolė| A
  A -->|patikrintas narys, klubas, laikas, treniruoklis| R[createReservation]
  R -->|taisyklės, limitas, užimtumas| Q[Duomenų prieigos funkcijos]
  Q <--> D
  Q -->|45 min. maksimumas ir 60 min. limitas| R
  R -->|po patikrų įrašyti rezervaciją| Q
  R -->|rezervacija arba klaida| A
  A -->|201 arba klaidos kodas| P
```

| Komponentas schemoje | Atsakomybė šiame scenarijuje | Vieta galutiniame kode |
|---|---|---|
| Postman | Siunčia prisijungimo duomenis ir rezervacijos užklausą. | `PSP-demo.postman_collection.json` |
| Fastify | Patikrina, ar narys rezervuoja sau, ir grąžina HTTP atsakymą. | `src/app.ts`, `src/routes/reservations.ts` |
| `authenticate` | Patikrina slaptažodį ir grąžina klubo ID, nario ID bei rolę. | `src/auth.ts` |
| `createReservation` | Tikrina trukmę, dienos limitą ir laiko konfliktus. | `src/services/reservation-service.ts` |
| Duomenų prieigos funkcijos | Iš SQLite gauna taisykles ir nario limitą, tikrina užimtumą ir įrašo rezervaciją. | `src/repositories/` – `findReservationRules`, `findMember`, `findReservationConflict`, `insertReservation` |
| SQLite | Saugo paskyras, taisykles ir rezervacijas. | `src/db/schema.sql` |

**Pasirinkimas ir jo pagrindimas.** Vienos rezervacijos trukmė priklauso nuo klubo, dienos limitas priklauso nuo narystės. Funkcija `validateDuration` gauna ribas kaip argumentus. Todėl keičiant klubo maksimumą nereikia pridėti sąlygų pagal klubo pavadinimą.

**Nedidelis pakeitimas ir testas.** Jei A klubas norėtų leisti iki 40 min., per `PATCH /rules` faile `src/app.ts` nustatyčiau `maxDurationMinutes` į 40. Teste `tests/isolation.test.ts` patikrinčiau, kad laisvu laiku 40 min. rezervacija priimama, o 41 min. atmetama.

## Pagrindinis kokybės atributas

### Palaikomumas

**Atributas ir įgyvendintas sprendimas.** Klubui pridėjus naują narystę, jos dienos limitą galima įrašyti į `membership_plans`. Funkcija `findMember` paima limitą iš nario plano, todėl `createReservation` nereikia atskirų sąlygų kiekvienai narystei.

**Pakartojamas bandymas.** Po `npm ci` bandymą galima paleisti su `npm test -- -t Trainer` (Node.js 24.14.1). Testas faile `tests/reservation-creation.test.ts` laikinoje SQLite bazėje antram A klubo nariui priskiria naują „Trainer“ planą. Pirmam lieka „Standard“. Abu nuo 2026-11-26 14 val. Vilniaus laiku rezervuoja skirtingus treniruoklius iš eilės po 30 min.

| Sėkmės kriterijus | Faktinis rezultatas | Išvada ir įrodymas |
|---|---|---|
| „Standard“ limitas lieka 60 min. | Patvirtintos 2 rezervacijos po 30 min. Papildomos 5 min. atmestos. | Ankstesnis limitas išliko. Testas patvirtino, kad bazėje liko 2 įrašai. |
| „Trainer“ leidžia rezervuoti iki 360 min. per dieną. | Patvirtinta 12 rezervacijų po 30 min. Papildomos 5 min. atmestos. | Naujas limitas veikia. Testas patvirtino, kad bazėje liko 12 įrašų. |

Abiem atvejais viršijus limitą gauta `DAILY_LIMIT_EXCEEDED`. Paleidus `npm test` praėjo visi 20 testų.

## SaaS veikimas ir paleidimas

**Prisijungimas ir klientų izoliacija.** `src/auth.ts` pagal paskyrą nustato klubą ir narį. Skaitant rezervaciją (`src/routes/reservations.ts`) ir ją atšaukiant (`src/repositories/reservation-repository.ts`) turi sutapti klubo, nario ir rezervacijos ID. Teste `tests/isolation.test.ts` A narys abiem atvejais su B rezervacijos ID gavo 404. B nario rezervacija liko `CONFIRMED`.

**Rolės.** Faile `src/app.ts` maršrutas `PATCH /rules` tikrina `request.user.role`. Narys gavo 403, administratorius – 200.

**Kliento konfigūracija.** A klube padidinus maksimalią trukmę nuo 30 iki 45 min., 40 min. rezervacija buvo priimta (201). B klube liko 30 min. riba, todėl tokia pati užklausa atmesta (422).

**API užklausa.** Su `GET /reservations/{id}` siunčiamas rezervacijos ID ir HTTP Basic prisijungimo duomenys. Bet kuris procesas, turintis prieigą prie tos pačios bazės, gali patikrinti paskyrą ir rasti rezervaciją.

**Vietinis paleidimas.** README skyriuje „Paleidimas“ aprašyta komanda `docker compose up --build`. Faile `compose.yaml` nustatomi `HOST`, `PORT` ir `DB_PATH`. Juos iš `process.env` skaito `src/server.ts` ir `src/db/database.ts`.

## Architektūros dokumentas ir AI

### Kas pasikeitė nuo I etapo ir kodėl

**Pradinis projektas** – `1-etapo-pateikimo-sablonas.md`, 2 ir 3 skyriai.

| I etapo planas | Galutinis sprendimas | Pakeitimo priežastis ir pasekmė |
|---|---|---|
| Pasiūlyti laukimo eilę | Užimtam laikui grąžinamas 409. | Kad nereikėtų valdyti eilės ir pasiūlymų galiojimo, narys kitą laiką renkasi pats. |
| Aktyvuoti rezervaciją atvykus | Rezervacija iškart patvirtinama. | Atvykimo netikriname, todėl sistema nefiksuoja, ar narys pasinaudojo treniruokliu. |
| Leisti administratoriui valdyti katalogą ir limitus | Administratorius keičia maksimalią trukmę. | Demonstracijai pakanka iš anksto paruošto katalogo. Treniruoklius įrašo `src/db/seed.ts`. |
| Narystės tipą pateikti užklausoje | Planas nustatomas pagal narį bazėje. | Narys negali pats pasirinkti didesnio limito. |

### AI panaudojimas

| Įrankis ir užduotis | Kas sugeneruota ir panaudota | Ką atmečiau ar perrašiau ir kodėl | Kaip patikrinau |
|---|---|---|---|
| ChatGPT ir Codex – programavimas ir testai | Prisijungimo ir prieigos patikros, Docker konfigūracija, automatiniai testai. | Atsisakiau žetonų, nes vietinei demonstracijai užteko HTTP Basic. | Praėjo visi 20 testų ir TypeScript patikra. Per API patikrintos abiejų klubų teisės. |
| Codex – dokumentacija | README ir architektūros dokumento juodraščiai. | Sutrumpinau aprašymą ir pašalinau pavyzdžius, kurių sistemoje nėra. | Palyginau dokumentą su užduoties šablonu ir bandymų rezultatais. |

**AI kaip sistemos funkcija.** Sistema AI nenaudoja.
