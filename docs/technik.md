# Technische Dokumentation: Fitnessstudio

## 2.1 Prüfung des Entwurfs

Grundlage ist der bereitgestellte Auftrag mit dem H1-Modell für einen Standort. Eine neuere Fassung der Kapitel 1.3–1.6 war im Repository nicht vorhanden. Die Entitäten ergeben zwölf Tabellen; die n:m-Beziehung zwischen Trainingsperson und Qualifikation ergibt eine dreizehnte Tabelle. Mitglied–Vertrag–Beitrag, Kurskategorie–Kurs–Kurstermin und die weiteren 1:n-Beziehungen werden über verpflichtende Fremdschlüssel abgebildet. Die Qualifikationsvorgabe des Kurses ist optional. Check-in ist eine optionale 1:1-Erweiterung der Buchung.

Die Abfragen A01–A04 benötigen Verträge, Tarife und gespeicherte Forderungen. A05–A08 benötigen Termine, Buchungen und Check-ins; A09 nutzt die Qualifikationszuordnung, A10 Räume und Termine. Es fehlt keine für diese Anfragen erforderliche Entität. Eine Zahlungshistorie, Warteliste und mehrere Standorte gehören nicht zum Modell.

Präzisierungen und Annahmen:

1. Alle IDs sind positive `integer`, einschließlich einer eigenen ID in der Zuordnungstabelle. Identity-Sequenzen erleichtern neue Datensätze; explizite positive Import-IDs bleiben möglich. Primärschlüssel müssen nicht lückenlos sein.
2. Vertragsgrenzen sind inklusiv. Zeiträume der Auswertung und Check-in-Fenster sind halboffen: `[von, bis)` beziehungsweise `[Terminbeginn, Terminende)`. Ein Check-in genau bei Beginn ist gültig, genau bei Ende ungültig. Diese Check-in-Grenze konkretisiert „beim Termin“.
3. Zeitstempel werden ohne Zeitzonenoffset als lokale Studiozeit gespeichert; der Standort verwendet `Europe/Berlin`. Bei Zeitumstellungen kann ein lokaler Zeitstempel mehrdeutig sein. Eine eindeutige Abbildung beider Vorkommen einer zurückgestellten Stunde würde eine Erweiterung auf `timestamptz` erfordern.
4. Die erste Buchungszeit wird gespeichert und muss vor dem Termin liegen. Historische Importe mit wahrheitsgemäß angegebenen Buchungs- und Anwesenheitszeiten sind zulässig; die Datenbank kann die Wahrheit eines nachträglich gelieferten Ereigniszeitpunkts nicht nachweisen. Der normale Anwendungspfad setzt die Erstbuchungszeit mit `clock_timestamp() AT TIME ZONE 'Europe/Berlin'`. Das Jahr 2099 dient ausschließlich als reproduzierbares Beispiel für künftige Termine.
5. Statuswechsel verwenden die tatsächliche Datenbankuhr in Berliner Studiozeit, keine frei eingebbare Auswertungszeit. Nur ein tatsächlicher Wechsel zwischen `bestaetigt` und `storniert` wird zeitlich geprüft. Ein unverändertes Statusfeld ist keine erneute Bestätigung.
6. Buchungs-ID, Mitglied, Termin und Erstbuchungszeit bleiben unverändert. Buchungen werden storniert und nicht gelöscht; `TRUNCATE` aller Fachtabellen ist gesperrt. Damit lässt sich das eindeutige Paar auch nach einer Stornierung nicht durch Löschen und Neueinfügen umgehen. Dies ist eine zusätzliche Aufbewahrungsregel; reale Lösch-/Datenschutzprozesse wären separat zu entwerfen.
7. Geschäftsregeln gelten auch nach Änderungen an abhängigen Tabellen und für vorhandene historische Datensätze. Eine nachträgliche Vertrags- oder Qualifikationsänderung darf deren Gültigkeit nicht zerstören. Gleichzeitige zusammengehörige Korrekturen können innerhalb einer Transaktion erfolgen; der Endzustand muss gültig sein. Historisch versionierte Qualifikationen sind nicht Bestandteil des Modells.
8. Für Buchungen genügt mindestens ein passender Vertrag; überlappende Verträge sind zulässig. Keine zusätzliche Beitrags-/Zahlungsvoraussetzung wird erfunden. Ein kostenloser Tarif ist erlaubt; einzelne Forderungen müssen trotzdem positiv sein.
9. Raum- und Personal-Doppelbelegungen sind fachlich nicht verboten und werden daher nicht zusätzlich eingeschränkt. A09 ignoriert ausdrücklich den Terminplan.
10. Zeichenlängen werden über `varchar(n)` begrenzt; verpflichtende Texte dürfen auch nicht nur aus Leerzeichen bestehen. E-Mail ist optional, ohne erfundene Eindeutigkeits- oder Formatvorgabe. Eindeutige Bezeichnungen sind entsprechend PostgreSQLs verwendeter Zeichenvergleichsregeln case-sensitive.
11. Statuswerte verwenden ASCII: `bestaetigt`, `storniert`, `offen`, `bezahlt`. Geldwerte sind `decimal(8,2)` in Euro. PostgreSQL rundet zusätzliche Nachkommastellen beim Zuweisen auf zwei Stellen. `NaN`, unendliche Geldwerte und unendliche Kalender-/Zeitwerte sind nicht zulässig.
12. A05 wertet „künftig“ relativ zum sichtbaren Auswertungszeitpunkt aus, zusätzlich zum gewählten Zeitraum. A07 ordnet Termine über ihren Beginn dem Zeitraum zu und verlangt ein Ende spätestens zum Auswertungszeitpunkt. A08 gibt alle Kurse einschließlich Null Stornierungen aus. A10 verlangt echte zeitliche Überschneidung, keine bloße Berührung.

Alle Tabellen und Regeln sind im DDL abgebildet. Offene Punkte betreffen die persönliche fachliche Prüfung, eine eventuell neuere H1-Fassung und mögliche spätere Erweiterungen wie Terminüberschneidungen oder historisierte Qualifikationen.

## 2.2 Transformation in das relationale Schema

Notation: PK = Primärschlüssel, FK = Fremdschlüssel, UQ = zusätzlicher eindeutiger Schlüsselkandidat; `?` = optional. Alle nicht mit `?` gekennzeichneten Attribute sind verpflichtend. Jeder FK verweist auf `id` der genannten Tabelle. Löschungen werden durch vorhandene Referenzen eingeschränkt; es gibt keine kaskadierenden Löschungen.

| Tabelle | Attribute und Schlüssel |
|---|---|
| mitglied | id PK; vorname; nachname; email? |
| tarif | id PK; bezeichnung UQ; monatsbetrag |
| vertrag | id PK; mitglied_id FK→mitglied; tarif_id FK→tarif; beginn; ende? |
| mitgliedsbeitrag | id PK; vertrag_id FK→vertrag; betrag; faelligkeit; zahlungsstatus |
| kurskategorie | id PK; bezeichnung UQ |
| qualifikation | id PK; bezeichnung UQ |
| trainingsperson | id PK; vorname; nachname |
| trainingsperson_qualifikation | id PK; trainingsperson_id FK→trainingsperson; qualifikation_id FK→qualifikation; UQ(trainingsperson_id,qualifikation_id) |
| kurs | id PK; bezeichnung; beschreibung?; kategorie_id FK→kurskategorie; qualifikation_id? FK→qualifikation |
| raum | id PK; bezeichnung UQ; kapazitaet |
| kurstermin | id PK; kurs_id FK→kurs; raum_id FK→raum; trainingsperson_id FK→trainingsperson; beginn; ende; platzlimit |
| buchung | id PK; mitglied_id FK→mitglied; kurstermin_id FK→kurstermin; erstbuchung; status; UQ(mitglied_id,kurstermin_id) |
| check_in | id PK; buchung_id FK→buchung UQ; zeitpunkt |

Für jede 1:n-Beziehung liegt der Fremdschlüssel auf der n-Seite. Die n:m-Zuordnung enthält zwei verpflichtende Fremdschlüssel und verhindert doppelte Paare. Durch `check_in.buchung_id NOT NULL UNIQUE` besitzt jeder Check-in genau eine Buchung und jede Buchung höchstens einen Check-in. Dass nur bestätigte Buchungen Check-ins besitzen dürfen, wird zusätzlich tabellenübergreifend geprüft.

## 2.3 Normalformen und funktionale Abhängigkeiten

Alle Attribute sind atomare Einzelwerte; es gibt keine Wiederholungsgruppen oder Listenfelder. Damit gilt 1NF. Die Tabelle nennt sämtliche aus dem Fachmodell abgeleiteten Schlüsselkandidaten. Weitere Abhängigkeiten, etwa „Name bestimmt E-Mail“, werden ausdrücklich nicht angenommen.

| Tabelle | Schlüsselkandidaten | Relevante funktionale Abhängigkeiten |
|---|---|---|
| mitglied | id | id → vorname, nachname, email |
| tarif | id; bezeichnung | id → bezeichnung, monatsbetrag; bezeichnung → id, monatsbetrag |
| vertrag | id | id → mitglied_id, tarif_id, beginn, ende |
| mitgliedsbeitrag | id | id → vertrag_id, betrag, faelligkeit, zahlungsstatus |
| kurskategorie | id; bezeichnung | id ↔ bezeichnung |
| qualifikation | id; bezeichnung | id ↔ bezeichnung |
| trainingsperson | id | id → vorname, nachname |
| trainingsperson_qualifikation | id; (trainingsperson_id,qualifikation_id) | id → beide FK; beide FK zusammen → id |
| kurs | id | id → bezeichnung, beschreibung, kategorie_id, qualifikation_id |
| raum | id; bezeichnung | id → bezeichnung, kapazitaet; bezeichnung → id, kapazitaet |
| kurstermin | id | id → kurs_id, raum_id, trainingsperson_id, beginn, ende, platzlimit |
| buchung | id; (mitglied_id,kurstermin_id) | id → beide FK, erstbuchung, status; beide FK zusammen → id, erstbuchung, status |
| check_in | id; buchung_id | id → buchung_id, zeitpunkt; buchung_id → id, zeitpunkt |

Bei den zusammengesetzten Alternativschlüsseln hängt kein Nichtschlüsselattribut nur von einem Teil des Schlüssels ab: Beispielsweise bestimmt ein Mitglied allein keinen Buchungsstatus. Damit gilt 2NF. Unter den fachlichen Annahmen ist jede Determinante einer nichttrivialen funktionalen Abhängigkeit ein Schlüsselkandidat; es gibt keine transitiven Abhängigkeiten über Nichtschlüsselattribute innerhalb einer Tabelle. Somit erfüllen alle 13 Tabellen 3NF, unter den genannten Abhängigkeiten sogar BCNF. Optionale Werte ändern diese Zerlegung nicht; die zusätzlichen UQ-Schlüsselkandidaten sind sämtlich NOT NULL.

Tarifbezeichnungen werden nur in `tarif` gespeichert, Mitgliedsnamen nur in `mitglied`, Raumkapazitäten nur in `raum`. Freie Plätze, Buchungsquoten und Überfälligkeit werden berechnet und nicht redundant gespeichert.

Der gespeicherte Forderungsbetrag ist ein eigener, historisch festgelegter Wert pro Beitrag. Er kann wegen Rabatt, anteiliger Abrechnung oder späterer Tarifänderung vom aktuellen Monatsbetrag abweichen. Deshalb gilt gerade nicht `vertrag_id → betrag` oder `tarif_id → betrag` für einzelne Forderungen. Eine spätere Änderung von `tarif.monatsbetrag` ändert die bereits gespeicherte Forderung nicht. Dies wird im Integrationstest geprüft und verletzt 3NF nicht.

## 2.4 Datendefinition und Datenbanklogik

`01_schema.sql` erstellt das Schema ohne bestehende Daten zu löschen. PK, FK, NOT NULL, UQ, Datentypen und CHECK sichern lokale Wertebereiche und Kardinalitäten. Die vollständige ausführbare Datei ist die maßgebliche Definition.

Die Triggerfunktion `geschaeftsregeln` prüft Raumkapazität, Trainerqualifikation, bestätigte Plätze, Erstbuchungszeit, Vertragsgültigkeit und Check-in-Zulässigkeit. Aufgeschobene Constraint-Trigger hängen an allen 13 Tabellen. Daher werden Änderungen sowohl an einer Buchung als auch am Vertrag, am Termin, am Raum, an der Kursvorgabe und an einer Qualifikationszuordnung erfasst. Eine ungültige Transaktion schlägt spätestens bei COMMIT mit SQLSTATE `23514` fehl. Im Test erzwingt `SET CONSTRAINTS ALL IMMEDIATE` diese Prüfung bereits vor dem Rollback.

`buchung_verlauf` verhindert Identitäts-/Zeitpunktänderungen und das Löschen von Buchungen. Beim Statuswechsel prüft die Funktion die tatsächliche Uhrzeit. Bereits erfasste Check-ins verhindern im Endzustand eine Stornierung. Die normalen FK-Regeln verhindern verwaiste Datensätze.

Die Funktion `schreibschutz` verlangt für sämtliche DML-Zugriffe die Isolation `SERIALIZABLE`, auch für Änderungen an Stammdaten. PostgreSQLs Serializable Snapshot Isolation erkennt Konflikte zwischen parallel gelesenen Bedingungen und geschriebenen Zeilen. Eine bloße Zählung mit anschließendem INSERT unter READ COMMITTED würde Überbuchungen zulassen. Hier sind sämtliche beteiligten Schreiber zur gleichen Isolationsstufe verpflichtet; ein nicht serialisierbarer Verlauf wird mit `40001` zurückgerollt. Die Anwendung muss die gesamte Transaktion wiederholen. Danach kann die fachliche Prüfung beispielsweise einen inzwischen vollen Termin ablehnen.

Die globale Gesamtprüfung ist für eine kleine Lehrdatenbank bewusst einfach nachvollziehbar. Sie kann mehr Konflikte und wiederholte Scans verursachen als eine gezielt optimierte Lösung und ist keine Leistungszusage für ein großes Studio. Funktionsnamen lösen Fachtabellen in einem festen `search_path` auf; temporäre Objekte stehen darin zuletzt. Der produktive Anwendungsbenutzer darf weder Schema noch Trigger/Funktionen ändern und muss ein gewöhnlicher DML-Benutzer sein. Datenbankeigentümer und Superuser können technische Sicherungen administrativ aufheben.

Die vier Tests mit zwei Verbindungen prüfen Überbuchung sowie Raum-/Platzlimit-, Vertrags-/Buchungs- und Qualifikations-/Termin-Konflikte. Jeweils wird vor beiden Änderungen derselbe alte Zustand gelesen. Beide Änderungen wären isoliert zulässig, gemeinsam ungültig. Erwartet und im lokalen Lauf beobachtet: genau ein erfolgreicher Commit und einmal SQLSTATE `40001`.

<!-- SQL_SCHEMA -->

## 2.5 Testdaten und Abdeckung

`02_testdaten.sql` fügt genau fünf synthetische Zeilen je Fachtabelle ein: 13 × 5 = 65 Zeilen. Die Zuordnungstabelle zählt mit; Sequenzen und Indizes sind keine weiteren Fachtabellen. Die Sequenzen werden anschließend auf die expliziten IDs abgestimmt. Alle Insert-Anweisungen stehen in einer gemeinsamen serialisierbaren Transaktion, deren Endzustand die Trigger prüfen.

Stichtag für Beiträge und Verträge ist der 1. April 2026. Zwei abgeschlossene Termine liegen im März 2026; drei künftige Beispieltermine liegen im Januar 2099. Dadurch bleiben die Abfrageergebnisse unabhängig vom Tagesdatum reproduzierbar. Die Angabe „künftig“ oder „abgeschlossen“ richtet sich in den Anfragen nach dem sichtbaren Auswertungszeitpunkt.

Mit fünf Check-ins und der 1:1-Regel müssen die fünf Buchungen fünf unterschiedliche, bestätigte Buchungen sein. Eine Stornierung im Grundbestand wäre daher mit genau fünf Buchungen und fünf zulässigen Check-ins unmöglich. Die fünf Buchungen verteilen sich auf die zwei historischen Termine (drei und zwei Teilnehmer), die drei übrigen Termine haben null Buchungen. Im Grundbestand existieren deshalb volle historische Termine und freie künftige Termine, aber keine Stornierung und keine bestätigte Buchung ohne Check-in.

| Variante | Grundbestand oder Ergänzung |
|---|---|
| Offenes Vertragsende, inklusive Endgrenze | Grundbestand A01 |
| Vertragsende am Stichtag, an Tag 29, an Tag 30 | Grundbestand A02: Tag 30 wird ausgeschlossen |
| Offene Forderung vor/am/nach Stichtag und bezahlte Forderung | Grundbestand A03/A04 |
| Termine ohne Buchungen mit voller freier Kapazität | Grundbestand A05 |
| Bestätigte Teilnehmer mit Check-in | Grundbestand A06 |
| Volle abgeschlossene Termine | Grundbestand A07 |
| Null Stornierungen | Grundbestand A08 |
| Geforderte Qualifikation | Grundbestand A09 |
| Teilweise Überschneidung eines Termins | Grundbestand A10 |
| Stornierung, Neubestätigung, Buchung ohne Check-in, voller künftiger Termin | Zurückgerollte Testtransaktionen |
| Abgeschlossener Termin ohne Buchungen, NULL-Teilnahmequote und Bruchquoten | Zurückgerollte Testtransaktionen |
| Mehrere gültige Verträge, nicht begonnener/abgelaufener Vertrag | Zurückgerollte Testtransaktionen |
| Kurs ohne Qualifikationsvorgabe, Trainer mit mehreren Qualifikationen | Parameterwechsel bzw. zurückgerollte Testtransaktion |
| Grenzberührung ohne Überschneidung | Parameterwechsel A10 |
| Gleichzeitige widersprüchliche Änderungen | Vier zusätzliche separate Testschemas |

Nach den Tests wird erneut nachgezählt: Im Ausgangsschema stehen weiterhin genau fünf Zeilen in jeder Tabelle. Sequenzlücken nach zurückgerollten Inserts sind zulässig.

<!-- SQL_FIXTURES -->

## 2.6 Fachliche Abfragen und erwartete Ergebnisse

`03_abfragen.sql` enthält A01–A10 in dieser Reihenfolge als einzeln kopierbare SQL-Anweisungen. Jede Abfrage besitzt einen sichtbaren Parameter-CTE mit Beispieldaten. Beim isolierten Ausführen vorher `SET search_path = fitness, pg_catalog;` setzen. Für eigene Auswertungen sind die CTE-Werte anzupassen.

| Anfrage | Erwartung im Ausgangsbestand |
|---|---|
| A01 | Fünf gültige Verträge, IDs 1–5; Ende am 01.04. zählt mit |
| A02 | Vertrag 3 (01.04.) vor Vertrag 4 (30.04.); Vertrag 5 (01.05.) zählt nicht |
| A03 | Beitrag 1: 50,00 Euro (01.03.), dann Beitrag 2: 30,00 Euro (15.03.) |
| A04 | Mitglied 1: zwei Beiträge, 100,00 Euro; Mitglied 2: ein Beitrag, 30,00 Euro |
| A05 | Termine 3/4/5: jeweils null bestätigt, freie Plätze 1/2/3 |
| A06 | Buchungen 1/2/3, Ada Abel, Ben Berg, Cora Claus; jeweils mit Check-in |
| A07 | Yoga: 3 bestätigt, 3 anwesend; Kraftzirkel: 2 bestätigt, 2 anwesend; beide Quoten jeweils 1 |
| A08 | Fünf Kurse mit jeweils null gespeicherten Stornierungen |
| A09 | Trainingsperson 1, Fia Feld, Yoga-Lizenz |
| A10 | Termin 5 im Studio A; beginnt vor dem gewählten Zeitraum und überschneidet ihn trotzdem |

A01 liefert eine Zeile pro gültigem Vertrag und verwendet kein DISTINCT, das mehrere Verträge verschlucken könnte. A02 verwendet eine exklusive obere Datumsgrenze; A03 verwendet `<`, A04 ausdrücklich `<=`. A05 und A07 berücksichtigen Termine ohne Buchung durch LEFT JOIN und `count(b.id)` beziehungsweise COALESCE. Stornierte Buchungen belegen keinen Platz. Check-in-Eindeutigkeit verhindert eine Vervielfachung der Zählwerte.

A06 verwendet LEFT JOIN für den optionalen Check-in und sortiert nach Nachname, Vorname und Buchungsnummer. A07 rechnet mit numerischen Brüchen statt Ganzzahldivision; die Quoteneinheit ist 0–1, nicht Prozent. Die Teilnahmequote bei null bestätigten Buchungen ist durch NULLIF ausdrücklich NULL. A08 zählt den gespeicherten Status, keine historischen Stornierungsereignisse. A09 verwendet EXISTS und erzeugt bei mehreren Qualifikationen keine doppelten Personen. A10 verwendet `Terminbeginn < bis AND Terminende > von`.

Das tatsächliche lokale Testprotokoll mit allen Abfragezeilen steht in `docs/test-results.json`. Die Testskripte prüfen nicht nur erfolgreiche Ausführung, sondern fachliche Ergebnisse und erwartete Fehlercodes.

<!-- SQL_QUERIES -->
