-- CreateTable
CREATE TABLE "access_roles" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "permissions" TEXT[],

    CONSTRAINT "access_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_AccessRoleToUser" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_AccessRoleToUser_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "access_roles_name_key" ON "access_roles"("name");

-- CreateIndex
CREATE INDEX "_AccessRoleToUser_B_index" ON "_AccessRoleToUser"("B");

-- AddForeignKey
ALTER TABLE "_AccessRoleToUser" ADD CONSTRAINT "_AccessRoleToUser_A_fkey" FOREIGN KEY ("A") REFERENCES "access_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AccessRoleToUser" ADD CONSTRAINT "_AccessRoleToUser_B_fkey" FOREIGN KEY ("B") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Modèles de rôles éditables dès la première migration, sans aucune affectation.
INSERT INTO "access_roles" ("id", "name", "permissions") VALUES
    ('role-louange', 'Responsable louange', ARRAY['songs', 'teams', 'planning']),
    ('role-planning', 'Responsable planning', ARRAY['planning']),
    ('role-communication', 'Responsable communication', ARRAY['announcements']),
    ('role-accueil', 'Responsable accueil', ARRAY['attendance']),
    ('role-pastoral', 'Responsable pastoral', ARRAY['people', 'pathways']),
    ('role-delegue', 'Administrateur délégué', ARRAY['songs', 'teams', 'planning', 'announcements', 'attendance', 'people', 'pathways', 'stats', 'forms', 'events']);
