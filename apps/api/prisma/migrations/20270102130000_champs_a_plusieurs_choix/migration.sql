-- Un champ personnalisé peut accepter plusieurs choix d'une liste (par exemple les langues parlées).
ALTER TYPE "CustomFieldType" ADD VALUE 'choices';

-- Une ligne par choix coché. Un choix utilisé ne se supprime pas seul, mais part avec son champ.
CREATE TABLE "custom_value_choices" (
    "personId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,

    CONSTRAINT "custom_value_choices_pkey" PRIMARY KEY ("personId","fieldId","optionId")
);

CREATE INDEX "custom_value_choices_fieldId_idx" ON "custom_value_choices"("fieldId");

CREATE INDEX "custom_value_choices_optionId_idx" ON "custom_value_choices"("optionId");

ALTER TABLE "custom_value_choices" ADD CONSTRAINT "custom_value_choices_personId_fieldId_fkey" FOREIGN KEY ("personId", "fieldId") REFERENCES "custom_values"("personId", "fieldId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Directement aussi : sinon, à la suppression du champ, ses choix seraient encore cités au moment où ils partent.
ALTER TABLE "custom_value_choices" ADD CONSTRAINT "custom_value_choices_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "custom_fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "custom_value_choices" ADD CONSTRAINT "custom_value_choices_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "custom_field_options"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
