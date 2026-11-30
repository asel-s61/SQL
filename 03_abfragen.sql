-- Parameter stehen in jedem SQL-Block. Zeitraeume: [von, bis).
-- 'bestaetigt' ist die technische Schreibweise fuer den Status bestaetigt.
SET search_path = fitness, pg_catalog;
SET TIME ZONE 'Europe/Berlin';

-- A01
WITH p AS (SELECT DATE '2026-04-01' AS stichtag)
SELECT m.id AS mitgliedsnummer, m.vorname, m.nachname,
       v.id AS vertragsnummer, t.bezeichnung AS tarif, v.beginn, v.ende
FROM vertrag v JOIN mitglied m ON m.id = v.mitglied_id
JOIN tarif t ON t.id = v.tarif_id CROSS JOIN p
WHERE v.beginn <= p.stichtag AND (v.ende IS NULL OR v.ende >= p.stichtag)
ORDER BY m.id, v.id;

-- A02
WITH p AS (SELECT DATE '2026-04-01' AS stichtag)
SELECT v.id AS vertragsnummer, m.id AS mitgliedsnummer, m.vorname, m.nachname,
       m.email, t.bezeichnung AS tarif, v.ende
FROM vertrag v JOIN mitglied m ON m.id = v.mitglied_id
JOIN tarif t ON t.id = v.tarif_id CROSS JOIN p
WHERE v.ende >= p.stichtag AND v.ende < p.stichtag + 30
ORDER BY v.ende, v.id;

-- A03
WITH p AS (SELECT DATE '2026-04-01' AS stichtag)
SELECT b.id AS beitragsnummer, v.id AS vertragsnummer,
       m.id AS mitgliedsnummer, m.vorname, m.nachname, b.faelligkeit, b.betrag
FROM mitgliedsbeitrag b JOIN vertrag v ON v.id = b.vertrag_id
JOIN mitglied m ON m.id = v.mitglied_id CROSS JOIN p
WHERE b.zahlungsstatus = 'offen' AND b.faelligkeit < p.stichtag
ORDER BY b.faelligkeit, b.id;

-- A04
WITH p AS (SELECT DATE '2026-04-01' AS stichtag)
SELECT m.id AS mitgliedsnummer, m.vorname, m.nachname,
       count(*) AS anzahl, sum(b.betrag) AS summe
FROM mitgliedsbeitrag b JOIN vertrag v ON v.id = b.vertrag_id
JOIN mitglied m ON m.id = v.mitglied_id CROSS JOIN p
WHERE b.zahlungsstatus = 'offen' AND b.faelligkeit <= p.stichtag
GROUP BY m.id, m.vorname, m.nachname
ORDER BY summe DESC, m.id;

-- A05
WITH p AS (
 SELECT TIMESTAMP '2099-01-01 00:00' AS auswertung,
        TIMESTAMP '2099-01-01 00:00' AS von, TIMESTAMP '2099-02-01 00:00' AS bis
), belegt AS (
 SELECT kurstermin_id, count(*) AS anzahl FROM buchung
 WHERE status = 'bestaetigt' GROUP BY kurstermin_id
)
SELECT t.id AS terminnummer, k.bezeichnung AS kurs, c.bezeichnung AS kategorie,
       t.beginn, r.bezeichnung AS raum, t.platzlimit,
       coalesce(b.anzahl, 0) AS bestaetigte_buchungen,
       t.platzlimit - coalesce(b.anzahl, 0) AS freie_plaetze
FROM kurstermin t JOIN kurs k ON k.id = t.kurs_id
JOIN kurskategorie c ON c.id = k.kategorie_id JOIN raum r ON r.id = t.raum_id
LEFT JOIN belegt b ON b.kurstermin_id = t.id CROSS JOIN p
WHERE t.beginn > p.auswertung AND t.beginn >= p.von AND t.beginn < p.bis
  AND t.platzlimit > coalesce(b.anzahl, 0)
ORDER BY t.beginn, t.id;

-- A06
WITH p AS (SELECT 1 AS terminnummer)
SELECT b.id AS buchungsnummer, m.id AS mitgliedsnummer, m.vorname, m.nachname,
       c.zeitpunkt AS check_in
FROM buchung b JOIN mitglied m ON m.id = b.mitglied_id
LEFT JOIN check_in c ON c.buchung_id = b.id CROSS JOIN p
WHERE b.kurstermin_id = p.terminnummer AND b.status = 'bestaetigt'
ORDER BY m.nachname, m.vorname, b.id;

-- A07
WITH p AS (
 SELECT TIMESTAMP '2026-04-01 00:00' AS auswertung,
        TIMESTAMP '2026-03-01 00:00' AS von, TIMESTAMP '2026-04-01 00:00' AS bis
)
SELECT k.bezeichnung AS kurs, t.beginn, t.platzlimit,
       count(b.id) AS bestaetigte_buchungen, count(c.id) AS check_ins,
       count(b.id)::numeric / t.platzlimit AS buchungsquote,
       count(c.id)::numeric / nullif(count(b.id), 0) AS teilnahmequote
FROM kurstermin t JOIN kurs k ON k.id = t.kurs_id
LEFT JOIN buchung b ON b.kurstermin_id = t.id AND b.status = 'bestaetigt'
LEFT JOIN check_in c ON c.buchung_id = b.id CROSS JOIN p
WHERE t.ende <= p.auswertung AND t.beginn >= p.von AND t.beginn < p.bis
GROUP BY t.id, k.bezeichnung, t.beginn, t.platzlimit
ORDER BY t.beginn, t.id;

-- A08
WITH p AS (
 SELECT TIMESTAMP '2026-03-01 00:00' AS von, TIMESTAMP '2099-02-01 00:00' AS bis
)
SELECT k.id AS kursnummer, k.bezeichnung AS kurs, count(b.id) AS stornierungen
FROM kurs k CROSS JOIN p
LEFT JOIN kurstermin t ON t.kurs_id = k.id AND t.beginn >= p.von AND t.beginn < p.bis
LEFT JOIN buchung b ON b.kurstermin_id = t.id AND b.status = 'storniert'
GROUP BY k.id, k.bezeichnung
ORDER BY stornierungen DESC, k.id;

-- A09
WITH p AS (SELECT 1 AS kursnummer)
SELECT t.id AS personalnummer, t.vorname, t.nachname,
       q.bezeichnung AS geforderte_qualifikation
FROM kurs k CROSS JOIN trainingsperson t CROSS JOIN p
LEFT JOIN qualifikation q ON q.id = k.qualifikation_id
WHERE k.id = p.kursnummer AND (k.qualifikation_id IS NULL OR EXISTS (
 SELECT 1 FROM trainingsperson_qualifikation tq
 WHERE tq.trainingsperson_id = t.id AND tq.qualifikation_id = k.qualifikation_id
))
ORDER BY t.id;

-- A10
WITH p AS (
 SELECT 1 AS raumnummer, TIMESTAMP '2099-01-12 10:30' AS von,
        TIMESTAMP '2099-01-12 12:00' AS bis
)
SELECT r.bezeichnung AS raum, t.id AS terminnummer, k.bezeichnung AS kurs,
       t.beginn, t.ende, tr.vorname AS trainingsperson_vorname,
       tr.nachname AS trainingsperson_nachname
FROM kurstermin t JOIN raum r ON r.id = t.raum_id
JOIN kurs k ON k.id = t.kurs_id
JOIN trainingsperson tr ON tr.id = t.trainingsperson_id CROSS JOIN p
WHERE r.id = p.raumnummer AND t.beginn < p.bis AND t.ende > p.von
ORDER BY t.beginn, t.id;
