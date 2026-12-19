# CLAUDE.md

Guide pour les agents (Claude Code) qui travaillent sur ce dépôt.

## Le projet

**Rassemble** : plateforme modulaire de gestion de communauté (église / association), inspirée de Planning Center et de son app membre Church Center. Interface **en français**.

On s'inspire du style seulement. Ne jamais reprendre le nom, le logo, les textes ou les images de Planning Center.

Modules : Accueil, Personnes (`people`), Célébrations (`services`), Groupes (`groups`), Agenda & présences (`calendar`), Dons (`giving`), plus un Portail membre (`/portal`).

## Workflow git (obligatoire)

- **Ne jamais coder ni commiter directement sur `main`.** `main` est protégée : on y arrive seulement par une pull request.
- Avant toute modification, créer une branche depuis un `main` à jour :
  ```sh
  git switch main && git pull
  git switch -c feat/groups   # feat/…, fix/…, chore/…, docs/…
  ```
- Une branche par module ou par sujet. Garder les PR petites et ciblées.
- Messages de commit au format Conventional Commits : `feat(groups): liste des groupes`, `fix(people): …`.
- Avant d'ouvrir une PR : `npm run build` et `npm run lint` doivent passer.
- Ne pas merger soi-même une PR sans l'accord de l'utilisateur.
- Ne jamais forcer un push (`--force`) sur `main`.

## Commandes

```sh
npm install
npm run dev      # serveur de dev Vite
npm run build    # type-check (tsc -b) + build de production
npm run lint     # oxlint
```

## Stack

- Vite 8, React 19, TypeScript (strict, `verbatimModuleSyntax` : utiliser `import type`, et pas d'`enum` à cause de `erasableSyntaxOnly`)
- Tailwind CSS v4 (plugin `@tailwindcss/vite`, thème dans `src/index.css`, pas de `tailwind.config`)
- Zustand pour l'état global, enregistré dans localStorage (clé `rassemble-data`)
- React Router 7, icônes Lucide React, police Figtree (`@fontsource-variable/figtree`)

## Architecture

```
src/
  app/modules.ts        # registre des modules : libellé, route, icône, couleur d'accent, ready
  components/layout/    # AppLayout (barre du haut + Outlet), Sidebar
  components/ui/        # Button, Card, Badge, Avatar, Modal, Field, PageHeader…
  data/mock.ts          # données de démo, dates calculées par rapport à aujourd'hui
  lib/format.ts         # dates fr-FR, cn() (avec tailwind-merge), normalize()…
  store/useAppStore.ts  # store Zustand : données + actions
  types/index.ts        # modèle de domaine partagé
  modules/<module>/     # pages et composants propres à chaque module
  portal/               # portail membre (layout séparé, sans sidebar)
```

### Conventions

- **Couleur d'accent par module** : `AppLayout` définit la variable CSS `--accent` à partir de `MODULES`. Dans les composants, utiliser `bg-(--accent)`, `text-(--accent)`, `bg-(--accent)/10`, etc., plutôt que des couleurs en dur.
- **Toute modification de données passe par une action du store.** Les composants lisent avec des sélecteurs fins : `useAppStore((s) => s.people)`.
- Un nouveau type de données s'ajoute à 4 endroits : `types/index.ts`, `createDemoData()` dans `data/mock.ts`, `DemoData`, et `partialize` dans le store. Si le format enregistré change de façon incompatible, augmenter `version` dans `persist`.
- Classes conditionnelles : `cn()` (fusionne les classes Tailwind en conflit).
- Textes visibles en français, dates via les helpers de `lib/format.ts` (`fr-FR`).
- Accessibilité : `aria-label` sur les boutons icône, rôles `tab` / `tablist` pour les onglets, fermeture des modales avec Échap.
- Un nouveau module : l'ajouter dans `MODULES` (avec `ready: true`), ajouter sa route dans `App.tsx`, et mettre son code dans `src/modules/<module>/`.

## État d'avancement

- [x] Layout, Accueil, Personnes, Célébrations (déroulé minute par minute, équipes et statuts des bénévoles)
- [x] Groupes (liste, inscrits, discussion)
- [ ] Agenda & présences (calendrier, check-in rapide)
- [ ] Dons (tableau, graphiques, historique, simulation de don)
- [ ] Portail membre (planning, groupes, don)
