-- Las fechas de los objetivos ahora se derivan de los datos (masteredAt) y el
-- "objetivo a largo plazo destacado" se eliminó (el programa ES el OLP).
ALTER TABLE "Objective" DROP COLUMN "startDate";
ALTER TABLE "Objective" DROP COLUMN "endDate";
ALTER TABLE "Objective" DROP COLUMN "isLongTerm";
