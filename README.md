# Treniruoklių rezervavimo sistema

REST API sporto klubų treniruokliams rezervuoti. Sistema pateikia klubo treniruoklių sąrašą, priima rezervacijas, rodo nario rezervacijų istoriją ir leidžia atšaukti dar neprasidėjusias rezervacijas.

[Architektūra ir palaikomumo bandymo rezultatai](ARCHITEKTURA.md)

## Paleidimas

Paleiskite Docker Desktop su Compose. Projekto kataloge vykdykite

```bash
docker compose up --build
```

API adresas yra `http://127.0.0.1:3000`. Naršyklėje atidarius [/health](http://127.0.0.1:3000/health) turi būti matoma `{"status":"ok"}`. Jei prievadas užimtas, paleiskite su `API_PORT=3001 docker compose up --build` ir pakeiskite Postman `baseUrl`.

[Compose](compose.yaml) perduoda serveriui `HOST`, `PORT` ir `DB_PATH`. Paleidžiant sukuriamos lentelės ir trūkstami pavyzdiniai įrašai. SQLite failas lieka tome `data` ir po `docker compose down`.

### Paleidimas be Docker ir testai

Naudotos Node.js 24.14.1 ir npm 11.11.0 versijos. Vietinė bazė `data/app.sqlite` yra atskira nuo konteinerio.

```bash
npm ci
npm run db:setup
npm run dev
```

## Pavyzdiniai duomenys ir rezervavimo taisyklės

Duomenų bazėje paruošti du sporto klubai – `club-a` ir `club-b`. Kiekviename yra po du narius (`member-1`, `member-2`) ir du treniruoklius (`equipment-1`, `equipment-2`). Tie patys nario ar treniruoklio ID skirtinguose klubuose žymi atskirus įrašus.

- Abiejų pavyzdinių klubų rezervacijos trunka nuo 5 iki 30 minučių. Trukmė nurodoma sveikomis minutėmis.
- Narys per kalendorinę dieną gali rezervuoti iki 60 minučių. Jei rezervacija kerta vidurnaktį, jos minutės paskirstomos abiem dienoms pagal `Europe/Vilnius` laiko juostą.
- Nario ir treniruoklio rezervacijos negali persidengti. Kita rezervacija gali prasidėti tiksliai tuo metu, kai baigiasi ankstesnė.
- Atšaukti galima patvirtintą, dar neprasidėjusią rezervaciją. Atšaukus atlaisvinamas treniruoklio laikas ir nario dienos minutės.

## API naudojimas

Postman pasirinkite **Authorization → Basic Auth**. Visų vietinių demonstracinių paskyrų slaptažodis `demo123`. HTTP Basic nešifruoja slaptažodžio, todėl už vietinės aplinkos ribų reikėtų HTTPS ir individualių slaptažodžių.

| Klubas | Narys (member-1) | Administratorius (member-2) |
|---|---|---|
| A | club-a-member | club-a-admin |
| B | club-b-member | club-b-admin |

Tik `GET /health` yra viešas. `GET /me` parodo prisijungusio naudotojo klubą, nario ID ir rolę. Be tinkamų prisijungimo duomenų serveris grąžina `401`, kai nepakanka teisių – `403`. Administratorius gali skaityti savo klubo narių rezervacijų istoriją. Kurti, skaityti pagal rezervacijos ID ir atšaukti galima tik savo rezervacijas.

| Metodas ir kelias                           | Rezultatas                                                           |
| ------------------------------------------- | -------------------------------------------------------------------- |
| `GET /health`                               | `200` ir serverio būsena                                             |
| `GET /equipment`                            | `200` ir pasirinkto klubo treniruoklių sąrašas                       |
| `POST /reservations`                        | `201` ir sukurta rezervacija                                         |
| `GET /members/{memberId}/reservations`      | `200` ir nario rezervacijų sąrašas, įskaitant atšauktas rezervacijas |
| `POST /reservations/{reservationId}/cancel` | `200` ir rezervacijos ID bei būsena `CANCELLED`                      |

| `GET /reservations/{reservationId}` | Savo rezervacijos duomenys |
| `PATCH /rules` | Administratorius keičia savo klubo maksimalią trukmę |

### Rezervacijos sukūrimas

`POST /reservations` su nario paskyra ir `Content-Type: application/json`

```json
{
  "memberId": "member-1",
  "equipmentId": "equipment-1",
  "startsAt": "2027-01-15T14:00:00+02:00",
  "durationMinutes": 20
}
```

Užklausoje parenkamas laisvas laikas ateityje. Laukas `startsAt` pateikiamas ISO 8601 formatu su laiko poslinkiu arba `Z`. Sėkmingame atsakyme grąžinamas rezervacijos `id`, būsena `CONFIRMED` ir pradžios bei pabaigos laikai milisekundėmis nuo Unix epochos.

### Dažniausi klaidų atsakymai

| Kodas | Kada grąžinamas                                                                                     |
| ----- | --------------------------------------------------------------------------------------------------- |
| `400` | Trūksta privalomos lauko arba užklausos duomenų formatas netinkamas.                   |
| `404` | Narys ar treniruoklis nerastas pasirinkto klubo kontekste arba nėra tinkamos atšaukti rezervacijos. |
| `409` | Narys arba treniruoklis tuo metu jau turi rezervaciją, arba viršijamas nario dienos limitas.        |
| `422` | Pradžios laikas jau praėjęs arba trukmė neatitinka klubo taisyklių.                                 |

## Demonstravimo scenarijus

1. Importuokite [Postman kolekciją](PSP-demo.postman_collection.json) ir vykdykite iš eilės. Kūrimo užklausa parenka laiką po paros ir išsaugo gautą ID. B naudotojas už A rezervacijos skaitymą ir atšaukimą gauna `404`. A ją atšaukia ir gauna `200`.
2. Siųskite `PATCH /rules` su JSON `{"maxDurationMinutes":45}` iš pradžių kaip `club-a-member` (403), tada kaip `club-a-admin` (200).
3. Kūrimo užklausoje pakeiskite trukmę į 40 min. Pasirinkite laisvą laiką ir dieną su visu limitu. Su A nario paskyra gausite `201`, su B nario paskyra – `422 INVALID_DURATION`. Pakartojus bandymą prieš tai atšaukite sukurtą rezervaciją. A administratoriumi grąžinkite 30 min. ribą.

## Testai

Po `npm ci` serverio paleisti nereikia. Testai naudoja atskiras SQLite bazes atmintyje.

```bash
npm test
npm run typecheck
npm test -- -t Trainer
```

Paskutinė komanda pakartoja [palaikomumo bandymą](ARCHITEKTURA.md#palaikomumas).
