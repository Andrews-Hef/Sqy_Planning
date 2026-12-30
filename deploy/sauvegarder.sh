#!/bin/sh
# Sauvegarde la base de production, puis supprime les sauvegardes trop vieilles.
#
#   BACKUP_DIR=/var/backups/rassemble BACKUP_KEEP_DAYS=14 deploy/sauvegarder.sh
#
# BACKUP_DIR        dossier des sauvegardes, déjà créé, hors du dépôt, réservé à cette installation
# BACKUP_KEEP_DAYS  durée de conservation en jours (14 par défaut)
#
# Code de sortie : 0 si la sauvegarde est faite et vérifiée, autre chose sinon.
set -eu
. "$(dirname -- "$0")/commun.sh"

jours=${BACKUP_KEEP_DAYS:-14}
case $jours in
  *[!0-9]* | 0* | ?????*) echouer "BACKUP_KEEP_DAYS doit être un nombre de jours entre 1 et 9999." ;;
esac

verrouiller "$racine/deploy"
verifier_acces

temporaire=
trap '[ -z "$temporaire" ] || rm -f -- "$temporaire"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

temporaire=$(mktemp "$dossier/.sauvegarde-en-cours.XXXXXX") ||
  echouer "impossible d'écrire dans $dossier."

dans_db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' </dev/null >"$temporaire" ||
  echouer "pg_dump n'a pas terminé (base arrêtée ou disque plein ?). Les anciennes sauvegardes sont gardées."
[ -s "$temporaire" ] || echouer "la sauvegarde est vide. Les anciennes sauvegardes sont gardées."

# --list peut réussir sur un fichier coupé : la seconde lecture va jusqu'au bout.
sommaire=$(dans_db pg_restore --list <"$temporaire") ||
  echouer "la sauvegarde est illisible. Les anciennes sauvegardes sont gardées."
case $sommaire in
  *' TABLE DATA '*) ;;
  *) echouer "la sauvegarde ne contient aucune table. Les anciennes sauvegardes sont gardées." ;;
esac
dans_db pg_restore -f /dev/null <"$temporaire" ||
  echouer "la sauvegarde est incomplète ou abîmée. Les anciennes sauvegardes sont gardées."

sync "$temporaire" || echouer "la sauvegarde n'a pas pu être écrite sur le disque."
sauvegarde=$dossier/rassemble-$(date -u '+%Y-%m-%dT%H%M%SZ').dump
[ ! -e "$sauvegarde" ] || echouer "$sauvegarde existe déjà."
mv -- "$temporaire" "$sauvegarde" || echouer "impossible de renommer la sauvegarde."
temporaire=
dire "Sauvegarde faite et vérifiée : $sauvegarde ($(wc -c <"$sauvegarde") octets)"

# À partir d'ici, une sauvegarde sûre existe : elle n'est jamais supprimée.
limite=$(date -u -d "$jours days ago" '+%Y%m%d%H%M%S')
lister_sauvegardes | {
  erreurs=0
  while IFS= read -r fichier; do
    [ "$fichier" != "$sauvegarde" ] || continue
    [ "$(basename -- "$fichier" | tr -cd '0-9')" -lt "$limite" ] || continue
    if rm -f -- "$fichier"; then
      dire "Supprimée (plus de $jours jours) : $fichier"
    else
      erreurs=1
    fi
  done
  exit "$erreurs"
} || echouer "la sauvegarde est faite, mais une ancienne n'a pas pu être supprimée."

# Restes d'un arrêt brutal (coupure de courant).
find "$dossier" -maxdepth 1 -type f -name '.sauvegarde-en-cours.??????' -delete
