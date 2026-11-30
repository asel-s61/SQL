# Fitnessstudio – PostgreSQL

SQL-Umsetzung für ein Fitnessstudio an einem Standort. Getestet mit **PostgreSQL 17.7, Windows x64**. Keine neuere H1-Fassung lag vor; Grundlage war der bereitgestellte fachliche Auftrag.

## Dateien und Ausführung

In einer **leeren, eigens dafür angelegten Datenbank** mit PostgreSQL ausführen:

```sh
psql -X -v ON_ERROR_STOP=1 -d fitnessstudio -f 01_schema.sql
psql -X -v ON_ERROR_STOP=1 -d fitnessstudio -f 02_testdaten.sql
psql -X -v ON_ERROR_STOP=1 -d fitnessstudio -f 03_abfragen.sql
```

Das Schema `fitness` wird neu angelegt. Wiederholtes Installieren im selben Schema schlägt absichtlich fehl. `02_testdaten.sql` enthält genau fünf Zeilen in jeder der 13 Fachtabellen (65 insgesamt). Alle Namen und Adressen sind synthetisch.

**Schreibzugriffe müssen in `SERIALIZABLE` erfolgen.** Die Datenbank lehnt andere Isolationsstufen ab. Geschäftsregeln werden spätestens am Transaktionsende geprüft. Anwendungen müssen bei SQLSTATE `40001` die gesamte Transaktion mit einem frischen Snapshot wiederholen; bei `23514` ist die fachliche Eingabe zu korrigieren.

```sql
BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL search_path = fitness, pg_catalog;
INSERT INTO buchung(mitglied_id, kurstermin_id, erstbuchung, status)
VALUES (1, 4, clock_timestamp() AT TIME ZONE 'Europe/Berlin', 'bestaetigt');
COMMIT;
```

Die technischen Statuswerte lauten `bestaetigt`, `storniert`, `offen`, `bezahlt`.

## Tests

Node.js >=20 erforderlich. Unter Windows x64 startet und beendet das Testskript automatisch PostgreSQL aus dem optionalen Binärpaket. Es bindet ausschließlich an `127.0.0.1`, wählt einen freien Port und verwendet ein eigenes Verzeichnis unter `.postgres/`. Es verändert keine bestehende PostgreSQL-Installation.

```sh
npm ci
npm test
```

In PowerShell bei gesperrten Skriptdateien stattdessen `npm.cmd ci` und `npm.cmd test` verwenden.

Auf Linux/macOS oder mit einem eigenen Server: `npm ci --omit=optional`, eine frische Testdatenbank anlegen und `DATABASE_URL` setzen. Der Testbenutzer benötigt Rechte zum Erstellen von Schemas, Tabellen und Funktionen. Beispiel mit lokaler Authentifizierung:

```sh
createdb fitnessstudio_test
DATABASE_URL=postgresql://localhost/fitnessstudio_test npm test
```

Die Tests brechen ab, falls bereits ein Schema namens `fitness%` existiert. Negative Tests werden zurückgerollt. Vier separate Testschemas enthalten die Ergebnisse der Paralleltests; der Ausgangsbestand bleibt bei genau fünf Zeilen je Tabelle. Für einen erneuten Lauf mit eigenem Server eine neue Testdatenbank verwenden.

**Ergebnis des ausgeführten lokalen Laufs: 84/84 Tests bestanden, 0 fehlgeschlagen.** Geprüft wurden alle zehn Abfragen, Grenzen und Nullfälle, Fremdschlüssel, Eindeutigkeit, Buchungsstatus, Vertragsgültigkeit, Kapazität, Qualifikationen, Check-ins sowie Änderungen an abhängigen Tabellen. In vier Konflikttests durfte jeweils genau eine Transaktion committen; die andere erhielt `40001`. Details und tatsächliche Abfrageergebnisse: [Testprotokoll](docs/test-results.json).

Der GitHub-Workflow wiederholt dieselben Tests auf PostgreSQL 17.7/Linux. Ein lokaler Erfolg ist keine Aussage über einen noch nicht ausgeführten CI-Lauf.

## Dokumentation und Abgabe

[Technische Kapitel 2.1–2.6](docs/technik.md) enthalten Transformation, Normalformen, Annahmen und Testabdeckung. Mit

```sh
npm run submission
```

entstehen unter **`abgabe-lokal/`** die vollständigen Kapitel **2.1–2.7**, alle drei SQL-Dateien im Text und leere Felder für die persönliche Prüfung/Zusicherung: `Abgabefassung.md` und `Abgabefassung.html`. Die HTML-Datei kann im Browser als PDF gedruckt werden; SQL bleibt Text und damit auswählbar. Nach einem eigenen PDF-Export sind Vollständigkeit und Kopierbarkeit persönlich zu prüfen. Es wurde keine PDF erzeugt oder auf Kopierbarkeit getestet.

Die vollständige Abgabefassung wird nicht in das öffentliche Repository aufgenommen. Veröffentlicht werden nur SQL, synthetische Daten, technische Dokumentation und Testwerkzeuge. Vor der Abgabe bleiben die persönliche Prüfung, Datum/Unterschrift und gegebenenfalls der Abgleich mit einem neueren H1-Entwurf offen.

## Verwendete KI-Werkzeuge

OpenAI Codex (KI-Assistent in dieser Sitzung): Modellprüfung, SQL-Entwurf, Trigger, synthetische Daten, Abfragen, Tests und Dokumentation. Die genaue Modellkennung wird hier nicht behauptet. GitHub-Connector, Git, PowerShell, Node.js und PostgreSQL dienten als Ausführungs- und Prüfwerkzeuge. Eine persönliche Eigenständigkeitszusicherung wurde nicht durch die KI abgegeben.
