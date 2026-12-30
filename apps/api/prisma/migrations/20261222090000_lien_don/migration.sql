-- Lien de paiement SumUp pour les dons (vide : dons en ligne désactivés).
ALTER TABLE "organization" ADD COLUMN "donationUrl" TEXT NOT NULL DEFAULT '';
