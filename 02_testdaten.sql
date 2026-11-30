-- Genau fuenf synthetische Zeilen in jeder der 13 Fachtabellen.
-- Historischer Import: gespeicherte Erstbuchungs- und Check-in-Zeiten.
BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL search_path = fitness, pg_catalog;
SET LOCAL TIME ZONE 'Europe/Berlin';
INSERT INTO mitglied(id,vorname,nachname,email) VALUES
 (1,'Ada','Abel','ada@example.invalid'), (2,'Ben','Berg',NULL),
 (3,'Cora','Claus','cora@example.invalid'), (4,'Dino','Dorn',NULL),
 (5,'Eva','Eck','eva@example.invalid');
INSERT INTO tarif(id,bezeichnung,monatsbetrag) VALUES
 (1,'Basis',50), (2,'Vormittag',30), (3,'Flex',60), (4,'Premium',80), (5,'Probe',0);
INSERT INTO vertrag(id,mitglied_id,tarif_id,beginn,ende) VALUES
 (1,1,1,'2026-01-01',NULL), (2,2,2,'2026-01-01',NULL),
 (3,3,3,'2026-01-01','2026-04-01'), (4,4,4,'2026-01-01','2026-04-30'),
 (5,5,5,'2026-01-01','2026-05-01');
INSERT INTO mitgliedsbeitrag(id,vertrag_id,betrag,faelligkeit,zahlungsstatus) VALUES
 (1,1,50,'2026-03-01','offen'), (2,2,30,'2026-03-15','offen'),
 (3,1,50,'2026-04-01','offen'), (4,3,60,'2026-03-01','bezahlt'),
 (5,4,80,'2026-04-02','offen');
INSERT INTO kurskategorie(id,bezeichnung) VALUES
 (1,'Entspannung'), (2,'Kraft'), (3,'Ausdauer'), (4,'Beweglichkeit'), (5,'Gesundheit');
INSERT INTO qualifikation(id,bezeichnung) VALUES
 (1,'Yoga-Lizenz'), (2,'Kraft-Lizenz'), (3,'Cycling-Lizenz'), (4,'Pilates-Lizenz'), (5,'Reha-Lizenz');
INSERT INTO trainingsperson(id,vorname,nachname) VALUES
 (1,'Fia','Feld'), (2,'Gero','Grau'), (3,'Hana','Hain'), (4,'Ivo','Igel'), (5,'Jana','Jung');
INSERT INTO trainingsperson_qualifikation(id,trainingsperson_id,qualifikation_id) VALUES
 (1,1,1), (2,2,2), (3,3,3), (4,4,4), (5,5,5);
INSERT INTO kurs(id,bezeichnung,beschreibung,kategorie_id,qualifikation_id) VALUES
 (1,'Yoga','Ruhige Uebungen',1,1), (2,'Kraftzirkel',NULL,2,2),
 (3,'Cycling','Radtraining',3,3), (4,'Pilates',NULL,4,4),
 (5,'Mobilisation','Offenes Bewegungsangebot',5,NULL);
INSERT INTO raum(id,bezeichnung,kapazitaet) VALUES
 (1,'Studio A',3), (2,'Studio B',2), (3,'Radraum',1), (4,'Studio C',2), (5,'Freiraum',5);
INSERT INTO kurstermin(id,kurs_id,raum_id,trainingsperson_id,beginn,ende,platzlimit) VALUES
 (1,1,1,1,'2026-03-10 10:00','2026-03-10 11:00',3),
 (2,2,2,2,'2026-03-11 10:00','2026-03-11 11:00',2),
 (3,3,3,3,'2099-01-10 10:00','2099-01-10 11:00',1),
 (4,4,4,4,'2099-01-11 10:00','2099-01-11 11:00',2),
 (5,5,1,5,'2099-01-12 10:00','2099-01-12 11:00',3);
INSERT INTO buchung(id,mitglied_id,kurstermin_id,erstbuchung,status) VALUES
 (1,1,1,'2026-03-01 09:00','bestaetigt'),
 (2,2,1,'2026-03-01 09:01','bestaetigt'),
 (3,3,1,'2026-03-01 09:02','bestaetigt'),
 (4,4,2,'2026-03-01 09:03','bestaetigt'),
 (5,5,2,'2026-03-01 09:04','bestaetigt');
INSERT INTO check_in(id,buchung_id,zeitpunkt) VALUES
 (1,1,'2026-03-10 10:00'), (2,2,'2026-03-10 10:05'),
 (3,3,'2026-03-10 10:10'), (4,4,'2026-03-11 10:00'), (5,5,'2026-03-11 10:02');
-- Explizite Test-IDs und spaeter automatisch erzeugte IDs kollidieren nicht.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'fitness' LOOP
    PERFORM setval(pg_get_serial_sequence('fitness.' || t, 'id'), 5, true);
  END LOOP;
END $$;
COMMIT;
