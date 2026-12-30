-- Les fiches déjà là comptent à partir de cette mise à jour : la date de leur création n'est pas connue.
ALTER TABLE "people" ADD COLUMN "keptSince" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;
