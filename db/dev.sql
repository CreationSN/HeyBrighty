CREATE USER local_api PASSWORD 'dev_only';
GRANT directory_reader TO local_api;
INSERT INTO business.venues VALUES
('sade',gen_random_uuid(),'Säde','Kuopio','Kahvia ja korvapuusteja','Coffee and cinnamon buns',true),
('lumi',gen_random_uuid(),'Lumi','Kuopio','Teetä ja leivonnaisia','Tea and pastries',true),
('hidden',gen_random_uuid(),'Private','Kuopio','','',false);
