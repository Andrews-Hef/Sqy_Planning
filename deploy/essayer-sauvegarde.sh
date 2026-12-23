#!/bin/sh
# Essaie la dernière sauvegarde : la restaure dans une base temporaire, compte les tables et
# les lignes, puis supprime cette base. La vraie base n'est ni lue ni modifiée.
#
#   BACKUP_DIR=/var/backups/rassemble deploy/essayer-sauvegarde.sh
#
# Code de sortie : 0 si la restauration a réussi avec des données, autre chose sinon.
set -eu
. "$(dirname -- "$0")/commun.sh"

# Seule base créée ou supprimée ici. Nom fixe : un reste d'essai interrompu est effacé au suivant.
readonly base_essai=rassemble_essai_restauration

supprimer_base_essai() {
  dans_db sh -c '[ "$1" != "$POSTGRES_DB" ] && exec dropdb -U "$POSTGRES_USER" --if-exists --force "$1"' \
    sh "$base_essai" </dev/null 2>&1
}

terminer() {
  code=$?
  trap - EXIT
  if ! supprimer_base_essai >/dev/null; then
    dire "ÉCHEC : la base temporaire $base_essai n'a pas pu être supprimée. Elle contient les données de la sauvegarde ; relancer ce script l'effacera." >&2
    [ "$code" -ne 0 ] || code=1
  fi
  exit "$code"
}

# Pas le verrou de sauvegarder.sh : un essai ne doit pas empêcher la sauvegarde du jour.
verrouiller "$racine"
verifier_acces

vraie_base=$(dans_db printenv POSTGRES_DB </dev/null) || echouer "nom de la vraie base inconnu."
[ -n "$vraie_base" ] || echouer "nom de la vraie base inconnu."
[ "$vraie_base" != "$base_essai" ] ||
  echouer "la vraie base s'appelle $base_essai, le nom réservé aux essais. Rien n'a été fait."

sauvegarde=$(lister_sauvegardes | tail -n 1)
[ -n "$sauvegarde" ] || echouer "aucune sauvegarde dans $dossier."
dire "Essai de $sauvegarde"

trap terminer EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

supprimer_base_essai >/dev/null || echouer "le reste d'un essai précédent n'a pas pu être supprimé."
dans_db sh -c 'exec createdb -U "$POSTGRES_USER" -T template0 "$1"' sh "$base_essai" </dev/null ||
  echouer "impossible de créer la base temporaire."
dans_db sh -c 'exec pg_restore -U "$POSTGRES_USER" -d "$1" --single-transaction --exit-on-error' \
  sh "$base_essai" <"$sauvegarde" ||
  echouer "la sauvegarde ne se restaure pas."

# Une ligne « nombre » par table. L'historique des migrations n'est pas une donnée.
comptes=$(dans_db sh -c 'exec psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1"' \
  sh "$base_essai" <<'SQL'
SELECT format('SELECT count(*) FROM %I.%I', schemaname, tablename)
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND tablename <> '_prisma_migrations'
\gexec
SQL
) || echouer "les tables restaurées n'ont pas pu être comptées."

total=$(printf '%s\n' "$comptes" | awk 'NF { tables++; lignes += $1 } END { printf "%d %d", tables, lignes }')
tables=${total% *}
lignes=${total#* }
[ "$lignes" -gt 0 ] || echouer "la sauvegarde se restaure, mais ne contient aucune donnée ($tables tables vides)."

supprimer_base_essai >/dev/null || echouer "la restauration a réussi, mais il reste la base temporaire."
trap - EXIT
dire "Restauration réussie : $tables tables, $lignes lignes. Base temporaire supprimée."
