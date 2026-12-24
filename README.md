# Ordinacija – računi, nalazi i statistika

Mala web aplikacija bez servera, za GitHub Pages. Svi podaci su **šifrirani lozinkom i spremljeni samo u pregledniku**
(IndexedDB, AES-GCM, ključ iz lozinke preko PBKDF2). U repozitoriju i na GitHubu nema nikakvih podataka.

## Što radi
- **Računi**: naručitelji (npr. GenePlanet) i usluge s cijenama se dodaju u Postavkama; više usluga i pacijentica s barkodom na jednom računu;
  broj računa se sam povećava i kreće od 1 svake godine; ispis / PDF; oznaka plaćeno; izvoz u Excel (CSV).
- **Evidencija**: brzi upis usluga koje se ne fakturiraju (3D ultrazvuk, pregledi…).
- **Sistematski nalazi**: obrazac, pregled uživo, ispis / PDF, pretraga.
- **Pregled**: prihod po mjesecima i godinama, po uslugama i naručiteljima, nenaplaćeni računi.
- **Početno stanje**: ono što je napravljeno prije aplikacije (po godini ili mjesecu).
- **Sigurnosna kopija**: šifrirana `.json` datoteka; ista kopija otvara se i na drugom računalu.

## Pokretanje lokalno
```
python3 -m http.server 8000
```
pa otvori http://localhost:8000 (direktno otvaranje `index.html` ne radi zbog ES modula).

## Objava na GitHub Pages
Settings → Pages → Deploy from branch → `main` / root.

## Tajna lozinka (prvo postavljanje)
Podaci ordinacije (adresa, OIB, IBAN, potpis) nisu u kodu u čitljivom obliku. Nalaze se u `scripts/seed-data.json` i `scripts/signature.png`, koji se ne commitaju.
Naredba `node scripts/make-seed.mjs` ih šifrira tajnom lozinkom u `js/seed.js`, a ta datoteka ide na GitHub.
Bez te lozinke aplikacija se ne može postaviti, a podaci ordinacije ne mogu pročitati. Nakon prijave računalo pamti prijavu 30 dana.

## Važno
- Lozinka se ne može vratiti. Bez lozinke podaci se ne mogu otvoriti.
- Podaci su vezani uz preglednik na tom računalu. Brisanje podataka preglednika briše i njih, pa redovito spremaj kopiju.
  Najbolje je koristiti Chrome ili Edge. Safari zna obrisati podatke stranice koja se ne otvara više od 7 dana.
- Netko tko zna kodirati mogao bi kopirati kod i napraviti svoju praznu kopiju aplikacije. Mamine podatke i potpis ipak ne može vidjeti bez lozinke.
