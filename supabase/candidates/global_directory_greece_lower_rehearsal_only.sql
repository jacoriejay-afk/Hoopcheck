-- ISOLATED ACCEPTANCE ONLY. Never run on production.
-- 132 candidates from October opening evidence; no production approval.
-- Greek source spellings retained, Latin identity review still required for activation.
-- Four league records from package 01 must be present in this same acceptance transaction.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:greece:rehearsal'));
create temporary table greek_candidates(name text,gender text,competition text,evidence text,primary key(name,gender)) on commit drop;
insert into greek_candidates values
('ΑΣΕ Δούκα','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Παγκρατίου','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΚΟ Χολαργού','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Παλαιού Φαλήρου','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Νήαρ ΗΣΤ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Ιωνικός Νικαίας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΜ Ελευσίνας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟΝΣ Ο Μίλων','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΓΣ Δάφνη Δαφνίου','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Πανελευσινιακός ΑΟΚ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Ηλυσιακός ΑΟ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΝΟ Σαρωνίδας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Δάφνης','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Εθνικός Διστόμου','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΣ Απόλλων Πατρών','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Εσπερος ΓΣ Λαμίας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΓΣ Γαργαλιάνων','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΣΚ Σύλλας Λ. Αιδηψού','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Αχαγιά 80','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Παναχαϊκή ΓΕ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Αστέρας 80 Αλιβερίου','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Σπόρτιγκ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Αιγάλεω','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Ερμής ΑΟ Αργυρούπολης','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΕΦΑΟΖ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΧΑΝΘ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΚΑΟΧ Ευρώπη 87','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΣ Ιωνικός Ιωνίας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΚΑΟ Δράμας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΣ Πανόραμα','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΣΦΚ Πιερικός Αρχέλαος','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΜΓΣ Γέφυρας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Αρετσού Καλαμαριάς','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΜΓΣ Πανσερραϊκός','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Γαλάτιστας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΟ Λεύκιππος Ξάνθης','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΑΣ Αναγέννησης Καρδίτσας','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('Ιόνιος ΑΣ','mens','National League 1','https://www.basket.gr/ellinika/eidhseis/national-league-1-ta-roster-ton-omadon-4/190319/'),
('ΝΕΟ Ληξουρίου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΕ Βαρθολομιού','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΕ Καναλακίου Αχέρων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΕ Ροϊτίκων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΣΚ Νικόπολη Πρέβεζας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΣ Τήρων Αγίων Θεοδώρων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΣΚ Καλαμάτα','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟ Εκπαιδευτήρια Ο Πλάτων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟ Πεύκης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΓΣ Μανδραϊκός','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟ Αρης Πετρούπολης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΣ Νίκη Αμαρουσίου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΣ Κώων Ιπποκράτης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟ Ιωνες Χίου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΠΑΣ Νάξου Τα Φανάρια','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΕΣ Κάδμος','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('Ακαδημία Σχηματαρίου Πρωτέας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('Αθηναϊκός ΑΣ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΚΑΠ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΕΣΚΔ Νέας Ιωνίας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΠΟΚ Εσπερος','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΕ Ικάρου Καλλιθέας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΓΣ Απόλλων Σμύρνης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΚΑΟ Μελισσίων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΓΟ Ρεθύμνου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟΝΑ Ηρόδοτος','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΟΦΗ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟ Ικαρος Νέας Σμύρνης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΕΝ Κηφισιάς','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΓΣ Αστέρας Αγίου Δημητρίου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΔΑΣ Δραπετσώνας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΓΕ Αγίων Αναργύρων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΕ Πικερμίου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('Αναγέννηση Πατραλώνων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΓΣ Κορωπίου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΑΟ Πορφύρας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-1oy-2oy-3oy-omiloy/190412/'),
('ΜΓΣ Ανόρθωσις Βόλου','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΦΟ Πρωτέας Γρεβενών','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΓΣ Αμπελώνα 1986','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΦΣΦ Ο Αριστοέλης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΓΑΣΠ Πάνθηρες','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΕΓΣ Ζαφειράκης Νάουσας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΣ Καστοριάς','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΣ Ολυμπιακός Βόλου 1937','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΕ Δόξα Πύρρου Αρτας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΣ Δαναοί Τρίκαλα','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('Ακαδημίας Καλαθοσφαίρισης Καρδίτσας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΜΕΝΤ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('Εκπαιδευτήρια Φρυγανιώτη','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΠΣ Ασπίς Ξάνθης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('Σταυρούπολη ΕΚ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΟ Προσοτσάνης','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΜΠΑΣ Αγίας Βαρβάρας Πεντακοσίων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΕ Ελπίδα Τούμπας','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΠΟ Μουδανιών','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('Άτλας Κομοτηνής','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΔΕΚΑ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΓΑΣ Κουφαλίων','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('ΑΣ Ολυμπος ΕΚΕ','mens','National League 2','https://www.basket.gr/slider/national-league-2-ta-roster-ton-omadon-se-4o-kai-5o-omil/190655/'),
('Δαναοί/Οίακας Ναυπλίου','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΓΑΣ Ανδρογέας','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('Αρης Χολαργού','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('Ιωνικός ΑΣ Νέας Φιλαδέλφειας','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΑΟ Δάφνη Αγίου Δημητρίου','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΠκΑΟ Αμιλλα','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΑΕΚ Περιστερίου Δυτικών Προαστίων','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΚΑΟ Μελισσίων','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΑΣ Πανόραμα','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΣΦΚ Πιερικός Αρχέλαος','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΜΕΝΤ','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΜΓΣ Απόλλων Καλαμαριάς','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΜΓΣ Ανόρθωσις Βόλου','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΑΟ Σπόρτιγκ','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('ΑΟ Πορφύρας','womens','Women''s Basketball League 2','https://www.basket.gr/ellinika/eidhseis/womens-basketball-league-2-ta-roster-ton-omadon/190572/'),
('Κρόνος Γέρακα ΑΟ','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΟΝ Αργυρούπολης','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΖΑΟΝ','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΕ Πλατανιά','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΚΑΟ Νέοι Έσπερος','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΣ Κώων Ιπποκράτης','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΓΣ Αγίας Παρασκευής','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΟ Προφήτη Ηλία','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΣΠ Προμηθέας','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΓΑΣ Εύνικος','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΧΑΝΘ','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΓΑΣ Κομοτηνή','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΠΣ Αίαντας Αμυνταίου','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΠΣ ΚούΠα Κιλκίς','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΣΚ Ιωάννινα','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΜΑΟ Δημόκριτος','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΝΓΣΘ Ηρακλής 1908','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑκΠΚ Νεάπολης','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΠΣ Ασπίς Ξάνθης','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/'),
('ΑΣ Πρωτέας Θεσσαλονίκης','womens','Women''s National League','https://www.basket.gr/slider/premiera-gia-tin-womens-national-league/190689/');
do $rehearsal$
declare c record; l uuid; t uuid; inserted_count integer:=0;
begin
 if (select count(*) from greek_candidates)<>132 then raise exception 'Unexpected candidate count'; end if;
 if exists(select 1 from greek_candidates candidate_row join public.teams x on x.basketball_type=candidate_row.gender and lower(x.country)='greece' and lower(normalize(x.name,NFKC))=lower(normalize(candidate_row.name,NFKC)))
 or exists(select 1 from greek_candidates candidate_row join public.womens_teams x on candidate_row.gender='womens' and lower(x.country)='greece' and lower(normalize(x.name,NFKC))=lower(normalize(candidate_row.name,NFKC))) then raise exception 'Potential existing identity'; end if;
 for c in select * from greek_candidates order by competition,name loop
   if c.gender='mens' then
     select id into strict l from public.leagues where name=c.competition and country='Greece' and basketball_type='mens' and season='2026-27' and active;
     insert into public.teams(name,country,league_name,league_id,basketball_type,active,source) values(c.name,'Greece',c.competition,l,'mens',true,c.evidence) returning id into t;
     if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.league_id=l and x.basketball_type='mens' and x.active) then raise exception 'Men readback failed'; end if;
   elsif c.gender='womens' then
     select id into strict l from public.womens_leagues where name=c.competition and country='Greece' and active;
     insert into public.womens_teams(name,country,league_name,league_id,active) values(c.name,'Greece',c.competition,l,true) returning id into t;
     if not exists(select 1 from public.womens_teams x where x.id=t and x.name=c.name and x.league_id=l and x.active) or not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.basketball_type='womens' and x.active) then raise exception 'Women authoritative/mirror readback failed'; end if;
   else raise exception 'Invalid gender'; end if;
   inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>132 then raise exception 'Unexpected insert count'; end if;
end $rehearsal$;
rollback;
